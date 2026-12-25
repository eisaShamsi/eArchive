"""Refresh a word-to-page index for openly accessible Bombay finding aids."""
from collections import defaultdict
import time
import json
from pathlib import Path
import re
import sys
from urllib.parse import quote
from xml.etree import ElementTree as ET
from update_catalogues import fetch, pack, words, today

GUIDES = {
    'india.history.resource.15202': 'سجلات حكومة بومباي · رحلة جيمس فيلكس جونز شمال بغداد سنة 1846',
    'india.history.resource.92493': 'سجلات حكومة بومباي · مصائد اللؤلؤ في سيلان',
    'india.history.resource.107510': 'سجلات حكومة بومباي · مذكرات عن السند وشيكاربور وخيربور',
    'india.history.resource.92497': 'سجلات حكومة بومباي · نظام الإرشاد البحري في بومباي',
    'india.history.resource.109845': 'سجلات حكومة بومباي · تقرير السجون في السند وعدن ورئاسة بومباي سنة 1863',
    'india.history.resource.112476': 'سجلات حكومة بومباي · ملاحظات تاريخية وإحصائية عن الإمارات المحلية غربي الهند',
    'india.history.resource.72533': 'سجلات حكومة بومباي · ساونت واري وتعداد سنة 1851',
    'india.history.resource.109812': 'سجلات حكومة بومباي · تقرير المقاطعات الجنوبية في سورات',
    'india.history.resource.108394': 'سجلات حكومة بومباي · إدارة القنوات والغابات في السند سنة 1853',
    'india.history.resource.89819': 'الفهرس الأبجدي لسجلات أمانة بومباي 1630–1780',
    'india.history.resource.70440': 'سجلات حكومة بومباي · عُمان ومسقط والبحرين والخليج',
    'india.history.resource.107787': 'فهرس رسائل أمانة بومباي والبرقيات وأوراق الدولة',
    'india.history.resource.88781': 'تقويم وثائق مراكز التجارة الإنجليزية في الهند 1630–1633',
    'india.history.resource.106549': 'سجلات حكومة بومباي · حضرموت والمستوطنات العربية في الأرخبيل الهندي',
    'india.history.resource.107503': 'سجلات حكومة بومباي · تاريخ اليمن وعدن',
    'india.history.resource.89045': 'مختارات من الرحلات واليوميات المحفوظة بأمانة بومباي',
    'india.history.resource.107895': 'قوائم وثائق مكتب سجلات بومباي 1720–1740',
    'india.history.resource.107906': 'قوائم وثائق مكتب سجلات بومباي 1740–1760',
    'bombay-archives-handbook': 'دليل أرشيف بومباي 1978',
    'in.ernet.dli.2015.7392': 'فهرس خرائط أرشيف بومباي · المجلد الأول',
    'in.ernet.dli.2015.7381': 'فهرس خرائط أرشيف بومباي · المجلد الثاني',
    'in.ernet.dli.2015.7403': 'فهرس خرائط أرشيف بومباي · المجلد الثالث',
}


def extract(xml, minimum=100):
    index = defaultdict(list)
    root = ET.fromstring(xml)
    pages = root.findall('.//OBJECT')
    for number, page in enumerate(pages):
        for word in sorted(words(' '.join(w.text or '' for w in page.iter('WORD')))):
            if 1 < len(word) <= 70:
                index[word].append(number)
    if len(pages) < minimum or len(index) < 300:
        raise ValueError('Incomplete OCR')
    return len(pages), index


def refresh(out, cache=None):
    path = out/'guides.json'
    old = json.loads(path.read_text()) if path.exists() else {}
    info = {}
    changed = {}
    for key, title in GUIDES.items():
        meta = json.loads((cache/(key+'.meta')).read_text() if cache else
                          fetch('https://archive.org/metadata/'+key))
        if meta['metadata'].get('access-restricted-item') in (True, 'true'):
            raise ValueError('Restricted item')
        file = next(x for x in meta['files'] if x['name'].endswith('_djvu.xml') and not x.get('private'))
        if not re.fullmatch(r'[\w.-]+',file['name']):
            raise ValueError('Unexpected OCR name')
        if old.get(key,{}).get('mtime') == file['mtime'] and (out/(key+'.bin')).exists():
            info[key] = old[key]
            continue
        start = time.monotonic()
        xml = (cache/file['name']).read_bytes() if cache else fetch(
            'https://archive.org/download/'+key+'/'+quote(file['name']), binary=True)
        if len(xml) != int(file['size']):
            raise ValueError('Short download')
        pages, index = extract(xml, {
            'india.history.resource.106549': 75, 'india.history.resource.92497': 50,
            'india.history.resource.109812': 30, 'india.history.resource.108394': 90,
        }.get(key, 100))
        info[key] = dict(seconds=round(time.monotonic()-start,4),title=title, pages=pages, mtime=file['mtime'], updated=today())
        changed[key] = index
    for key, index in changed.items():
        pack(out/(key+'.bin'), index)
    path.write_text(json.dumps(info, ensure_ascii=False, indent=2)+'\n')
    print(sum(v['pages'] for v in info.values()), 'scanned pages')


if __name__ == '__main__':
    refresh(*map(Path,sys.argv[1:]))
