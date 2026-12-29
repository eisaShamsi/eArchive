"""Build a compact, offline index from DOAJ journal metadata (CC BY-SA 4.0).

Usage: python3 index_journals.py [local.csv.gz]
Rebuild after updating academic.bin. Requires the Debian iso-codes data files.
Rows describe journals, not individual articles or syllabus assignments.
"""
import csv
import gzip
import hashlib
import io
import json
import re
import sys
import unicodedata
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlparse

SOURCE = 'https://doaj.org/csv'
ISO = Path('/usr/share/iso-codes/json')
BASE = Path(__file__).parent / 'public' / 'indices'


def normalized(text):
    return ' '.join(unicodedata.normalize('NFC', text).casefold().split())


def publishers(rows):
    # Only a complete unique institutional name within one country qualifies.
    # Don't guess from acronyms, domain names, departments or press suffixes.
    names = defaultdict(set)
    for ror, country, name, ar, _, _, _, inactive in rows:
        if not inactive:
            for value in (name, ar):
                if len(value) >= 8:
                    names[country, normalized(value)].add(ror)
    return {k: next(iter(v)) for k, v in names.items() if len(v) == 1}


def iso_lookup():
    countries = {'kosovo': 'XK'}
    for item in json.loads((ISO / 'iso_3166-1.json').read_text())['3166-1']:
        for key in ['name', 'common_name', 'official_name']:
            if key in item:
                countries[normalized(item[key])] = item['alpha_2']
    langs = {'Malay (macrolanguage)': 'ms', 'Serbo-Croatian': 'sh', 'Southern Sotho': 'st',
             'Swahili (macrolanguage)': 'sw', 'Nepali (macrolanguage)': 'ne', 'Norwegian Bokmål': 'nb', 'Modern Greek (1453-)': 'el',
             'Persian': 'fa', 'Greek': 'el', 'Chinese': 'zh', 'Swahili': 'sw',
             'Portuguese': 'pt', 'Farsi': 'fa', 'Romanian': 'ro', 'Dutch': 'nl',
             'Turkish': 'tr', 'Korean': 'ko'}
    for item in json.loads((ISO / 'iso_639-2.json').read_text())['639-2']:
        for name in item['name'].split('; '):
            langs.setdefault(name, item.get('alpha_2', item['alpha_3']))
    return countries, langs


def build(data):
    rows = json.loads(gzip.decompress((BASE / 'academic.bin').read_bytes()))['rows']
    names = publishers(rows)
    countries, langs = iso_lookup()
    journals = {}
    for item in csv.DictReader(io.StringIO(data.decode('utf-8-sig'))):
        uid = item['URL in DOAJ'].split('/')[-1]
        if not re.fullmatch('[a-f0-9]{32}', uid) or uid in journals:
            raise ValueError('Invalid DOAJ identifier: ' + uid)
        pub = item['Publisher'].strip()
        country = countries[normalized(item['Country of publisher'])]
        key = names.get((country, normalized(pub)), '')
        langs_in = [langs.get(v, v) for v in item['Languages in which the journal accepts manuscripts'].split(', ')]
        issns = list(dict.fromkeys(v for v in (item['Journal EISSN (online version)'],
                                               item['Journal ISSN (print version)']) if v))
        url = item['Journal URL'].strip()
        parsed = urlparse(url)
        if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password:
            url = ''
        review = item['Review process'].lower()
        kind = ('double' if review in ('double anonymous peer review', 'double blind peer review')
                else 'single' if review == 'single anonymous peer review'
                else 'open' if review == 'open peer review'
                else 'peer' if 'peer review' in review else 'editor' if review == 'editorial review' else '')
        journals[uid] = [uid, item['Journal title'].strip(), item['Alternative title'].strip(),
                         pub, country, key, issns, url, item['Keywords'].strip(),
                         item['LCC Codes'].split('|'), item['Subjects'], langs_in, kind]
    out = sorted(journals.values(), key=lambda r: (not r[5], normalized(r[1]), r[0]))
    if len(out) < 20000 or len({r[4] for r in out}) < 130:
        raise ValueError('Incomplete DOAJ export')
    print('Journals, countries, name matches, unique educational publishers, matched countries:',
          len(out), len({r[4] for r in out}), sum(bool(r[5]) for r in out),
          len({r[5] for r in out if r[5]}), len({r[4] for r in out if r[5]}))
    meta = dict(source=SOURCE, sha256=hashlib.sha256(data).hexdigest(), rows=out)
    print('CSV SHA-256', meta['sha256'])
    counts = Counter(r[5] for r in out if r[5])
    (BASE.parent.parent / 'academic-journal-counts.json').write_text(
        json.dumps(counts, sort_keys=True, indent=2) + '\n')
    return gzip.compress(json.dumps(meta, ensure_ascii=False, separators=(',', ':')).encode(), mtime=0)


if __name__ == '__main__':
    if len(sys.argv) > 1:
        data = Path(sys.argv[1]).read_bytes()
        if data.startswith(b'\x1f\x8b'):
            data = gzip.decompress(data)
    else:
        with urllib.request.urlopen(SOURCE, timeout=90) as response:
            data = response.read()
    (BASE / 'academic-journals.bin').write_bytes(build(data))
