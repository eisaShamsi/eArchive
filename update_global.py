"""Country indexes of published UN statements, constitutional texts and World Bank metadata."""
import gzip
import json
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path
from update_catalogues import clean, fetch, pack, today

delegates = json.loads(Path('delegations.json').read_text())
legal = json.loads(Path('constitutions.json').read_text())
un = 'https://gadebate.un.org/'
bank = 'https://search.worldbank.org/api/v2/wds?format=json&rows=100&countrycode_exact='
fields = '&fl=display_title,url,docdt,docty,lang,count&sort=docdt&order=desc'


def statements():
    pages = sorted(set(re.findall(r'sitemap.xml\?page=(\d+)', fetch(un+'sitemap.xml'))))
    records = set()
    for page in pages:
        text = fetch(un+'sitemap.xml?page='+page)
        records.update(re.findall(r'https://gadebate\.un\.org/en/(\d+)/([a-z0-9-]+)["<]', text))
    for session, slug in sorted(records, reverse=True):
        if slug in delegates:
            yield ['un'+delegates[slug], session+'/'+slug, str(1945+int(session)), '']


def constitutions():
    for d in json.loads(fetch('https://www.constituteproject.org/service/constitutions')):
        if d['public'] and d['show'] and re.fullmatch(r'[\w.-]+', d['id']):
            yield ['cc'+legal[d['country_id']], d['id'], str(d['year_revised'] or d['year_enacted'] or ''),
                   d['title_long'] or d['title'], 'draft' if d['is_draft'] else '']


def heritage():
    from xml.etree import ElementTree
    def records(lang):
        root = ElementTree.fromstring(fetch(f'https://whc.unesco.org/{lang}/list/xml/', binary=True))
        if len(root) < 1200 or len(root) != int(root.attrib['rows']):
            raise ValueError('incomplete UNESCO list')
        return {row.findtext('id_number'): row for row in root}
    en, ar = records('en'), records('ar')
    if en.keys() != ar.keys():
        raise ValueError('UNESCO language editions out of sync')
    for key, row in en.items():
        if not key.isdigit() or not row.findtext('site'):
            raise ValueError('invalid site')
        for code in sorted(set((row.findtext('iso_code') or 'ZZ').upper().split(','))):
            if not re.fullmatch('[A-Z]{2}', code):
                raise ValueError('invalid country')
            yield ['wh'+code, key, row.findtext('date_inscribed'), clean(ar[key].findtext('site')) or clean(row.findtext('site')),
                   clean(row.findtext('site')), clean(ar[key].findtext('short_description'))[:240]]


def diplomatic_volumes():
    html = fetch('https://history.state.gov/historicaldocuments/ebooks')
    links = re.findall(r'class="usa-card__heading"><a href="/historicaldocuments/(frus[a-zA-Z0-9-]+)">(.*?)</a>', html, re.S)
    if len(links) < 500 or len(dict(links)) != len(links):
        raise ValueError('incomplete FRUS catalogue')
    for key, title in links:
        # The year refers to coverage of the volume, not the date of publication.
        year = re.match(r'frus(\d{4})', key)
        yield ['frUS', key, year[1] if year else '', clean(title)]


def reports(code, cache):
    path = cache/(code+'.json') if cache else None
    if path and path.exists():
        doc = json.loads(path.read_text())
    else:
        time.sleep(.7)
        doc = json.loads(fetch(bank+code+fields))
        if path:
            path.write_text(json.dumps(doc))
    rows = {}
    for d in doc['documents'].values():
        url = d.get('url','').replace('http://','https://',1)
        if not url.startswith('https://documents.worldbank.org/curated/') or not d.get('display_title'):
            continue
        rows[url] = ['wb'+code, url, d.get('docdt','')[:4], ' '.join(d['display_title'].split()),
                     d.get('lang',''), d.get('docty','')]
    return list(rows.values()), min(doc['total'],100)


def run(out, cache=None, additions_only=False):
    path = out/'globalDocs.json'
    old = json.loads(path.read_text()) if path.exists() else {}
    groups = defaultdict(list)
    if old:
        with gzip.open(out/'globalDocs.bin') as f:
            for row in json.load(f):
                groups[row[0]].append(row)
    stats = dict(old)
    failed = []

    def update(key, rows, total, start):
        if not rows or len(rows) < len(groups[key])*.95:
            raise ValueError('incomplete dataset')
        groups[key] = rows
        stats[key] = dict(count=len(rows), total=total, updated=today())
        if start is not None:
            stats[key]['seconds'] = round(time.monotonic()-start, 4)

    readers = [('wh', heritage, 160), ('fr', diplomatic_volumes, 1)]
    if not additions_only:
        readers += [('un', statements, 195), ('cc', constitutions, 190)]
    for prefix, read, minimum in readers:
        try:
            start = time.monotonic()
            items = defaultdict(list)
            for row in read():
                items[row[0]].append(row)
            if len(items)<minimum or (prefix=='un' and len(items)!=195):
                raise ValueError('missing countries')
            previous = {k for k in old if len(k)==4 and k.startswith(prefix)}
            if not previous.issubset(items) or any(len(v)<.95*len(groups[k]) for k,v in items.items()):
                raise ValueError('unexpected decline in country records')
            for key, rows in items.items():
                update(key, rows, len(rows), None)
            # A transboundary heritage file is counted once at the source level.
            count = len({row[1] for rows in items.values() for row in rows}) if prefix == 'wh' else sum(map(len, items.values()))
            stats[prefix] = dict(count=count, seconds=round(time.monotonic()-start,4), updated=today())
        except Exception as e:
            print(prefix,e,flush=True)
            failed.append(prefix)
    batch_start = time.monotonic()
    for code in ([] if additions_only else sorted(set(delegates.values()))):
        try:
            start = time.monotonic()
            rows, total = reports(code, cache)
            if total or 'wb'+code in old:
                update('wb'+code, rows, total, None if cache else start)
        except Exception as e:
            print(code,e,flush=True)
            failed.append(code)
    if not additions_only and not cache and not any(len(key)==2 and key.isupper() for key in failed):
        bank_sets = [v for k,v in stats.items() if len(k)==4 and k.startswith('wb')]
        stats['wb'] = dict(count=sum(v['count'] for v in bank_sets), total=sum(v['total'] for v in bank_sets),
                           seconds=round(time.monotonic()-batch_start,4),updated=today())
    if any(p not in stats for p in ('un','cc')):
        raise ValueError('missing initial index')
    rows = [r for k in sorted(groups) for r in groups[k]]
    print(Counter(r[0][:2] for r in rows),len(rows),flush=True)
    pack(out/'globalDocs.bin',rows)
    path.write_text(json.dumps(stats,sort_keys=True,indent=2)+'\n')
    if failed:
        sys.exit('Check sources: '+', '.join(failed))


if __name__ == '__main__':
    if sys.argv[2:] == ['--additions-only']:
        run(Path(sys.argv[1]), additions_only=True)
    else:
        run(*map(Path,sys.argv[1:]))
