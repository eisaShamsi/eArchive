"""Index the public textual items in selected Internet Archive collections."""
from pathlib import Path
import json
import gzip
import re
import sys
import time
from update_catalogues import IA, fetch, today, clean, pack


def collect(key):
    rows = {}
    page = 1
    while True:
        time.sleep(1)
        result = fetch(IA, q=f'collection:{key} AND mediatype:texts',
                       fl='identifier,title,creator,year,language,subject', sort='identifier asc',
                       rows=2000, page=page, output='json')['response']
        total = result['numFound']
        for doc in result['docs']:
            ident = doc.get('identifier','')
            if not re.fullmatch(r'[\w.-]+',ident) or ident in ('.','..') or not doc.get('title'):
                continue
            rows[ident] = [ident] + [clean(doc.get(k))[:limit] for k,limit in
                     [('title',350),('creator',160),('year',4),('language',80),('subject',180)]]
        if page*2000 >= total or not result['docs'] or page == 5:
            break
        page += 1
    if not rows or len(rows) > total:
        raise ValueError('Invalid record count')
    return list(rows.values()), total


def combine(out):
    rows = []
    for key in json.loads(Path("collections.json").read_text()):
        with gzip.open(out/(key+'.bin')) as file:
            rows.extend([[key,*r] for r in json.load(file)])
    pack(out.parent/'international-v2.bin',rows)
    print(len(rows),'records')


def run(out):
    out.mkdir(exist_ok=True)
    path = out/'collections.json'
    stats = json.loads(path.read_text()) if path.exists() else {}
    failed = []
    for key in json.loads(Path('collections.json').read_text()):
        try:
            start = time.monotonic()
            rows, total = collect(key)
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
