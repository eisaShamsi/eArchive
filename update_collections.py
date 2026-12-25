"""Index the public items in selected Internet Archive collections."""
from pathlib import Path
import json
import gzip
import re
import sys
import time
from gutenberg import catalogue
from update_catalogues import IA, fetch, today, clean, pack


def collect(key, media="texts"):
    rows = {}
    page = 1
    query = f'collection:{key} AND mediatype:{media}'
    total = None
    after = ''
    while True:
        time.sleep(1)
        result = fetch(IA, q=query + after,
                       fl='identifier,title,creator,year,language,subject', sort='identifier asc',
                       rows=2000, page=page, output='json')['response']
        if total is None:
            total = result['numFound']
        for doc in result['docs']:
            ident = doc.get('identifier','')
            if not re.fullmatch(r'[\w.-]+',ident) or ident in ('.','..') or not doc.get('title'):
                continue
            rows[ident] = [ident] + [clean(doc.get(k))[:limit] for k,limit in
                     [('title',350),('creator',160),('year',4),('language',80),('subject',180)]]
        if page*2000 >= result['numFound'] or not result['docs']:
            break
        if page == 5:
            # The search endpoint has a 10k result window. Continue past the last ID.
            last = result['docs'][-1]['identifier']
            if not re.fullmatch(r'[\w.-]+', last):
                raise ValueError('Invalid pagination key')
            next_range = ' AND identifier:{' + last + ' TO *}'
            if after == next_range:
                raise ValueError('Repeated pagination key')
            after, page = next_range, 1
        else:
            page += 1
    if not rows or len(rows) > total:
        raise ValueError('Invalid record count')
    return list(rows.values()), total


def combine(out):
    rows = []
    for key in json.loads(Path("collections.json").read_text()):
        if key == 'ebooks':
            continue
        with gzip.open(out/(key+'.bin')) as file:
            rows.extend([[key,*r] for r in json.load(file)])
    pack(out.parent/'international-v2.bin',rows)
    print(len(rows),'records')


def run(out):
    out.mkdir(exist_ok=True)
    path = out/'collections.json'
    stats = json.loads(path.read_text()) if path.exists() else {}
    failed = []
    for key, config in json.loads(Path('collections.json').read_text()).items():
        try:
            start = time.monotonic()
            rows, total = catalogue() if key == "ebooks" else collect(key, config[3] if len(config) > 3 else 'texts')
            if len(rows) < stats.get(key,{}).get('count',0) * .95:
                raise ValueError('Unexpected drop in records')
            pack(out/(key+'.bin'), rows)
            stats[key] = dict(count=len(rows), total=total, updated=today(), seconds=round(time.monotonic()-start,4))
            print(key, len(rows), total, flush=True)
        except Exception as exc:
            print('::warning::', key, str(exc)[:150],flush=True)
            failed.append(key)
    combine(out)
    path.write_text(json.dumps(stats,indent=2)+'\n')
    if failed:
        sys.exit('Retained previous data for '+', '.join(failed))


if __name__ == '__main__':
    run(Path(sys.argv[1]))
