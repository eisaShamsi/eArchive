"""Build public discovery metadata only. No page images, OCR or protected full texts."""
import argparse
from collections import Counter
from html import unescape
import gzip
import json
from pathlib import Path
import re
import subprocess
import time
from urllib.parse import urlencode, urlsplit

parser = argparse.ArgumentParser()
parser.add_argument("cache", type=Path)
parser.add_argument("--refresh", action="store_true", help="Collect missing pages in a fresh cache")
parser.add_argument("--only",choices=["agda","british","holdings"])
args = parser.parse_args()
started=time.monotonic()
cache = args.cache
cache.mkdir(exist_ok=True)
world = {row[-1]:row for row in json.loads(Path("world.json").read_text())}
out = Path("public/indices")
out.mkdir(exist_ok=True)
stats = {}

def get(url):
    time.sleep(1)
    raw = subprocess.check_output(["curl","--retry","2","--max-time","75","--compressed","-fsSL",
        "-A","eArchive/1.0 (https://github.com/eisaShamsi/eArchive)",url])
    return json.loads(raw)

def save(name, rows):
    if not rows:
        raise ValueError(name)
    data = json.dumps(rows, ensure_ascii=False, separators=(",",":")).encode()
    (out/(name+".bin")).write_bytes(gzip.compress(data,mtime=0))
    stats[name]=len(rows)

def agda(lang):
    page=1
    result={}
    while True:
        path=cache/f"listing-{lang}{page}"
        if not path.exists() and args.refresh:
            response=get("https://agda.ae/api/catalogue-archive?"+urlencode(dict(
                lang=lang,sort="rank:asc",page=page,pageSize=250,status="published")))
            rows=[[r['pieceId'],r['catalogueReference'],r['displayTitle'],r['displayDate'],
                   r['places'][:8],r['subjects'][:5],r['documentType']]
                  for r in response['data'] if r['isPublished']]
            path.write_text(json.dumps(rows,ensure_ascii=False))
        rows=json.loads(path.read_text())
        for row in rows:
            if not re.fullmatch(r'[A-Za-z0-9]+(?:-[A-Za-z0-9]+){3}',row[0]):
                raise ValueError(row[0])
            result[row[0]]=row
        if len(rows)<250:
            break
        page+=1
    return result

def text(value):
    return ' '.join(unescape(re.sub('<[^>]+>', ' ',str(value or ''))).split())

def british():
    result={}
    terms=['"Persian Gulf"','Oman','Dubai','"Abu Dhabi"','Bahrain','"Trucial States"',
           'Qatar','Kuwait','Muscat','Bombay','Sharjah','"Ras al Khaimah"']
    for i,term in enumerate(terms):
        for page in range(1,11):
            path=cache/f'bl.{i}.{page}'
            if not path.exists():
                if not args.refresh:
                    continue
                records=get("https://searcharchives.bl.uk/?"+urlencode(dict(
                    q=term,format='json',per_page=100,page=page)))
                path.write_text(json.dumps(records))
            data=json.loads(path.read_text())['data']
            for row in data:
                a=row['attributes']
                def field(k):
                    return text(a.get(k,{}).get('attributes',{}).get('value'))
                title=field('title_tsi')
                if not title or not re.fullmatch('[a-zA-Z0-9_-]+',row['id']):
                    continue
                r=result.setdefault(row['id'],[row['id'],text(a.get('title')),title,
                    field('date_range_tsi'),field('collection_area_tsi'),[]])
                r[-1].append(term.strip('"'))
            if len(data)<100:
                break
    return list(result.values())

def collect(ids,filename):
    path=cache/filename
    if path.exists() or not args.refresh:
        return
    query="""SELECT ?work ?repo ?url ?workLabel WHERE {
    VALUES ?repo { %s } ?work wdt:P195 ?repo .
    VALUES ?property { wdt:P953 wdt:P973 wdt:P996 wdt:P856 } ?work ?property ?url .
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en,ar,fr,de,es,it,nl,pt,ja,ru" . }
    } LIMIT 10000"""%' '.join("wd:"+k for k in ids)
    path.write_text(json.dumps(get("https://query.wikidata.org/sparql?"+urlencode(dict(format='json',query=query)))))

# P973 may also describe related essays. Restrict it to record hosts and institutional catalogues.
hosts=set("""gallica.bnf.fr archivesetmanuscrits.bnf.fr invenio.bundesarchiv.de www.landesarchiv-berlin.findbuch.net
digital.bodleian.ox.ac.uk commons.wikimedia.org resolver.kb.nl data.europeana.eu n2t.net
archivalcollections.library.mcgill.ca www.siv.archives-nationales.culture.gouv.fr journals.library.wales
maps.lib.utexas.edu archive.alsharekh.org www.nli.org.il hdl.handle.net opac.kbr.be searcharchives.bl.uk
digital.nls.uk archives.nypl.org archive.org tiaki.natlib.govt.nz collections.library.utoronto.ca
catalog.archives.gov dl.ndl.go.jp digi.vatlib.it polona.pl www.loc.gov hdl.loc.gov catalogo.bne.es
catalogue.nla.gov.au data.onb.ac.at uurl.kbr.be bnedigital.bne.es archive.org digitalarkivet.no
www.digitalarkivet.no search.library.yale.edu eap.bl.uk idp.bl.uk www.e-codices.unifr.ch
findingaids.ulib.iupui.edu www.iwm.org.uk digitalcollections.hoover.org digital.zlb.de
www.europeana.eu digitalcollections.nypl.org bdh.bne.es""".split())

def linked():
    ids=list(world)
    paths=[]
    for i in range(0,len(ids),150):
        path=f"linked{i}.json"
        collect(ids[i:i+150],path)
        paths.append(cache/path)
        if len(json.loads((cache/path).read_text())["results"]["bindings"])>=10000:
            top=Counter(x['repo']['value'].split('/')[-1] for x in json.loads((cache/path).read_text())["results"]["bindings"])
            for j in range(i,i+150,50):
                batch=[x for x in ids[j:j+50] if top[x]<1500]
                part=f"linked-s{j}.json"
                collect(batch,part)
                if (cache/part).exists():
                    paths.append(cache/part)
    items={}
    for path in paths:
        for r in json.loads(path.read_text())['results']['bindings']:
            repo=r['repo']['value'].split('/')[-1]
            label=text(r['workLabel']['value'])
            url=r['url']['value']
            u=urlsplit(url)
            domain=urlsplit(world[repo][3]).hostname
            if (not label or re.fullmatch('Q[0-9]+',label) or not u.hostname
                or u.scheme not in ('http','https') or u.username or u.password
                or u.port or (len(u.path.strip('/'))<2 and not u.fragment)):
                continue
            if u.hostname not in hosts and (not domain or u.hostname!=domain):
                continue
            if u.scheme=='http' and u.hostname not in hosts:
                continue
            url=u._replace(scheme="https").geturl()
            if '/wiki/Special:FilePath/' in url:
                url=url.replace('/wiki/Special:FilePath/','/wiki/File:')
            items.setdefault(url,[repo,label,url])
    stats["repositories"]=dict(Counter(x[0] for x in items.values()))
    return list(items.values())

if not args.only or args.only == "agda":
    ar,en=agda('ar'),agda('en')
    if ar.keys()!=en.keys() or len(ar)<7000:
        raise ValueError("Incomplete bilingual AGDA snapshot")
    save("agda",[[k,a[1],a[2],en[k][2],a[3],a[4]+a[5]+en[k][4]+en[k][5],a[6]]
                 for k,a in ar.items()])
if not args.only or args.only == "british":
    save("british",british())
if not args.only or args.only == "holdings":
    save("holdings",linked())
if args.only:
    baseline=json.loads(Path("index-stats.json").read_text())
    if stats[args.only] < baseline[args.only]*.95:
        raise ValueError("Unexpected decline in record count")
    from datetime import datetime, timezone
    metadata={'seconds':round(time.monotonic()-started,4),'count':stats[args.only], 'updated':datetime.now(timezone.utc).date().isoformat()}
    if args.only=='agda':
        metadata['total']=get("https://agda.ae/api/catalogue-archive?lang=ar&sort=rank%3Aasc&page=1&pageSize=1&status=published")['pagination']['total']
    if args.only=='holdings':
        metadata['repositories']=stats['repositories']
    (out/(args.only+'.json')).write_text(json.dumps(metadata,indent=2)+'\n')
else:
    stats["institutions"]={k:[world[k][0],world[k][2]] for k in stats['repositories']}
    with gzip.open(out/"globalDocs.bin") as f:
        stats["globalDocs"]=len(json.load(f))
    with gzip.open(out/'international.bin') as f:
        stats['international']=len(json.load(f))
    Path('index-stats.json').write_text(json.dumps(stats,sort_keys=True,indent=2)+'\n')
print({k:len(v) if type(v)==dict else v for k,v in stats.items()})
