"""Bounded IA hOCR fallback for the existing DjVu text and EAL1 readers.

Require a single edition, a known scan count and explicit zero-based physical
page numbers. Never infer scan order from printed page numbers or fetch images.
"""
from io import BytesIO
import gzip
import re
from xml.parsers import expat
from xml.sax.saxutils import escape

from word_layout import KEY

LIMIT = 90_000_000
CHUNK = 65536
OCR = re.compile(r'(_chocr\.html|_hocr\.html|[_.]hocr)(?:\.gz)?$', re.I)
SCAN = re.compile(r'(_jp2\.zip|_scandata\.xml|_djvu\.xml|\.pdf)$', re.I)
BOX = re.compile(r'([0-9]{1,5})\s+([0-9]{1,5})\s+([0-9]{1,5})\s+([0-9]{1,5})')


def _restricted(row):
    return any(str(row.get(flag, '')).strip().lower() not in ('', 'false', '0', 'no', 'none')
               for flag in ('private', 'access-restricted-item', 'restricted', 'is_dark'))


def _edition(meta):
    info = meta['metadata']
    groups = info.get('collection', [])
    if isinstance(groups, str):
        groups = [groups]
    if (not KEY.fullmatch(info.get('identifier', '')) or _restricted(meta) or _restricted(info)
            or {'printdisabled', 'inlibrary'}.intersection(groups or [])):
        return
    counts, exports, stems = [], {}, set()
    if 'imagecount' in info:
        counts.append(info['imagecount'])
    for row in meta['files']:
        name = row['name']
        ocr = OCR.search(name)
        suffix = ocr or SCAN.search(name)
        if not suffix:
            continue
        if (_restricted(row) or re.search('restricted|encrypted', row.get('format', ''), re.I)
                or re.search(r'[/\\\x00-\x1f\x7f]', name) or not suffix.start()):
            return
        stem = name[:suffix.start()]
        ext = suffix.group(1).lower()
        if ext == '_djvu.xml':
            return
        if ext == '.pdf' and row.get('source') == 'derivative':
            stem = re.sub(r'_(text|bw|color)$', '', stem)
        stems.add(stem)
        if ext == '_jp2.zip' and 'filecount' in row:
            counts.append(row['filecount'])
        if ocr:
            # IA commonly provides both word hOCR and a character-level parent.
            kind = 'chocr' if ext == '_chocr.html' else 'hocr'
            if kind in exports or row.get('format', kind).lower() != kind:
                return
            exports[kind] = row
    file = exports.get('hocr') or exports.get('chocr')
    if not file or len(stems) != 1 or not counts:
        return
    if not all(re.fullmatch('[0-9]{1,5}', str(x)) for x in counts):
        return
    pages = int(counts[0])
    if (not 0 < pages <= 20000 or any(int(x) != pages for x in counts)
            or not re.fullmatch('[0-9]{1,8}', str(file.get('size', '')))
            or not 0 < int(file['size']) <= LIMIT):
        return
    return file, pages, stems.pop()


def select(meta):
    """Choose a public fallback before reserving bytes or requesting a file."""
    edition = _edition(meta)
    return edition[0] if edition else None


def _properties(attrs):
    values = {}
    for prop in attrs.get('title', '').split(';'):
        name, _, value = prop.strip().partition(' ')
        if name in ('bbox', 'ppageno', 'image'):
            if name in values:
                raise ValueError('Duplicate hOCR property')
            values[name] = value.strip()
    return values


def _box(properties):
    # _properties strips the value. Check all four ASCII fields in one pass.
    match = BOX.fullmatch(properties.get('bbox', ''))
    if match:
        return tuple(map(int, match.groups()))


def convert(raw, meta):
    """Convert validated hOCR XHTML to a minimal stream of OBJECT/LINE/WORD."""
    edition = _edition(meta)
    if not edition or len(raw) != int(edition[0]['size']):
        raise ValueError('Unexpected hOCR export or transfer size')
    file, expected, stem = edition
    out = BytesIO()
    out.write(b'<BODY>')
    depth = count = page = word = char = 0
    value = []
    length = 0
    coords = ''
    page_base = None

    def start(tag, attrs):
        nonlocal depth, count, page, word, char, coords, page_base, length
        depth += 1
        if depth > 64:
            raise ValueError('Excessive hOCR nesting')
        # A chOCR file can have millions of single-class character spans.
        classes = attrs.get('class', '')
        if classes == 'ocrx_cinfo':
            char = depth
            return
        classes = classes.split()
        if 'ocr_page' in classes:
            props = _properties(attrs)
            box = _box(props)
            if (page or count >= expected or props.get('ppageno') != str(count)
                    or not box or box[:2] != (0, 0) or not all(0 < n < 65536 for n in box[2:])):
                raise ValueError('Invalid hOCR page or scan order')
            # Page element IDs may start at one in native Tesseract exports.
            label = re.fullmatch(r'page_([0-9]{1,8})', attrs.get('id', ''))
            if label:
                if page_base is None:
                    page_base = int(label[1]) - count
                if page_base not in (0, 1) or int(label[1]) != count + page_base:
                    raise ValueError('Inconsistent hOCR page ID')
            image = props.get('image', '').strip('"').rsplit('/', 1)[-1]
            if image.lower().endswith('.jp2'):
                name, _, n = image[:-4].rpartition('_')
                if name != stem or not re.fullmatch('[0-9]{1,8}', n) or int(n) != count:
                    raise ValueError('Mismatched hOCR image')
            page = depth
            count += 1
            out.write(f'<OBJECT width="{box[2]}" height="{box[3]}">'.encode())
        elif 'ocrx_word' in classes or 'ocr_word' in classes:
            if not page or word:
                raise ValueError('Misplaced hOCR word')
            word = depth
            value.clear()
            length = 0
            box = _box(_properties(attrs))
            # Preserve searchable words without positions. The EAL1 writer
            # validates the final coordinates against individual scan bounds.
            coords = f' coords="{box[0]},{box[3]},{box[2]},{box[1]}"' if box else ''
        elif 'ocrx_cinfo' in classes:
            char = depth
        elif 'ocr_line' in classes or 'ocrx_line' in classes:
            if not page or word:
                raise ValueError('Misplaced hOCR line')
            out.write(b'<LINE/>')

    def data(text):
        nonlocal length
        # Preserve spaces in chOCR character spans, but skip indentation.
        if word and (char or text.strip()):
            length += len(text)
            if length > 4096:
                raise ValueError('Oversized hOCR word')
            value.append(text)

    def end(tag):
        nonlocal depth, page, word, char
        if depth == char:
            char = 0
        if depth == word:
            text = ''.join(value)
            if '&' in text or '<' in text or '>' in text:
                text = escape(text)
            out.write(f'<WORD{coords}>{text}</WORD>'.encode())
            word = 0
        if depth == page:
            out.write(b'</OBJECT>')
            page = 0
        depth -= 1

    def reject(*_):
        raise ValueError('Unexpected hOCR entity')

    def doctype(name, system, public, internal):
        if name != 'html' or internal:
            reject()

    parser = expat.ParserCreate()
    parser.StartElementHandler, parser.EndElementHandler = start, end
    parser.CharacterDataHandler = data
    parser.StartDoctypeDeclHandler = doctype
    parser.EntityDeclHandler = parser.ExternalEntityRefHandler = parser.SkippedEntityHandler = reject
    # IA XHTML declares a public DOCTYPE. Do not load its external DTD.
    stream = BytesIO(raw)
    if file['name'].lower().endswith('.gz'):
        stream = gzip.GzipFile(fileobj=stream)
    size = 0
    with stream:
        while chunk := stream.read(CHUNK):
            size += len(chunk)
            if size > LIMIT:
                raise ValueError('Oversized hOCR')
            parser.Parse(chunk, False)
            if size - parser.CurrentByteIndex > CHUNK or out.tell() > LIMIT:
                raise ValueError('Oversized hOCR token or output')
        parser.Parse(b'', True)
    out.write(b'</BODY>')
    if count != expected or out.tell() > LIMIT:
        raise ValueError('Incomplete or oversized hOCR')
    return out.getvalue()
