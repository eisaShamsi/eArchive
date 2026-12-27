"""Produce word-to-box postings from public IA DjVu XML, without images or text.

EAL1 little-endian, gzip. Header (magic, page count, vocabulary size), then
8-byte token keys from SHA-256, then pages (width, height, posting count).
A posting is (token index with bit 31 marking start of line, x, y, w, h).
Images use the same zero-based OBJECT order as the existing text index.
"""
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from struct import Struct
from unicodedata import normalize
from xml.parsers import expat
import gzip
import json
import re
import unicodedata

HEADER = Struct('<4sII')
PAGE = Struct('<HHI')
BOX = Struct('<IHHHH')
DIGITS = str.maketrans('٠١٢٣٤٥٦٧٨٩ى', '0123456789ي', 'ـ')
WORDS = re.compile(r'[^\W_]+')
KEY = re.compile(r'[A-Za-z0-9][A-Za-z0-9_.-]*')


@lru_cache(maxsize=160000)
def tokens(value):
    text = value.lower() if value.isascii() else ''.join(
        c for c in normalize('NFKD', value).lower().translate(DIGITS)
        if not unicodedata.category(c).startswith('M'))
    return [sha256(w.encode()).digest()[:8] for w in WORDS.findall(text) if len(w) <= 70]


def extract(xml, expected):
    if len(xml) > 90_000_000:
        raise ValueError('Oversize DjVu')
    ids, pages, ranges = {}, bytearray(), []
    count = total = width = height = 0
    coords = None
    text = []
    start_line = True
    entries = bytearray()

    def start(tag, attrs):
        nonlocal width, height, start_line, coords
        if tag == 'WORD':
            text.clear()
            coords = attrs.get('coords', '')
        elif tag == 'LINE':
            start_line = True
        elif tag == 'OBJECT':
            try:
                width = int(attrs.get('width', 0))
                height = int(attrs.get('height', 0))
            except ValueError:
                width = height = 0
            if not (0 < width < 65536 and 0 < height < 65536):
                width = height = 0
            start_line = True
            entries.clear()

    def data(value):
        if coords:
            text.append(value)

    def end(tag):
        nonlocal start_line, coords, count, total
        if tag == 'WORD':
            value, coords = coords, None
            try:
                x, bottom, right, y = map(int, value.split(',')[:4])
            except (ValueError, AttributeError):
                start_line = True
                return
            if not (0 <= x < right <= width and 0 <= y < bottom <= height):
                start_line = True
                return
            for term in tokens(''.join(text)):
                token_id = ids.setdefault(term, len(ids))
                entries.extend(BOX.pack(token_id | (0x80000000 if start_line else 0),
                                        x, y, right - x, bottom - y))
                start_line = False
        elif tag == 'OBJECT':
            size = len(entries) // BOX.size
            if size:
                if ranges and ranges[-1][1] == count:
                    ranges[-1][1] += 1
                else:
                    ranges.append([count, count + 1])
            pages.extend(PAGE.pack(width, height, size))
            pages.extend(entries)
            count += 1
            total += size

    def no_entities(*_args):
        raise ValueError('Unexpected entity')

    parser = expat.ParserCreate()
    parser.StartElementHandler, parser.EndElementHandler = start, end
    parser.EntityDeclHandler = no_entities
    parser.CharacterDataHandler = data
    parser.Parse(xml, True)
    if count != expected or not total:
        raise ValueError(f'Expected {expected} pages, got {count} and {total} words')
    raw = HEADER.pack(b'EAL1', count, len(ids)) + b''.join(ids) + pages
    return gzip.compress(raw, compresslevel=3, mtime=0), [count, total, ranges]


def save(out, key, xml, expected):
    if not KEY.fullmatch(key):
        raise ValueError('Invalid item')
    data, details = extract(xml, expected)
    if len(data) > 24_000_000:
        raise ValueError('Volume exceeds download budget')
    name = sha256(data).hexdigest()[:24]
    folder = out/'positions'/name[:2]
    folder.mkdir(parents=True, exist_ok=True)
    dest = folder/(name+'.bin')
    # Identical scans can arrive concurrently under different item identifiers.
    with NamedTemporaryFile(dir=folder, delete=False) as tmp:
        tmp.write(data)
    Path(tmp.name).replace(dest)
    return [name, len(data), *details]


def store(out, volumes):
    info = dict(version=1, pages=sum(b-a for v in volumes.values() for a,b in v[4]),
                words=sum(v[3] for v in volumes.values()), volumes=volumes)
    path = out/'positions.json'
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(info, sort_keys=True, separators=(',',':'))+'\n')
    tmp.replace(path)
    return info


def cached(args):
    out, folder, key, size = args
    try:
        if not KEY.fullmatch(key):
            raise ValueError("Invalid item")
        return key, save(out, key, (folder/(key+'.xml')).read_bytes(), size)
    except Exception as error:
        print('Skipped',key,str(error)[:120],flush=True)
        return key, None


def batch(folder, out, workers=2):
    from concurrent.futures import ProcessPoolExecutor
    plan = json.loads(Path('public/indices/pilot/manifest.json').read_text())
    out.mkdir(parents=True,exist_ok=True)
    manifest = out/'positions.json'
    volumes = json.loads(manifest.read_text())['volumes'] if manifest.exists() else {}
    todo = [(out, folder, v['id'], v['images']) for v in plan['volumes']
            if KEY.fullmatch(v['id']) and v['id'] not in volumes and (folder/(v['id']+'.xml')).exists()]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for key, result in pool.map(cached, todo):
            if not result:
                continue
            volumes[key] = result
            if len(volumes)%20==0:
                print(len(volumes),store(out,volumes)['pages'],flush=True)
    result = store(out,volumes)
    print(len(volumes),result['pages'],result['words'],flush=True)


if __name__ == '__main__':
    import sys
    batch(Path(sys.argv[1]),Path(sys.argv[2]),int(sys.argv[3]) if len(sys.argv)>3 else 2)
