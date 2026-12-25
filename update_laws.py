"""Build section-level postings for the public English Constitute editions."""
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
import gzip
import json
import re
import sys
import time

from update_catalogues import fetch, pack, today, words


class Sections(HTMLParser):
    def __init__(self):
        super().__init__()
        self.sections = defaultdict(list)
        self.stack = []
        self.active = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'div':
            identifier = attrs.get('id', '')
            self.stack.append(int(identifier[1:]) if re.fullmatch('s[0-9]+', identifier) else None)
        if tag == 'p' and 'content' in attrs.get('class', '').split():
            self.active = next((i for i in reversed(self.stack) if i is not None), None)

    def handle_data(self, data):
        if self.active is not None:
            self.sections[self.active].append(data)

    def handle_endtag(self, tag):
        if tag == 'p':
            self.active = None
        if tag == 'div' and self.stack:
            self.stack.pop()


def run(out, cache=None):
    editions = [r for r in json.load(gzip.open(out/'globalDocs.bin')) if r[0].startswith('cc')]
    volumes = []
    buckets = [defaultdict(list) for _ in range(128)]
    failed = []
    for country, key, year, title, *_ in editions:
        if not re.fullmatch(r'[\w.-]+', key):
            raise ValueError(key)
        try:
            if not cache:
                time.sleep(1)
            html = (cache/key).read_text() if cache else fetch('https://www.constituteproject.org/constitution/'+key)
            parser = Sections()
            parser.feed(html)
            parser.close()
            index = defaultdict(list)
            for loc, content in parser.sections.items():
                for word in sorted(words(' '.join(content))):
                    if len(word) <= 70:
                        index[word].append(loc)
            if len(index) < 50:
                raise ValueError('no readable sections')
            for word, positions in index.items():
                buckets[sum(map(ord, word)) % len(buckets)][word].append([len(volumes), positions])
            volumes.append([country,key,title,year,len(parser.sections)])
        except Exception as exc:
            print('Unavailable:',key,str(exc)[:120],flush=True)
            failed.append(key)
    path = out/'law.json'
    if path.exists():
        old = json.loads(path.read_text())['parts'][0]['volumes']
        counts = {v[1]:v[4] for v in volumes}
        if any(counts.get(v[1],0)<.95*v[4] for v in old):
            raise ValueError('Preserve previous index after missing or incomplete editions')
    if len(volumes) < .9*len(editions):
        raise ValueError('Incomplete download')
    part = dict(name='part-0', shards=len(buckets), volumes=volumes, updated=today())
    folder = out/'laws'/part['name']
    folder.mkdir(parents=True,exist_ok=True)
    for n,bucket in enumerate(buckets):
        pack(folder/(str(n)+'.bin'), bucket)
    meta = dict(parts=[part], count=len(volumes), total=len(editions), sections=sum(v[4] for v in volumes), updated=today())
    path.write_text(json.dumps(meta,ensure_ascii=False,indent=1)+'\n')
    print(len(volumes), 'editions',meta['sections'],'sections',len(failed),'unavailable')


if __name__=='__main__':
    run(*map(Path,sys.argv[1:]))
