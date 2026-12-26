"""Count distinct published source records added over a rolling day (full Git history required)."""
from collections import Counter
from datetime import datetime, timezone
import gzip
import json
import subprocess
from urllib.parse import unquote

BASELINE = int(datetime(2026, 12, 25, 16, 19, 56, tzinfo=timezone.utc).timestamp())


def git(*args):
    return subprocess.check_output(['git', *args]).decode().strip()


def snapshot(branch, end):
    return git('rev-list', '-1', f'--before=@{end}', 'origin/' + branch)


def read(commit, name):
    data = subprocess.check_output(['git', 'show', commit + ':' + name])
    return json.loads(gzip.decompress(data) if name.endswith('.bin') else data)


def link(url):
    # Conservatively collapse alternate links with query strings and fragments.
    return unquote(url).split('?')[0].split('#')[0].rstrip('/')


def records(end):
    cat = snapshot('catalogues', end)
    text = snapshot('text-index', end)
    countries = snapshot('country-index', end)
    print(datetime.fromtimestamp(end, timezone.utc), cat[:8], text[:8], countries[:8])
    for branch, ref in [('catalogues', cat), ('text-index', text), ('country-index', countries)]:
        if not ref:
            root = git('rev-list', '--max-parents=0', 'origin/' + branch).splitlines()[-1]
            print('No prior snapshot for', branch, 'first commit', root[:8],
                  git('show', '-s', '--format=%cI', root), 'initial publication included')
    if cat:
        files = set(git('ls-tree', '-r', '--name-only', cat).splitlines())
        def rows(name):
            return read(cat, name) if name in files else []
        for part in read(cat, 'catalogues.json')['british']['parts']:
            for i in range((part['count'] + 4999) // 5000):
                for row in read(cat, f"bl-{part['start']}/rows-{i}.bin"):
                    yield 'BL', row[0]
        for row in rows('british.bin'):
            yield 'BL', row[0]
        for row in rows('agda.bin'):
            yield 'AGDA', row[0]
        for row in rows('international-v2.bin' if 'international-v2.bin' in files else 'international.bin'):
            yield 'IA', row[1]
        for row in rows('collections/ebooks.bin'):
            yield 'PG', row[0]
        for row in rows('bombay.bin'):
            if row[3]:
                yield 'IA', row[3]
        for file, index in [('holdings.bin', 2), ('broadcasts/programmes.bin', 3)]:
            for row in rows(file):
                if row[index].startswith('https://'):
                    yield 'link', link(row[index])
        for row in rows('broadcasts/shahid.bin'):
            if '/id-' in row[3]:
                yield 'shahid', row[3].split('/id-')[-1]
    libraries = snapshot('library-index', end)
    if libraries:
        for part in read(libraries, 'libraries.json')['parts']:
            for key in read(libraries, part["name"]+'/ids.bin'):
                yield 'IA', key
    if countries:
        for source, ident, *_ in read(countries, 'globalDocs.bin'):
            # A transnational property can have several country tags.
            if source.startswith('wb'):
                yield 'link', link(ident)
            elif not source.startswith('fr'):
                yield source[:2], ident
    if text:
        # Count individually addressed documents, excluding parent volumes and OCR pages.
        for part in read(text, 'text.json')['parts']:
            for source, key, *_ in part['volumes']:
                if source == 'frUS':
                    for doc, _ in read(text, key + '.bin'):
                        yield 'FRUS', (key, doc)


if __name__ == '__main__':
    if git('rev-parse', '--is-shallow-repository') != 'false':
        raise SystemExit('Fetch full history first')
    now = int(datetime.now(timezone.utc).timestamp())
    old = set(records(max(BASELINE, now - 86400)))
    current = set(records(now))
    added = current - old
    print('previous', len(old), 'current', len(current), 'added', len(added), 'removed', len(old-current))
    counts = Counter(source for source, ident in added)
    print(counts)
    print('BL and FRUS document IDs alone', counts['BL'] + counts['FRUS'])
