"""Pin the pilot subset of a published layout-index/positions.json manifest.

Counts refer to images with one or more valid boxes, never new records.
Viewer searches may reach images outside the sampled 100k page IDs.
"""
from collections import Counter
import gzip
import json
from pathlib import Path
import sys

ROOT = Path('public/indices/pilot')


def snapshot(source, root=ROOT):
    layout = json.loads(source.read_text())
    if layout.get('version') != 1:
        raise ValueError('Unexpected layout version')
    plan = json.loads((root/'manifest.json').read_text())
    positions = json.loads(gzip.decompress((root/'pages.bin').read_bytes()))['positions']
    volumes, by_type = {}, Counter()
    for item in plan['volumes']:
        key = item['id']
        entry = layout['volumes'].get(key)
        if not entry:
            continue
        if entry[2] != item['images']:
            raise ValueError(f'Image count mismatch for {key}')
        volumes[key] = entry
        base = item['base']
        selected = set(positions[base:base + item['count']])
        by_type[item['type']] += sum(i in selected for a, b in entry[4] for i in range(a, b))
    coverage = dict(version=plan['version'], pages=sum(by_type.values()), byType=by_type)
    return dict(version=1, coverage=coverage, volumes=volumes,
                pages=sum(b-a for v in volumes.values() for a, b in v[4]),
                words=sum(v[3] for v in volumes.values()))


if __name__ == '__main__':
    info = snapshot(Path(sys.argv[1]))
    (ROOT/'locations.json').write_text(json.dumps(info, sort_keys=True, separators=(',', ':'))+'\n')
    print(len(info['volumes']), info['pages'], info['words'], info['coverage'])
