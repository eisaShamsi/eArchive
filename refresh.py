"""Refresh only known edition URLs. Keep last verified quotes on transient errors."""
import json, re, subprocess, time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

def quote(url, code, currency):
    assert urlsplit(url).hostname in {'www.jarir.com','roouckan.com','saqfbooks.com','daralsun.com'}
    html = subprocess.check_output(['curl','-fsSL','--proto','=https','--max-time','18',url]).decode(errors='replace')
    for script in re.findall(r'<script[^>]*ld\+json[^>]*>(.*?)</script>',html,re.S|re.I):
        try:
            data = json.loads(script)
        except ValueError:
            continue
        for item in data.get('@graph',[data]) if isinstance(data,dict) else data:
            ids = [re.sub(r'\D','',str(item.get(k,''))) for k in ['sku','isbn','gtin13']]
            if code and code not in ids: continue
            if not code and not any(i and i in url for i in ids): continue
            offer=item.get('offers',{})
            if not isinstance(offer,dict) or offer.get('priceCurrency')!=currency: continue
            state=offer.get('availability','').split('/')[-1]
            if state not in ('InStock','OutOfStock','SoldOut'): continue
            price=float(offer['price'])
            if 0 < price < 100000:
                return dict(price=price,available=state=='InStock',checked=datetime.now(timezone.utc).isoformat())
    raise ValueError('No matching product')

if __name__=='__main__':
    path=Path('prices.json')
    previous=json.loads(path.read_text()) if path.exists() else {}
    result={}
    total=0
    for book in json.loads(Path('catalog.json').read_text()):
        for name,price,url,currency in book['offers']:
            if not price: continue
            try:
                result[url]=quote(url,book['code'],currency)
                total+=1
            except Exception as exc:
                print(book['id'],name,type(exc).__name__)
                if url in previous: result[url]={**previous[url], 'failed': True}
            time.sleep(1)
    print('Verified',total)
    if not total: raise SystemExit(1)
    path.write_text(json.dumps(result,indent=2,sort_keys=True))
