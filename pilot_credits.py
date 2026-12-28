"""Refresh pilot-credits.json from the public Internet Archive catalogue.

Run python3 pilot_credits.py after generating the pilot manifest. Only the
exact IA item identifier is a join key. No author or publisher is inferred
from a title, upload account, collection, or another edition.
"""
from datetime import datetime, timezone
from html import unescape
import json
from pathlib import Path
import re
import subprocess
from tempfile import NamedTemporaryFile
import time
import unicodedata

ROOT = Path(__file__).resolve().parent
MANIFEST = ROOT / 'public/indices/pilot/manifest.json'
DEST = ROOT / 'pilot-credits.json'
SOURCE = 'https://archive.org/advancedsearch.php'
BATCH = 50


def label(raw):
    values = raw if isinstance(raw, list) else [raw]
    labels = []
    for value in values:
        if value is None:
            continue
        if not isinstance(value, str):
            raise ValueError('Unexpected catalogue label type')
        value = unicodedata.normalize('NFC', unescape(value))
        value = re.sub(r'<[^<>]*>|[\x00-\x1f\x7f-\x9f]', ' ', value)
        value = re.sub(r'[\u202a-\u202e\u2066-\u2069\ufeff]', '', value)
        value = ' '.join(value.split())
        # Some catalogues put a year, "not available", or an imprint such
        # as "[Paris : s.n.]" (no publisher) in a credit field. These must
        # not connect unrelated records to a fictitious common source.
        if (not any(c.isalpha() for c in value)
                or re.fullmatch(r'unknown|not available|n/a|unspecified', value, re.I)
                or re.search(r'(?:^|:)\s*\[?(?:s\.?\s*n|n\.?\s*p)\.?\]?\.?$', value, re.I)):
            continue
        if value not in labels:
            labels.append(value)
    return ' | '.join(labels)


def fetch(ids):
    query = 'identifier:(' + ' OR '.join(f'"{i}"' for i in ids) + ')'
    command = [
        'curl', '-fsSG', '--max-time', '25', SOURCE,
        '--data-urlencode', 'q=' + query,
        '--data-urlencode', 'fl[]=identifier,creator,publisher',
        '--data-urlencode', 'output=json',
        '--data-urlencode', 'rows=60',
    ]
    for attempt in range(3):
        try:
            result = json.loads(subprocess.check_output(command, timeout=30))
            break
        except (subprocess.SubprocessError, json.JSONDecodeError):
            if attempt == 2:
                raise
            time.sleep(2 ** (attempt + 1))
    response = result['response']
    docs = response['docs']
    if (result['responseHeader']['status'] != 0 or response['start'] != 0
            or not isinstance(docs, list) or len(docs) != response['numFound']):
        raise ValueError('Incomplete catalogue response')
    return docs


def collect(ids):
    records = {}
    matched = set()
    for start in range(0, len(ids), BATCH):
        if start:
            time.sleep(0.4)
        batch = ids[start:start+BATCH]
        docs = fetch(batch)
        for doc in docs:
            identifier = doc['identifier']
            if identifier not in batch or identifier in matched:
                raise ValueError(f'Unexpected or duplicate item: {identifier!r}')
            matched.add(identifier)
            fields = {'author': label(doc.get('creator')),
                      'publisher': label(doc.get('publisher'))}
            if any(fields.values()):
                records[identifier] = {k: v for k, v in fields.items() if v}
        print(f'{start + len(batch)}/{len(ids)} queried, {len(matched)} matched, '
              f'{len(records)} with credits', flush=True)
    if not records or len(matched) < len(ids) * 0.95:
        raise ValueError('Unexpected loss of catalogue coverage')
    return records


def publish(records, current_ids):
    scope = set(current_ids)
    if not records or not records.keys() <= scope:
        raise ValueError('Expected credits for current manifest identifiers only')
    if DEST.exists():
        prior = json.loads(DEST.read_bytes())['records']
        lost = [i for i, fields in prior.items()
                if i in scope and not fields.keys() <= records.get(i, {}).keys()]
        if lost:
            raise ValueError(f'Review missing credits for {len(lost)} items: {lost[:5]}')
    data = {'source': SOURCE, 'retrieved': datetime.now(timezone.utc).date().isoformat(),
            'records': dict(sorted(records.items()))}
    with NamedTemporaryFile(dir=DEST.parent, delete=False, mode='w', encoding='utf-8') as tmp:
        path = Path(tmp.name)
        try:
            json.dump(data, tmp, ensure_ascii=False, separators=(',', ':'))
            tmp.write('\n')
            tmp.close()
            path.chmod(0o644)
            path.replace(DEST)
        finally:
            path.unlink(missing_ok=True)


def build():
    volumes = json.loads(MANIFEST.read_bytes())['volumes']
    ids = [v['id'] for v in volumes]
    if not ids or len(ids) != len(set(ids)) or any(
            not re.fullmatch(r'[A-Za-z0-9_.-]+', v['id'])
            or v['url'] != 'https://archive.org/details/' + v['id'] for v in volumes):
        raise ValueError('Manifest must contain unique Internet Archive identifiers')
    records = collect(ids)
    publish(records, ids)
    print('Authors:', sum('author' in f for f in records.values()),
          'publishers:', sum('publisher' in f for f in records.values()),
          'pages in volumes with credits:', sum(v['count'] for v in volumes if v['id'] in records))


if __name__ == '__main__':
    build()
