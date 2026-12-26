"""Package publisher PDF pages for the static text reader without storing their text.

Usage: python3 index_press.py <outlet ID> <directory>
Input: issues.json (title, country, url, date, language), pages.json (key, url,
pages) and pages/<key>.json (page texts in order, including blank pages).
For reports use reports.json with year instead of date.
Only verified page lists are indexed. Links must belong to the named publisher.
"""
from collections import defaultdict
from datetime import date
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

from update_catalogues import pack, today, words


def pack_issues(source, root, dest=Path('.')):
    outlet = json.loads((dest/'community.json').read_text())['outlets'][source]
    if not outlet.get('archiveText'):
        raise ValueError("Enable archiveText on the publisher first")
    host = urlsplit(outlet['url']).netloc
    local = dest/'local-ocr.json'
    data = json.loads(local.read_text())
    known = {v[1]: v for p in data['parts'] for v in p['volumes']}
    urls = {v[5] for v in known.values() if len(v) > 6 and v[6] == 'publisher'}
    reports = outlet['archiveText'] == 'report'
    manifest = root/('reports.json' if reports else 'issues.json')
    issues = {a['url']: a for a in json.loads(manifest.read_text())}
    volumes = []
    buckets = [defaultdict(list) for _ in range(16)]
    for entry in json.loads((root/'pages.json').read_text()):
        key, url = entry['key'], entry['url']
        issue = issues[url]
        link = urlsplit(url)
        is_pdf = (link.path.lower().endswith('.pdf') or
                  (link.path == '/' and re.fullmatch(r'sdm_process_download=1&download_id=[0-9]+', link.query)))
        if (not re.fullmatch(r'[A-Za-z0-9_-]+', key) or link.scheme != 'https'
                or link.netloc != host or link.fragment or not is_pdf
                or issue['country'] != outlet['country']):
            raise ValueError(f'Unexpected publisher or key for {key}')
        if key in known:
            if known[key][0] != source or known[key][5:7] != [url, 'publisher']:
                raise ValueError(f'Conflicting key {key}')
            continue
        if url in urls:
            raise ValueError('Duplicate issue URL')
        pages = json.loads((root/'pages'/(key+'.json')).read_text())
        if not isinstance(pages, list) or len(pages) != entry['pages']:
            raise ValueError(f'Wrong page count for {key}')
        hits = defaultdict(list)
        for page, text in enumerate(pages):
            for word in words(text):
                if len(word) <= 70:
                    hits[word].append(page)
        if not hits:
            raise ValueError(f'No searchable pages for {key}')
        for word in sorted(hits):
            buckets[sum(map(ord, word)) % len(buckets)][word].append([len(volumes), hits[word]])
        year = str(date(issue['year'], 1, 1).year if reports else date.fromisoformat(issue['date']).year)
        volume = [source, key, issue['title'], year, len(pages), url, 'publisher',
                  issue.get('language', ''), issue.get('date', year)]
        volumes.append(volume)
        known[key] = volume
        urls.add(url)
    if not volumes:
        return
    name = 'part-local-' + str(len(data['parts']))
    folder = dest/'public/indices'/name
    folder.mkdir()
    for shard, postings in enumerate(buckets):
        pack(folder/f'{shard}.bin', postings)
    data['parts'].append(dict(name=name, volumes=volumes, updated=today(), shards=len(buckets)))
    local.write_text(json.dumps(data, ensure_ascii=False, indent=1)+'\n')
    print(name, len(volumes), 'issues', sum(v[4] for v in volumes), 'pages')


if __name__ == '__main__':
    pack_issues(sys.argv[1], Path(sys.argv[2]))
