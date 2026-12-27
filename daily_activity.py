"""Build compact first-publication events from complete index branch histories."""
import gzip
import hashlib
import os
import tempfile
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
    """Reference counter for tests and small audits."""
    seen = defaultdict(set)
    batches = defaultdict(Counter)
    for stamp, path, blob in sorted(changes):
        rows = json.loads(gzip.decompress(subprocess.check_output(['git','cat-file','blob',blob])))
        for source, key in identifiers(path, rows):
            if key not in seen[source]:
                seen[source].add(key)
                batches[stamp][source] += 1
    return sorted(batches.items())


def read_blobs(entries):
    """Fetch only the blobs needed from a blobless, complete-history checkout."""
    if not entries:
        return
    if subprocess.run(['git', 'config', '--get', 'remote.origin.promisor'],
                      capture_output=True).stdout.strip() == b'true':
        wanted = sorted({blob for _, _, blob in entries})
        # Never ask the server for one object per connection.
        for i in range(0, len(wanted), 2048):
            request = ''.join(b + '\n' for b in wanted[i:i+2048])
            subprocess.run(['git','fetch','--no-tags','--no-write-fetch-head',
                            '--recurse-submodules=no','--filter=blob:none',
                            '--stdin','origin'], input=request.encode(), check=True)
    # A single process also reuses Git's packfile and delta caches.
    with subprocess.Popen(['git','cat-file','--batch'], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE) as proc:
        for stamp, path, blob in entries:
            proc.stdin.write((blob + '\n').encode())
            proc.stdin.flush()
            name, kind, size = proc.stdout.readline().split()
            if kind != b'blob' or name.decode() != blob:
                raise ValueError('Unexpected object for ' + path)
            data = proc.stdout.read(int(size))
            if proc.stdout.read(1) != b'\n':
                raise ValueError('Incomplete blob for ' + path)
            yield stamp, path, json.loads(gzip.decompress(data))
        proc.stdin.close()
        if proc.wait():
            raise ValueError('Incomplete Git history')


def count_library(rows, bins=64):
    """Partition opaque IDs before counting. The hash only selects a bucket.
    Dedupe uses each complete identifier, including across libraries and Bombay.
    Within each bucket, first appearance order is preserved.
    """
    counts = Counter()
    with tempfile.TemporaryDirectory() as folder:
        files = [Path(folder)/str(i) for i in range(bins)]
        for stamp, path, data in rows:
            groups = defaultdict(list)
            for _, key in identifiers(path, data):
                groups[hash(key) % bins].append(key)
            for bucket, keys in groups.items():
                with files[bucket].open('a', encoding='utf-8') as f:
                    f.write(json.dumps([stamp, keys], separators=(',', ':')) + '\n')
        seen = set()
        for file in files:
            if not file.exists():
                continue
            seen.clear()
            with file.open(encoding='utf-8') as f:
                for line in f:
                    stamp, keys = json.loads(line)
                    before = len(seen)
                    seen.update(keys)
                    if len(seen) > before:
                        counts[stamp] += len(seen) - before
    return [(stamp, {'IA': n}) for stamp, n in sorted(counts.items())]


def count_other(rows):
    seen = defaultdict(set)
    batches = defaultdict(Counter)
    for stamp, path, data in rows:
        for source, key in identifiers(path, data):
            if source == 'IA':
                raise ValueError('All Internet Archive IDs must share the same deduplication pass')
            if key not in seen[source]:
                seen[source].add(key)
                batches[stamp][source] += 1
    return sorted(batches.items())


def digest(entries, batches):
    # Also invalidate the cached result if counting rules or prior totals change.
    sha = hashlib.sha256(Path(__file__).read_bytes())
    sha.update(Path(__file__).with_name('audit_day.py').read_bytes())
    sha.update(json.dumps([entries, batches], sort_keys=True).encode())
    return sha.hexdigest()


def calculate(entries, prior, reader=read_blobs):
    # Library updates need not rescan decades of diplomatic/bibliographic data.
    # Text-only updates that publish no new FRUS documents can reuse both halves.
    groups = {'IA': [], 'other': []}
    for entry in sorted(entries):
        path = entry[1]
        is_ia = path.startswith('international') or path.endswith('/ids.bin') or path == 'bombay.bin'
        groups['IA' if is_ia else 'other'].append(entry)
    fingerprints = {}
    total = defaultdict(Counter)
    for group, selected in groups.items():
        old = []
        for t, batch in prior.get('batches', []):
            subset = {s: n for s, n in batch.items() if (s == 'IA') == (group == 'IA')}
            if subset:
                old.append((t, subset))
        if prior.get('fingerprints', {}).get(group) == digest(selected, old):
            result = old
        else:
            count = count_library if group == 'IA' else count_other
            result = count(reader(selected))
        fingerprints[group] = digest(selected, result)
        for t, batch in result:
            total[t].update(batch)
    return sorted(total.items()), fingerprints


def summarize(batches, through):
    cutoff = max(BASELINE, through - 86400)
    balance = 0
    by_source = Counter()
    for t, counts in batches:
        if t <= BASELINE:
            balance += sum(counts.values())
        if cutoff < t <= through:
            by_source.update(counts)
    return balance, by_source


if __name__ == '__main__':
    if git('rev-parse', '--is-shallow-repository') != 'false':
        raise SystemExit('Complete index history required')
    heads = {branch: git('rev-parse','origin/'+branch) for branch in FILES}
    through = int(time.time())
    target = Path(sys.argv[1])
    prior = json.loads(target.read_text()) if target.exists() and target.stat().st_size else {}
    entries = (change for branch, ref in heads.items() for change in changes(ref, FILES[branch]))
    batches, fingerprints = calculate(entries, prior)
    if not batches or batches[-1][0] > through:
        raise ValueError('Empty or future-dated index')
    result = dict(through=through,heads=heads,batches=batches,fingerprints=fingerprints)
    target.write_text(json.dumps(result,indent=1)+'\n')
    opening, sources = summarize(batches, through)
    total = sum(sources.values())
    print(total)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as f:
            stamp = time.strftime('%Y-%m-%d %H:%M:%S UTC', time.gmtime(through))
            f.write(f'## First publications in the 24 hours ending {stamp}\n\n')
            f.write(f'**{total:,}** unique records. Daily target 1,000,000. '
                    f'Shortfall {max(0, 1_000_000-total):,}.\n\n')
            f.write(f'Opening balance of {opening:,} records excluded. '
                    'OCR pages, word coordinates and updates do not count.\n\n')
            for source, count in sources.most_common():
                f.write(f'- {source} · {count:,}\n')
