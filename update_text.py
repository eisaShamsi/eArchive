"""Index TEI documents and public OCR by page, retaining only token postings."""
import gzip
import io
import json
import re
import sys
import time
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote
from xml.etree import ElementTree as ET
from update_catalogues import clean, fetch, pack, today, words

SHARDS = 128
XML_ID = '{http://www.w3.org/XML/1998/namespace}id'
TEI = '{http://www.tei-c.org/ns/1.0}'


def unpack(path):
    with gzip.open(path) as f:
        return json.load(f)


def documents(xml, diplomatic):
    if diplomatic:
        for node in ET.fromstring(xml).iter(TEI + 'div'):
            key = node.get(XML_ID, '')
            if node.get('type') != 'document' or not re.fullmatch(r'[\w.-]+', key):
                continue
            heading = node.find(TEI+'head')
            yield key, clean(' '.join(heading.itertext()))[:160] if heading is not None else '', ' '.join(node.itertext())
    else:
        n = 0
        for _, node in ET.iterparse(io.BytesIO(xml)):
            if node.tag == 'OBJECT':
                yield n, '', ' '.join(w.text or '' for w in node.iter('WORD'))
                n += 1
                node.clear()


def download(key, diplomatic):
    if diplomatic:
        return fetch('https://raw.githubusercontent.com/HistoryAtState/frus/master/volumes/'+key+'.xml',binary=True)
    meta = json.loads(fetch('https://archive.org/metadata/'+key))
    if meta['metadata'].get('access-restricted-item') in (True, 'true'):
        return None
    file = next((f for f in meta['files'] if f['name'].endswith('_djvu.xml') and not f.get('private')), None)
    if not file or not re.fullmatch(r'[\w. -]+',file['name']) or int(file['size'])>90000000:
        return None
    xml = fetch('https://archive.org/download/'+key+'/'+quote(file['name']),binary=True)
    if len(xml)!=int(file['size']):
        raise ValueError('short OCR')
    return xml


def candidates(data):
    guides=json.loads((data/'guides.json').read_text())
    for title, _, year, key in unpack(data/'bombay.bin'):
        if key and key not in guides:
            yield 'bombay', key, title, year
    for source,key,year,title,*_ in unpack(Path('public/indices/globalDocs.bin')):
        if source=='frUS':
            yield source,key,title,year


def run(out, data, cache=None):
    path=out/'text.json'
    meta=json.loads(path.read_text()) if path.exists() else {'parts':[], 'checked':{}}
    known={v[1] for part in meta['parts'] for v in part['volumes']}
    now=int(time.time())
    queues=defaultdict(list)
    for source,key,title,year in candidates(data):
        if not re.fullmatch(r'[\w.-]+',key) or key in known: continue
        if cache and not (cache/(key+'.xml')).exists(): continue
        if meta['checked'].get(key,0)>now-30*86400: continue
        queues[source].append((key,title,year))
    failed=[]
    for source,queue in queues.items():
        deadline=time.monotonic()+900
        buckets=[defaultdict(list) for _ in range(SHARDS)]
        volumes=[]
        size=0
        for key,title,year in queue[:60]:
            if time.monotonic()>deadline or size>350000000: break
            try:
                if not cache: time.sleep(1)
                xml=(cache/(key+'.xml')).read_bytes() if cache else download(key,source=='frUS')
                if not xml:
                    meta['checked'][key]=now
                    continue
                postings=defaultdict(list)
                pages=[]
                for loc,heading,text in documents(xml,source=='frUS'):
                    for term in words(text):
                        if len(term)<=70: postings[term].append(len(pages))
                    pages.append([loc,heading])
                if not postings:
                    meta['checked'][key]=now
                    continue
                for term,hits in postings.items():
                    buckets[sum(map(ord,term))%SHARDS][term].append([len(volumes),hits])
                if source=='frUS': pack(out/(key+'.bin'),pages)
                volumes.append([source,key,title[:230],str(year)[:4],len(pages)])
                size+=len(xml)
                print(key,len(pages),flush=True)
            except Exception as e:
                print('::warning::',key,str(e)[:160],flush=True)
                meta['checked'][key]=now-29*86400  # Retry temporary failures after one day.
                failed.append(key)
                if len(failed)>=6: break
        if volumes:
            name='part-'+str(len(meta['parts']))
            folder=out/name
            folder.mkdir(exist_ok=True)
            for i,bucket in enumerate(buckets):pack(folder/(str(i)+'.bin'),bucket)
            meta['parts'].append(dict(name=name,volumes=volumes,updated=today(),shards=SHARDS))
    path.write_text(json.dumps(meta,ensure_ascii=False,indent=1)+'\n')
    if failed: print('Deferred for retry:',len(failed))


if __name__=='__main__':
    run(*map(Path,sys.argv[1:]))
