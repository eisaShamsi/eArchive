"""Public catalogue metadata for GitHub Pages. Never downloads document images."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
from datetime import datetime, timezone
import gzip
from html import unescape
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
import time
import unicodedata
from urllib.parse import urlencode

MAHA = 'https://mahaarchives.org/en/online-services/publications/'
BL = 'https://searcharchives.bl.uk/'
IA = 'https://archive.org/advancedsearch.php'
QUERY = ('mediatype:texts AND (creator:("Bombay (Presidency)" OR "Bombay Government" OR '
         '"Government of Bombay" OR "Bombay Archives" OR "Maharashtra State Archives") OR '
         'title:("Bombay Government" OR "Bombay Presidency" OR "Bombay Secretariat" OR "Bombay Archives" OR '
         '"Bombay Record Office" OR "Bombay Legislative Council" OR "Bombay Legislative Assembly" OR '
         '"Gazetteer of the Bombay" OR "Maharashtra State Archives" OR "Bombay Civil List" OR '
         '"Bombay Administration" OR "Bombay Public Works" OR "Bombay Political Department" OR '
         '"Bombay Castle" OR "Bombay Gazetteer" OR "Bombay Education Department" OR '
         '"Bombay General Orders" OR "Bombay Port Trust" OR "Bombay Municipal Corporation" OR '
         '"Records of the Government of Bombay"))')


def fetch(url, binary=False, *, transfer_timeout=None, **params):
    if params:
        url += '?' + urlencode(params)
    # Only callers with a shared deadline opt into a bound across all
    # curl retries. A single slow scan must not delay the entire batch.
    args = ['curl', '-fsSL', '--compressed', '--retry', '2', '--max-time', '75',
            '--max-filesize', '90000000',
            '-A', 'eArchive/1.0 (https://github.com/eisaShamsi/eArchive)']
    if transfer_timeout is not None:
        # Large OCR streams can take over 20 seconds to produce the first byte.
        args.extend(['--connect-timeout', '10', '--speed-limit', '1024',
                     '--speed-time', '60' if binary else '20'])
    if transfer_timeout is not None or url.startswith('https://archive.org/download/'):
        # curl cannot retract a partial response from a pipe before retrying.
        # A separate seekable file per request lets curl truncate the failed
        # attempt. The temporary directory is cleaned up even after a timeout.
        with TemporaryDirectory() as tmp:
            path = Path(tmp)/'response'
            subprocess.run([*args, '--output', str(path), url], check=True, timeout=transfer_timeout)
            raw = path.read_bytes()
    else:
        raw = subprocess.check_output([*args, url])
    return raw if binary else json.loads(raw) if params else raw.decode()


def clean(value):
    if isinstance(value, list):
        return ' · '.join(map(clean, value))
    return ' '.join(unescape(re.sub('<[^>]*>', ' ', str(value or ''))).split())


def words(text):
    s = unicodedata.normalize('NFKD', text).lower()
    s = ''.join(c for c in s if not unicodedata.category(c).startswith('M') and c != 'ـ')
    return set(re.findall(r'[^\W_]+', s.replace('ى', 'ي').translate(str.maketrans('٠١٢٣٤٥٦٧٨٩','0123456789'))))


def pack(path, data):
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    path.write_bytes(gzip.compress(raw, compresslevel=6, mtime=0))


def india(out, cache):
    started = time.monotonic()
    site = (cache/'publications').read_text() if cache else fetch(MAHA)
    official = [clean(x) for x in re.findall(r'<p>\d+\.\s*(.*?)</p>', site, re.S)]
    if len(official) < 10 or not any('Bombay Archives' in x for x in official):
        raise ValueError('Publication list missing')
    rows = [[x, '', '', ''] for x in official]
    official_seconds = time.monotonic()-started
    started = time.monotonic()
    seen = set()
    page = 1
    while True:
        data = (json.loads((cache/'bombay').read_text()) if cache else
                fetch(IA, q=QUERY, fl='identifier,title,year,creator', rows=5000,
                      sort='identifier asc', page=page, output='json'))['response']
        for item in data['docs']:
            key = item['identifier']
            if re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_.-]+', key) and key not in seen and item.get('title'):
                rows.append([clean(item['title']), clean(item.get('creator')), clean(item.get('year')), key])
                seen.add(key)
        if page*5000 >= data['numFound']:
            break
        if cache or not data['docs']:
            raise ValueError('Incomplete scan')
        page += 1
        time.sleep(2)
    if len(seen) < 2000 or len(seen) < data['numFound']*.95:
        raise ValueError('Incomplete related records')
    pack(out/'bombay.bin', rows)
    return dict(official=len(official), related=len(seen), updated=today(),
                officialSeconds=round(official_seconds,4), relatedSeconds=round(time.monotonic()-started,4),
                relatedTotal=data['numFound'], relatedIds=sorted(seen))


def today():
    return datetime.now(timezone.utc).date().isoformat()


def catalogue(out, state, pages, cache=None):
    start = state.get('next', 1)
    # Repeat the same boundaries on subsequent passes, including the seed batch.
    previous = next((p for p in state.get('parts', []) if p['start'] == start), None)
    if previous:
        pages = previous['end'] - start + 1
    records = {}
    keywords = {}
    deadline = time.monotonic() + (4800 if previous else 1500)
    # Overlap slow replies without increasing the request start rate.
    # Read the first page alone to learn the exact upper bound.
    started = time.monotonic()
    window = 4
    last = start + pages - 1
    pending = {}
    next_request = time.monotonic()
    with ThreadPoolExecutor(max_workers=window) as pool:
        for page in range(start, last+1):
            try:
                if cache:
                    doc = json.loads((cache/'pages'/f'{page}.json').read_text())
                else:
                    through = page if page == start else min(page+window-1, last)
                    for n in range(page, through+1):
                        if n not in pending:
                            time.sleep(max(0,next_request-time.monotonic()))
                            pending[n] = pool.submit(fetch,BL,format='json',per_page=100,page=n)
                            next_request = time.monotonic()+2
                    doc = pending.pop(page).result()
            except (subprocess.CalledProcessError, json.JSONDecodeError):
                # Preserve completed pages on the initial pass. Never replace a previous
                # range with only part of that range during a later refresh.
                if previous or page == start:
                    raise
                page -= 1
                print('::warning::Source unavailable, resuming from the next page on the next run')
                break
            meta = doc['meta']['pages']
            if page == start:
                total = meta['total_count']
                last = min(last,meta['total_pages'])
            if (meta['current_page'] != page or meta['limit_value'] != 100 or total < 2000000
                    or len(doc['data']) != min(100, meta['total_count'] - (page-1)*100)):
                raise ValueError(f'Invalid page {page}')
            for r in doc['data']:
                a = r['attributes']
                def field(k):
                    return clean(a.get(k, {}).get('attributes', {}).get('value'))
                keywords[r['id']] = field('scope_and_content_tsi')
                ref = clean(a.get('title'))
                title = field('title_tsi') or ref or field('scope_and_content_tsi')[:140]
                if not re.fullmatch(r'[A-Za-z0-9_-]+', r['id']):
                    raise ValueError('Invalid id')
                records[r['id']] = [r['id'], ref, title or r['id'], field('date_range_tsi'),
                                    field('collection_area_tsi'), field('language_tsim')]
            if page % 25 == 0:
                print('British Library page', page, flush=True)
            if meta['last_page?'] or (not previous and time.monotonic() > deadline):
                break
    elapsed = time.monotonic() - started
    print(f"BL: {len(records)} records in {elapsed:.1f}s, pages {start}-{page}", flush=True)
    if len(records) < .95 * min(100*(page-start+1),total-(start-1)*100):
        raise ValueError('Repeated pages')
    group = out / f'bl-{start}'
    group.mkdir(exist_ok=True)
    shards = 128 if len(records) >= 10000 else 16
    buckets = [defaultdict(list) for _ in range(shards)]
    rows = list(records.values())
    for i, row in enumerate(rows):
        for word in sorted(words(' '.join(row)+' '+keywords[row[0]])):
            buckets[sum(map(ord,word))%shards][word].append(i)
    for i, bucket in enumerate(buckets):
        pack(group/f'words-{i}.bin', bucket)
    for i in range(0,len(rows),5000):
        pack(group/f'rows-{i//5000}.bin', rows[i:i+5000])
    # Keep the last cycle searchable while each range is refreshed.
    parts = [p for p in state.get('parts',[]) if p['start'] != start and p['start'] <= meta['total_pages']]
    parts.append(dict(start=start, end=page, count=len(rows), shards=shards, updated=today()))
    # Net increments between publications include delays between scheduled batches.
    samples = state.get('samples', [])
    now = int(time.time())
    samples.append([now, sum(p['count'] for p in parts)])
    return dict(samples=samples[-100:], parts=sorted(parts,key=lambda p:p['start']), total=meta['total_count'],
                next=meta['next_page'] or 1, updated=today())


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('path', type=Path)
    parser.add_argument('--cache', type=Path)
    parser.add_argument('--pages', type=int, default=500, choices=range(1,501), metavar='1..500')
    parser.add_argument('--source', choices=['british','bombay','all'],default='all')
    args = parser.parse_args()
    args.path.mkdir(exist_ok=True)
    target = args.path/'catalogues.json'
    info = json.loads(target.read_text()) if target.exists() else {}
    if args.source != 'british':
        info['bombay'] = india(args.path,args.cache)
    if args.source != 'bombay':
        info['british'] = catalogue(args.path,info.get('british',{}),args.pages,args.cache)
    target.write_text(json.dumps(info,indent=2)+'\n')
    print("Updated", args.source, "in", target)
