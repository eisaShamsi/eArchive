"""Generate public/indices/pilot/languages.json from declared IA languages.

Run python3 pilot_languages.py after pilot_index.py, with the library-index
branch fetched. This is an offline, ID-only join of two immutable catalogues
and the IA metadata snapshot in pilot_language_supplement.json.
The values describe items, not pages. Never infer a language from a title,
collection, location or script. Unknown and contradictory entries are absent.
"""
from collections import defaultdict
from itertools import chain
from pathlib import Path
import json
import re

from pilot_index import CATALOGUE, DEST, buckets, read

LIBRARIES = 'f84331162893a7df49723ba0205e41bd59391375'


def catalogue_languages(ids):
    # Resolve the compact ID lists first, then open only relevant row shards.
    parts = read(LIBRARIES, 'libraries.json')['parts']
    paths = [p['name'] + '/ids.bin' for p in parts]
    targets = set()
    for part, keys in zip(parts, buckets(LIBRARIES, paths)):
        for i, key in enumerate(keys):
            if key in ids:
                targets.add(f"{part['name']}/r{i // 5000}.bin")
    for rows in buckets(LIBRARIES, sorted(targets)):
        for key, _, _, _, language in rows:
            if key in ids:
                yield key, language
    for rows in buckets(CATALOGUE, ['public/indices/international.bin']):
        for _, key, _, _, _, language, *_ in rows:
            if key in ids:
                yield key, language


def resolve(entries):
    records = defaultdict(set)
    for key, language in entries:
        if not isinstance(language, str) or not language.strip():
            continue
        if re.search(r'\b(?:unknown|und|mul|zxx|unspecified|none)\b', language, re.I):
            continue
        records[key].add(language.strip())
    return {key: next(iter(values)) for key, values in records.items() if len(values) == 1}


def build():
    volumes = json.loads((DEST / 'manifest.json').read_bytes())['volumes']
    ids = {v['id'] for v in volumes}
    supplement = json.loads(Path('pilot_language_supplement.json').read_bytes())
    extra = supplement['languages']
    omitted = set(supplement['exclude'])
    if not set(extra).union(omitted) <= ids:
        raise ValueError('Review language supplement for this sample')
    languages = resolve(chain(catalogue_languages(ids), extra.items()))
    for key in omitted:
        languages.pop(key, None)
    (DEST / 'languages.json').write_text(
        json.dumps(languages, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n',
        encoding='utf-8')
    print(len(languages), 'items,', sum(v['count'] for v in volumes if v['id'] in languages),
          'sample pages with an item language')


if __name__ == '__main__':
    build()
