"""Index public catalogue entries only. Never fetch audio or video streams."""
from collections import Counter
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import gzip
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree as ET

cache = Path(sys.argv[2]) if len(sys.argv)>2 else None
out = Path(sys.argv[1])
out.mkdir(exist_ok=True,parents=True)
records = {}


def read(key,url):
    if cache:
        return (cache/key).read_bytes()
    return subprocess.check_output(['curl','-fsSL','--compressed','--max-time','180',
        '--retry','2','--max-filesize','180000000',url])

def add(key,title,url,extra='',year='',kind=''):
    if not title or not url or not url.startswith('https://'):
        return
    records.setdefault((key,url,title),[key,title,extra,url,str(year),kind])

def country(code):
    return {'UK':'GB','EL':'GR'}.get(code,code)

# Dubai Media's bilingual sitemap. Pair slugs by content ID.
dubai={}
for node in ET.fromstring(read('plus','https://www.dubaiplus.net/sitemap.xml')):
    url=node.findtext('{*}loc','')
    m=re.fullmatch(r'https://www.dubaiplus.net/web/(ar-AE|en-US)/[ms]/(movie|series)/(\d+)_(.+)',url)
    if m:
        lang,kind,key,slug=m.groups()
        dubai.setdefault(key,{})[lang]=(unquote(slug).replace('-',' '),url,kind)
# Original broadcast date and variant spelling: https://elcinema.com/work/1391608/
for key,versions in dubai.items():
    title,url,kind=versions.get('ar-AE') or versions['en-US']
    alt=versions.get('en-US',[''])[0]
    if key=='703121448448':
        title='إشحفان'
        alt+=' اشحفان أشحفان'
    add('plusAE',title,url,alt,'1978' if key=='703121448448' else '',kind)

for item in ET.fromstring(read('s','https://shahid.mbc.net/sitemap.xml')):
    url=item.findtext('{*}loc','')
    if not re.fullmatch(r'https://shahid\.mbc\.net/sitemap-(series|shows)-episodes-\d+.xml',url):
        continue
    for entry in ET.fromstring(read(url.split('/')[-1],url)):
        page=entry.findtext('{*}loc','')
        if page.startswith('https://shahid.mbc.net/ar/player/episodes/'):
            add('shahid',entry.findtext('.//{*}title'),page,kind='episode')

for key,url in json.loads(Path('broadcast-feeds.json').read_text()).items():
    root=ET.fromstring(read(key,url)).find('channel')
    for ep in root.findall('item'):
        link=ep.findtext('link','')
        if link.startswith('http://www.bbc.co.uk/'):
            link='https:'+link[5:]
        try:
            year=parsedate_to_datetime(ep.findtext('pubDate')).year
        except (TypeError,ValueError,AttributeError):
            year=''
        add('feed'+key[:2],ep.findtext('title'),link,root.findtext('title',''),year,'podcast')

# Curated station and reference pages for gaps in the directories.
for key,name,url in [
    ('tvAE','تلفزيون دبي','https://www.dubaitv.ae/'),
    ('tvAE','قناة أبوظبي','https://adtv.ae/'),
    ('tvOM','تلفزيون سلطنة عمان · عين','https://www.ayn.om/'),
    ('tvTM','Türkmen TV','https://turkmentv.gov.tm/'),
    ('tvMH','MHTV Media','https://www.nta.mh/mhtv-media/'),
    ('tvNR','Nauru Television','https://en.wikipedia.org/wiki/Nauru_Television'),
    ('tvKI','Kiri One TV','https://en.wikipedia.org/wiki/Kiri_One_TV'),
    ('fmTL','Rádio Timor-Leste','https://rttlep.tl/'),
    ('fmFM','V6AH Radio','https://www.v6ah.com/'),
    ('fmSB','Solomon Islands Broadcasting Corporation','https://www.sibconline.com.sb/'),
    ('fmST','Rádio Nacional de São Tomé e Príncipe','https://pt.wikipedia.org/wiki/Rádio_Nacional_de_São_Tomé_e_Príncipe')]:
    add(key,name,url,kind='reference' if 'wikipedia.org' in url else 'station')
for ch in json.loads(read('tv','https://iptv-org.github.io/api/channels.json')):
    code=country(ch.get('country') or '')
    url=ch.get('website') or ''
    if not re.fullmatch('[A-Z]{2}',code) or ch.get('is_nsfw') or ch.get('closed'):
        continue
    if url.startswith('https://') and urlsplit(url).hostname:
        add('tv'+code,ch['name'],url,' · '.join(ch.get('alt_names') or []),kind='station')
seen=set()
for row in json.loads(read('rads','https://fi1.api.radio-browser.info/json/stations?hidebroken=true&limit=100000')):
    code=country(row.get('countrycode') or '')
    name=' '.join(row['name'].split())[:160]
    uid=row.get('stationuuid','')
    if not re.fullmatch('[A-Z]{2}',code) or not re.fullmatch('[a-f0-9-]{36}',uid) or not row.get('lastcheckok'):
        continue
    if (code,name.casefold()) in seen:
        continue
    seen.add((code,name.casefold()))
    aliases={'abu dhabi fm':'أبوظبي إف إم أبو ظبي','dubai eye 103.8':'دبي آي 103.8','emarat fm':'إمارات إف إم','sharjah':'الشارقة','virgin radio dubai 104.4 fm':'فيرجن راديو دبي'}
    extra=aliases.get(name.casefold(),'') if code=='AE' else ''
    add('fm'+code,name,'https://www.radio-browser.info/history/'+uid,((row.get('state') or '')[:65]+' '+extra).strip(),kind='directory')

counts=Counter(r[0] for r in records.values())
assert counts['plusAE']>450 and counts['shahid']>80000
assert any('703121448448_' in r[3] for r in records.values())
for prefix in ['tv','fm']:
    codes={k[2:] for k in counts if k.startswith(prefix)}
    required={k[2:] for k in json.loads(Path('globalDocs.json').read_text()) if k.startswith('un') and len(k)==4}
    print(prefix,len(codes),sum(v for k,v in counts.items() if k.startswith(prefix)),sorted(required-codes))
    assert len(codes)>=210
print({k:v for k,v in counts.items() if not k.startswith(('tv','fm'))})
path = out/'broadcasts.json'
if path.exists():
    previous=json.loads(path.read_text())['counts']
    for key,n in previous.items():
        if (n>=100 and counts[key]<n*.7) or (n and not counts[key]):
            raise ValueError('Check coverage before replacing '+key)
for name,keys in [('stations',('tv','fm')),('programmes',('plus','feed')),('shahid',('shahid',))]:
    rows=[r for r in records.values() if r[0].startswith(keys)]
    print(name,len(rows))
    raw=json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode()
    (out/(name+'.bin')).write_bytes(gzip.compress(raw,6,mtime=0))
meta=dict(updated=datetime.now(timezone.utc).date().isoformat(),counts=counts)
(out/'broadcasts.json').write_text(json.dumps(meta,sort_keys=True,indent=2)+'\n')
