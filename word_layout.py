"""Produce word-to-box postings from public IA DjVu XML, without images or text.

EAL1 little-endian, gzip. Header (magic, page count, vocabulary size), then
8-byte token keys from SHA-256, then pages (width, height, posting count).
A posting is (token index with bit 31 marking start of line, x, y, w, h).
Images use the same zero-based OBJECT order as the existing text index.
"""
from collections import defaultdict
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
CJK_CHAR = re.compile(r'[\u3400-\u4dbf\u4e00-\u9fff\u3041-\u3096\u30a1-\u30fa]')
_INTERRUPTED = object()  # A preceding glyph was separated by unboxed text.


class _FoldTable(dict):
    """Combine accent removal and Arabic folding in one translation pass."""
    def __missing__(self, key):
        self[key] = value = None if unicodedata.category(chr(key))[0] == 'M' else key
        return value


_FOLD = _FoldTable(DIGITS)


@lru_cache(maxsize=65536)
def tokens(value):
    # One WORD may contain several tokens. Keep the normalized strings for
    # page search and hash each distinct token only when writing the layout.
    text = value.lower() if value.isascii() else normalize('NFKD', value).lower().translate(_FOLD)
    # Most normalized OCR words already fit. Check after normalization:
    # ligatures can expand beyond the limit.
    if len(text) <= 70:
        return (text,) if text.isalnum() else tuple(WORDS.findall(text))
    return tuple(w for w in WORDS.findall(text) if len(w) <= 70)


def _direction(a, b):
    """Follow touching glyphs left to right or top to bottom, in OCR order."""
    x, y, right, bottom = a
    u, v, far, low = b
    width, height = min(right - x, far - u), min(bottom - y, low - v)
    # At most half a glyph of overlap along the run and one glyph of gap.
    # At least half of the smaller glyph must overlap on the other axis.
    if (-width <= 2 * (u - right) <= 2 * width
            and 2 * (min(bottom, low) - max(y, v)) >= height):
        return 'horizontal'
    if (-height <= 2 * (v - bottom) <= 2 * height
            and 2 * (min(right, far) - max(x, u)) >= width):
        return 'vertical'


def _join_glyph(run, box, char, postings, page):
    """Add only searchable suffixes. Keep each physical EAL1 box unchanged."""
    if run and postings is not None:
        previous, tail, direction = run
        step = _direction(previous, box)
        if step:
            if direction and direction != step:
                tail = tail[-1]
            phrase = tail + char
            for i in range(len(phrase) - 1):
                hits = postings[phrase[i:]]
                if not hits or hits[-1] != page:
                    hits.append(page)
            return box, phrase[-3:], step
    return box, char, None


def _parse(xml, *, searchable, layout, expected=None):
    # Allow cached offline editions up to 90 MiB. HTTP transfers remain
    # bounded separately at 90 million bytes.
    if len(xml) > 90 * 1024 * 1024:
        raise ValueError('Oversize DjVu')
    postings = defaultdict(list)
    ids, pages, ranges = {}, bytearray(), []
    count = total = width = height = 0
    coords = first_child = None
    text = []
    start_line = True
    entries = bytearray()
    # Keep at most three preceding glyphs. line_words is None outside a
    # line, False for an empty marker and True once a WORD has started.
    run = line_words = None

    def start(tag, attrs):
        nonlocal width, height, start_line, coords, first_child, run, line_words
        if tag == 'WORD':
            if line_words is False:
                line_words = True
            if run and ''.join(text).strip():
                run = _INTERRUPTED
            text.clear()
            first_child = None
            coords = attrs.get('coords', '')
        elif coords is not None:
            # Match ElementTree WORD.text in the text index. The existing
            # layout format uses all character data inside the word.
            if first_child is None:
                first_child = len(text)
        elif tag == 'LINE':
            start_line = True
            run = None
            line_words = False
        elif tag == 'OBJECT':
            run = line_words = None
            try:
                width = int(attrs.get('width', 0))
                height = int(attrs.get('height', 0))
            except ValueError:
                width = height = 0
            if not (0 < width < 65536 and 0 < height < 65536):
                width = height = 0
            start_line = True
            entries.clear()

    def end(tag):
        nonlocal start_line, coords, count, total, run, line_words
        if tag == 'WORD':
            # A malformed nested WORD can already have closed the active
            # word. Never treat its trailing text as another searchable word.
            if coords is None:
                start_line = True
                return
            value, coords = coords, None
            raw_word = ''.join(text)
            terms = tokens(raw_word)
            if searchable:
                # Index regardless of missing coordinates. Repeated words
                # need one page posting, but a box at every valid occurrence.
                for term in terms if first_child is None else tokens(''.join(text[:first_child])):
                    hits = postings[term]
                    if not hits or hits[-1] != count:
                        hits.append(count)
            if not layout:
                return
            try:
                # Optional confidence fields follow the first four edges.
                parts = value.split(',', 4)
                x, bottom, right, y = int(parts[0]), int(parts[1]), int(parts[2]), int(parts[3])
            except (ValueError, AttributeError, IndexError):
                start_line = True
                return
            if not (0 <= x < right <= width and 0 <= y < bottom <= height):
                start_line = True
                return
            if line_words and (run or (terms and len(terms[-1]) == 1 and terms[-1] >= '\u3041')):
                # Check the original WORD because tokenization strips punctuation.
                # Only individual Han/kana glyphs need geometric matching.
                if (len(raw_word) == 1 and raw_word >= '\u3041' and first_child is None
                        and terms and CJK_CHAR.fullmatch(raw_word)):
                    if run is _INTERRUPTED:
                        start_line = True
                    run = _join_glyph(None if start_line else run, (x, y, right, bottom),
                                      terms[0], postings if searchable else None, count)
                    text.clear()  # Inspect inter-word punctuation at the next WORD.
                elif not terms:
                    run = _INTERRUPTED
                else:
                    # A token such as "中。" has lost its punctuation by now.
                    # Stop the viewer joining either edge of an ambiguous box.
                    if run and CJK_CHAR.fullmatch(terms[0]):
                        start_line = True
                    run = _INTERRUPTED if CJK_CHAR.fullmatch(terms[-1]) else None
            for term in terms:
                token_id = ids.setdefault(term, len(ids))
                entries.extend(BOX.pack(token_id | (0x80000000 if start_line else 0),
                                        x, y, right - x, bottom - y))
                start_line = False
        elif tag == 'LINE':
            run = None
            # The hOCR converter emits an empty <LINE/> before each row.
            if line_words:
                line_words = None
        elif tag == 'OBJECT':
            run = line_words = None
            size = len(entries) // BOX.size
            if size:
                if ranges and ranges[-1][1] == count:
                    ranges[-1][1] += 1
                else:
                    ranges.append([count, count + 1])
            if layout:
                pages.extend(PAGE.pack(width, height, size))
                pages.extend(entries)
            count += 1
            total += size

    def no_entities(*_args):
        raise ValueError('Unexpected entity')

    parser = expat.ParserCreate()
    parser.StartElementHandler, parser.EndElementHandler = start, end
    parser.EntityDeclHandler = no_entities
    # Coalesce fragmented text (entities, line breaks) in Expat and collect
    # it directly. A WORD starts with a clean list, so indentation is ignored.
    parser.buffer_text = True
    parser.CharacterDataHandler = text.append
    # Bound Expat's input buffer rather than copying a whole volume per worker.
    view = memoryview(xml)
    for offset in range(0, len(view), 65536):
        parser.Parse(view[offset:offset+65536], False)
        # Bound text outside words, preserving words spanning input chunks.
        if coords is None:
            if run and ''.join(text).strip():
                run = _INTERRUPTED
            text.clear()
    parser.Parse(b'', True)
    if expected is not None and (count != expected or not total):
        raise ValueError(f'Expected {expected} pages, got {count} and {total} words')
    if not total:
        return postings, count, None
    raw = bytearray(HEADER.pack(b'EAL1', count, len(ids)))
    for word in ids:
        raw.extend(sha256(word.encode()).digest()[:8])
    raw.extend(pages)
    data = gzip.compress(raw, compresslevel=3, mtime=0)
    # Python 3.11–3.12 can put the host OS in byte 9 with mtime=0. Match
    # gzip's portable OS marker on newer runtimes before naming the blob.
    if data[9] != 255:
        data = b''.join((data[:9], b'\xff', memoryview(data)[10:]))
    return postings, count, (data, [count, total, ranges])


def index(xml, layout=True):
    """Read DjVu once. Return page postings, OBJECT count, and optional EAL1."""
    return _parse(xml, searchable=True, layout=layout)


def extract(xml, expected):
    """Coordinate-only path for backfills with a known edition length."""
    return _parse(xml, searchable=False, layout=True, expected=expected)[2]


def save(out, key, xml, expected):
    if not KEY.fullmatch(key):
        raise ValueError('Invalid item')
    return save_encoded(out, key, extract(xml, expected))


def save_encoded(out, key, encoded):
    if not KEY.fullmatch(key):
        raise ValueError('Invalid item')
    data, details = encoded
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
