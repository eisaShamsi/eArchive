"""Index TEI documents and public OCR by page, retaining only token postings."""
import argparse
import gzip
import io
import json
import re
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from itertools import zip_longest, chain, islice
from pathlib import Path
from urllib.parse import quote
from xml.etree import ElementTree as ET
from update_catalogues import clean, fetch, pack, today, words
import word_layout

SHARDS = 128
# One scheduled international batch, when Bombay has no pending volumes.
# Keep the per-run deadline even when public OCR files arrive quickly.
INTERNATIONAL_BATCH = (144, 700_000_000)  # volume attempts, soft XML byte cap
LAYOUT_RETRIES = 20
LAYOUT_RETRY_BYTES = 120_000_000
LAYOUT_RETRY_SECONDS = 150
XML_ID = '{http://www.w3.org/XML/1998/namespace}id'
TEI = '{http://www.tei-c.org/ns/1.0}'


def unpack(path):
    with gzip.open(path) as f:
        return json.load(f)


def documents(xml, diplomatic):
    if diplomatic:
        for node in ET.fromstring(xml).iter(TEI + 'div'):
            key = node.get(XML_ID, '')
            if node.get('type') != 'document' or not re.fullmatch(r'[\w.-]+', key):
                continue
            heading = node.find(TEI+'head')
            yield key, clean(' '.join(heading.itertext()))[:160] if heading is not None else '', ' '.join(node.itertext())
    else:
        n = 0
        for _, node in ET.iterparse(io.BytesIO(xml)):
            if node.tag == 'OBJECT':
                yield n, '', ' '.join(w.text or '' for w in node.iter('WORD'))
                n += 1
                node.clear()


def download(key, diplomatic, *, max_bytes=90_000_000, deadline=None):
    if diplomatic:
        return fetch('https://raw.githubusercontent.com/HistoryAtState/frus/master/volumes/'+key+'.xml',binary=True)
    meta = json.loads(fetch('https://archive.org/metadata/'+key))
    if str(meta['metadata'].get('access-restricted-item')).lower() == 'true':
        return None
    # A filename can include punctuation. Keep it a single encoded path segment.
    file = next((f for f in meta['files'] if not f.get('private')
                 and re.fullmatch(r'[^/\\\x00-\x1f\x7f]+_djvu\.xml', f['name'], re.I)), None)
    if not file or not 0 < int(file['size']) <= min(max_bytes, 90_000_000):
        return None
    if deadline is not None and time.monotonic() >= deadline:
        return None
    xml = fetch('https://archive.org/download/'+key+'/'+quote(file['name'], safe=''),binary=True)
    if len(xml)!=int(file['size']):
        raise ValueError('short OCR')
    return xml


def candidates(data):
    guides=json.loads((data/'guides.json').read_text())
    for title, _, year, key in unpack(data/'bombay.bin'):
        if key and key not in guides:
            yield 'bombay', key, title, year
    for source,key,year,title,*_ in unpack(Path('public/indices/globalDocs.bin')):
        if source=='frUS':
            yield source,key,title,year


def international(coverage=None, snapshot=None):
    # Interleave collections so one large library cannot stall the others.
    groups = defaultdict(list)
    config = json.loads(Path("collections.json").read_text())
    for source,key,title,_,year,*_ in unpack(snapshot or Path("public/indices/international.bin")):
        if source in config and (len(config[source]) < 4 or config[source][3] == "texts"):
            groups[source].append((source,key,title,year))
    # Give unrepresented collections a turn before the per-run cap is reached.
    coverage = coverage or Counter()
    ordered = sorted(groups, key=lambda source: coverage[source])
    for row in zip_longest(*(groups[key] for key in ordered)):
        yield from (item for item in row if item)


def press_rotation(queue, config, coverage, slots=18):
    """Reserve part of the international batch for underserved press archives.

    The input already interleaves titles within each country. Preserve that
    order, drawing one issue per country per round, with no duplicate jobs.
    """
    countries = Counter()
    sources = {}
    for source, entry in config.items():
        if len(entry) > 2 and entry[2] in ('newspaper', 'magazine'):
            sources[source] = entry[1]
            countries[entry[1]] += coverage[source]
    grouped = defaultdict(list)
    for row in queue:
        country = sources.get(row[0])
        if country and len(grouped[country]) < slots:
            grouped[country].append(row)
    order = sorted(grouped, key=countries.get)
    turns = zip_longest(*(grouped[c] for c in order))
    first = list(islice((row for turn in turns for row in turn if row), slots))
    if not first:
        return queue
    selected = {row[1] for row in first}
    others = iter(row for row in queue if row[1] not in selected)
    result = []
    for row in first:
        result.append(row)
        result.extend(islice(others, 2))
    result.extend(others)
    return result


def library_candidates():
    """Rotate through published library row blocks without fetching entire catalogues."""
    root = "https://raw.githubusercontent.com/eisaShamsi/eArchive/library-index/"
    try:
        parts = json.loads(fetch(root+"libraries.json"))["parts"]
        sources = json.loads(Path("library_sources.json").read_text())
        if not parts:
            return
        block = int(time.time()) // 1200
        part = parts[block % len(parts)]
        if part["source"] not in sources or not re.fullmatch(r"set-\d+", part["name"]):
            raise ValueError("Invalid library block")
        page = (block // len(parts)) % ((part["count"] + 4999) // 5000)
        data = fetch(root + part["name"] + f"/r{page}.bin", binary=True)
        for key, title, _, year, _ in json.loads(gzip.decompress(data)):
            yield part["source"], key, title, year
    except Exception as error:
        print("::warning::Library candidates unavailable:", str(error)[:120])


def pending_downloads(rows, cache, group, deadline):
    # Let small issues download while parsing a book. Never submit more than
    # three IA jobs ahead, and space starts even when several finish together.
    width = 3 if not cache and group in ('bombay', 'international') else 1
    with ThreadPoolExecutor(max_workers=width) as pool:
        pending = {}
        next_start = time.monotonic() + 1
        for i, row in enumerate(rows):
            for j in range(i, min(i+width, len(rows))):
                if j in pending:
                    continue
                if time.monotonic() >= deadline:
                    return
                key = rows[j][1]
                if cache:
                    pending[j] = pool.submit((cache/(key+'.xml')).read_bytes)
                else:
                    if next_start >= deadline:
                        break  # Still consume jobs that fit before the cutoff.
                    wait = next_start - time.monotonic()
                    if wait > 0:
                        time.sleep(wait)
                    if time.monotonic() >= deadline:
                        return
                    pending[j] = pool.submit(download, key, group == 'frUS')
                    next_start = time.monotonic() + 1
            if i not in pending:
                return
            yield row, pending.pop(i)


def layout_manifest(folder):
    """Never start over when a sparse checkout fails or is incomplete."""
    doc = json.loads((folder/'positions.json').read_text())
    if doc.get("version") != 1 or not isinstance(doc.get("volumes"), dict):
        raise ValueError("Unsupported layout manifest")
    return doc["volumes"]


def layout_backlog(meta, local, volumes, slot, limit=LAYOUT_RETRIES):
    """Interleave older public scans so long volumes cannot starve short issues."""
    seen, priority = set(), set()
    manifest = Path("public/indices/pilot/manifest.json")
    if manifest.exists():
        priority = {v['id'] for v in json.loads(manifest.read_text())['volumes']}
    config = json.loads(Path('collections.json').read_text())
    pilot, bombay = [], []
    press, other = defaultdict(list), defaultdict(list)
    covered = Counter()
    for part in chain(meta["parts"], local["parts"]):
        for row in part["volumes"]:
            # Extra fields identify non-IA sources such as PDFs or diplomatic text.
            if len(row) != 5 or row[0] == 'frUS':
                continue
            source, key = row[:2]
            if key in seen or not word_layout.KEY.fullmatch(key):
                continue
            seen.add(key)
            entry = config.get(source, [])
            is_press = len(entry) > 2 and entry[2] in ('newspaper', 'magazine')
            # Press coverage is balanced by country across titles. Other
            # collections compete individually rather than by catalogue size.
            group = ('press', entry[1] or source) if is_press else ('source', source)
            if key in volumes:
                covered[group] += 1
                continue
            item = (key, row[4])
            if key in priority:
                pilot.append(item)
            elif source == 'bombay':
                bombay.append(item)
            elif is_press:
                press[group].append(item)
            else:
                other[group].append(item)

    def rotate(rows):
        start = slot % max(len(rows), 1)
        return rows[start:] + rows[:start]

    def interleave(groups):
        order = rotate(list(groups))
        if not order:
            return
        # Give the least represented group one early slot. Rotate the
        # others even if every download for that group has been failing.
        first = min(order, key=covered.__getitem__)
        order.remove(first)
        order.insert(0, first)
        for turn in zip_longest(*(rotate(groups[g]) for g in order)):
            yield from (item for item in turn if item)

    # These are opportunities, not quotas. An exhausted stream gives its
    # remaining turns to the other sources, and the global cap always applies.
    streams = (rotate(pilot), interleave(press), rotate(bombay), interleave(other))
    turns = zip_longest(*streams)
    return list(islice((item for turn in turns for item in turn if item), limit))


def save_layout(folder, volumes, key, xml, pages):
    if key in volumes:
        return
    try:
        volumes[key] = word_layout.save(folder, key, xml, pages)
    except Exception as err:
        print('::warning::Skipped layout', key, type(err).__name__, flush=True)


def retry_layout(folder):
    """Optional, separate from text publication; never re-download this run's XML."""
    volumes = layout_manifest(folder)
    queue = json.loads((folder/'.layout-queue.json').read_text())
    deadline = time.monotonic() + LAYOUT_RETRY_SECONDS
    remaining = LAYOUT_RETRY_BYTES
    seen = set(volumes)
    for key, count in queue[:LAYOUT_RETRIES]:
        if time.monotonic() + 1 >= deadline or remaining <= 0:
            break
        if key in seen or not word_layout.KEY.fullmatch(key):
            continue
        seen.add(key)
        time.sleep(1)
        try:
            xml = download(key, False, max_bytes=remaining, deadline=deadline)
            if not xml:
                continue
            remaining -= len(xml)
            save_layout(folder, volumes, key, xml, count)
            if key in volumes:
                word_layout.store(folder, volumes)
                print('Recovered layout', key, count, flush=True)
        except Exception as err:
            print('::warning::Deferred layout', key, type(err).__name__, flush=True)


def run(out, data, cache=None, include_libraries=False, layout_dir=None):
    path=out/'text.json'
    meta=json.loads(path.read_text()) if path.exists() else {'parts':[], 'checked':{}}
    known={v[1] for part in meta['parts'] for v in part['volumes']}
    # The app already searches these packaged OCR postings.
    local = json.loads(Path('local-ocr.json').read_text())
    known.update(v[1] for part in local['parts'] for v in part['volumes'])
    now=int(time.time())
    layouts = None
    if layout_dir is not None:
        try:
            layouts = layout_manifest(layout_dir)
            # Snapshot old omissions before reading new XML. Do not stage this scratch file.
            queue = [] if cache else layout_backlog(meta, local, layouts, now // 1200)
            (layout_dir/'.layout-queue.json').write_text(json.dumps(queue))
        except Exception as err:
            print('::warning::Layout checkout or backfill unavailable', type(err).__name__)
    existing_layouts = len(layouts or {})
    queues=defaultdict(list)
    coverage = Counter(v[0] for part in meta['parts'] for v in part['volumes'])
    coverage.update(v[0] for p in local['parts'] for v in p['volumes'])
    cached_keys = {p.stem for p in cache.glob('*.xml')} if cache else None
    snapshot = data/'international-v2.bin'
    for source,key,title,year in chain(candidates(data), international(coverage, snapshot if snapshot.exists() else None)):
        if not re.fullmatch(r'[\w.-]+',key) or key in known: continue
        if cached_keys is not None and key not in cached_keys: continue
        if meta['checked'].get(key,0)>now-30*86400: continue
        known.add(key)
        group = source if source in ('frUS', 'bombay') else 'international'
        queues[group].append((source,key,title,year))
    # Preserve the smaller import and Bombay co-scheduling budgets. Scale
    # newspaper and library opportunities together in the online rotation.
    international_batch = (72, 350_000_000) if cache else INTERNATIONAL_BATCH
    if queues.get('bombay'):
        international_batch = (24, 350_000_000)
    share = international_batch[0] // 4
    if not cache and queues.get("international"):
        queues["international"] = press_rotation(
            queues["international"], json.loads(Path("collections.json").read_text()), coverage,
            slots=share)
    if not cache and include_libraries:
        # Leave three slots in four for the smaller collections in the rotation.
        upcoming = []
        for row in library_candidates():
            key = row[1]
            if not re.fullmatch(r"[\w.-]+",key) or key in known or meta["checked"].get(key,0)>now-30*86400:
                continue
            known.add(key)
            upcoming.append(row)
            if len(upcoming) == share:
                break
        if upcoming:
            queue = queues["international"]
            for i, row in enumerate(upcoming):
                queue.insert(4*i, row)
    budgets = {'bombay': (200, 950_000_000), 'frUS': (60, 350_000_000),
               'international': international_batch}
    failed=[]
    for group,queue in queues.items():
        errors = 0
        deadline=time.monotonic()+900
        buckets=[defaultdict(list) for _ in range(SHARDS)]
        volumes=[]
        size=0
        limit, cap = budgets[group]
        for (source,key,title,year), job in pending_downloads(queue[:limit], cache, group, deadline):
            if time.monotonic()>deadline or size>cap: break
            try:
                xml=job.result()
                if not xml:
                    meta['checked'][key]=now
                    continue
                postings=defaultdict(list)
                pages=[]
                for loc,heading,text in documents(xml,source=='frUS'):
                    for term in words(text):
                        if len(term)<=70: postings[term].append(len(pages))
                    pages.append([loc,heading])
                if not postings:
                    meta['checked'][key]=now
                    continue
                for term,hits in postings.items():
                    buckets[sum(map(ord,term))%SHARDS][term].append([len(volumes),hits])
                if source=='frUS': pack(out/(key+'.bin'),pages)
                volumes.append([source,key,title[:230],str(year)[:4],len(pages)])
                size+=len(xml)
                if layouts is not None and source != 'frUS':
                    save_layout(layout_dir, layouts, key, xml, len(pages))
                print(key,len(pages),flush=True)
            except Exception as e:
                print('::warning::',key,str(e)[:160],flush=True)
                meta['checked'][key]=now-29*86400  # Retry temporary failures after one day.
                failed.append(key)
                errors += 1
                if errors>=6: break
        print(group, len(volumes), 'volumes,', size, 'bytes,', errors, 'errors', flush=True)
        if volumes:
            name='part-'+str(len(meta['parts']))
            folder=out/name
            folder.mkdir(exist_ok=True)
            for i,bucket in enumerate(buckets):pack(folder/(str(i)+'.bin'),bucket)
            meta['parts'].append(dict(name=name,volumes=volumes,updated=today(),shards=SHARDS))
    path.write_text(json.dumps(meta,ensure_ascii=False,indent=1)+'\n')
    if failed: print('Deferred for retry:',len(failed))
    if layouts is not None and len(layouts) > existing_layouts:
        try:
            word_layout.store(layout_dir, layouts)
            print('New volume layouts:', len(layouts) - existing_layouts)
        except Exception as err:
            print('::warning::Layout manifest write failed', type(err).__name__)


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("data", type=Path)
    parser.add_argument("cache", type=Path, nargs="?")
    parser.add_argument("--libraries", action="store_true")
    parser.add_argument("--layout-dir", type=Path)
    args = parser.parse_args()
    run(args.out, args.data, args.cache, args.libraries, args.layout_dir)

    if args.libraries:
        # The full-text workflow also publishes *.bin. News has an independent
        # refresh interval and must never block a completed OCR batch.
        try:
            from update_community import refresh
            refresh(args.out)
        except Exception as error:
            print("::warning::Press refresh deferred", type(error).__name__)
