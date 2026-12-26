"""Build compact first-publication events from complete index branch histories."""
import gzip
import json
import subprocess
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path
from audit_day import BASELINE, git, link

FILES = {
    'catalogues': ['bl-*/rows-*.bin','british.bin','agda.bin','international.bin',
                   'international-v2.bin','collections/ebooks.bin','bombay.bin','holdings.bin',
                   'broadcasts/programmes.bin','broadcasts/shahid.bin'],
    'country-index': ['globalDocs.bin'],
    'text-index': ['frus*.bin'],
    'library-index': ['set-*/ids.bin'],
}


def identifiers(path, rows):
    if path.endswith('/ids.bin'):
        for key in rows:
            yield 'IA', key
    elif path == 'collections/ebooks.bin':
        for row in rows:
            yield 'PG', row[0]
    elif path == 'globalDocs.bin':
        for source, key, *_ in rows:
            if source.startswith('wb'):
                yield 'link', link(key)
            elif not source.startswith('fr'):
                yield source[:2], key
    elif path.startswith('frus'):
        for key, _ in rows:
            yield 'FRUS', (path, key)
    elif path in ('holdings.bin','broadcasts/programmes.bin'):
        for row in rows:
            url = row[2 if path == 'holdings.bin' else 3]
            if url.startswith('https://'):
                yield 'link', link(url)
    elif path == 'broadcasts/shahid.bin':
        for row in rows:
            if '/id-' in row[3]:
                yield 'shahid', row[3].split('/id-')[-1]
    else:
        source, column = ('BL',0)
        if path.startswith('international'):
            source, column = 'IA',1
        elif path == 'bombay.bin':
            source, column = 'IA',3
        elif path == 'agda.bin':
            source = 'AGDA'
        for row in rows:
            if row[column]:
                yield source, row[column]


def changes(ref, paths):
    raw = git('log','--first-parent','--diff-merges=first-parent','--reverse',
              '--format=@%ct','--raw','--no-abbrev','--no-renames',ref,'--',*paths)
    if not raw:
        raise ValueError('Missing index history '+ref)
    for line in raw.splitlines():
        if line.startswith('@'):
            stamp = int(line[1:])
        elif line.startswith(':'):
            info, path = line.split('\t')
            blob, op = info.split()[-2:]
            if op != 'D':
                yield stamp, path, blob


def events(changes):
    seen = defaultdict(set)
    batches = defaultdict(Counter)
    for stamp, path, blob in sorted(changes):
        rows = json.loads(gzip.decompress(subprocess.check_output(['git','cat-file','blob',blob])))
        for source, key in identifiers(path, rows):
            if key not in seen[source]:
                seen[source].add(key)
                batches[stamp][source] += 1
    return sorted(batches.items())


if __name__ == '__main__':
    if git('rev-parse','--is-shallow-repository') != 'false':
        raise SystemExit('Complete index history required')
    heads = {branch: git('rev-parse','origin/'+branch) for branch in FILES}
    through = int(time.time())
    batches = events(change for branch, ref in heads.items() for change in changes(ref,FILES[branch]))
    result = dict(through=through,heads=heads,batches=batches)
    Path(sys.argv[1]).write_text(json.dumps(result,indent=1)+'\n')
    print(sum(sum(c.values()) for t,c in batches if max(BASELINE,through-86400)<t<=through))
