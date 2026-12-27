"""Resolve only the public issue displayed by an IA item's default reader.

The text index and page images are keyed by item, so never combine issues or
pick an XML export by ordering, size or date. A different issue can have the
same page count.
"""
from email.utils import collapse_rfc2231_value
import re
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from word_layout import KEY


def _public(row):
    return (all(str(row.get(flag, '')).strip().lower() in ('', 'false', '0', 'no', 'none')
                for flag in ('private', 'access-restricted-item', 'restricted', 'is_dark'))
            and not re.search('restricted|encrypted', str(row.get('format', '')), re.I))


def _pairs(meta):
    info = meta.get('metadata', {})
    groups = info.get('collection') or []
    if isinstance(groups, str):
        groups = [groups]
    if (not _public(meta) or not _public(info) or info.get('mediatype', 'texts') != 'texts'
            or {'inlibrary', 'printdisabled'}.intersection(groups)):
        return {}
    xml, stacks, seen = {}, {}, set()
    exports = 0
    for row in meta.get('files', []):
        name = row.get('name', '')
        ext = re.search(r'_(djvu\.xml|jp2\.zip)\Z', name, re.I)
        if not ext:
            continue
        stem = name[:ext.start()]
        if (not stem or re.search(r'[/\\\x00-\x1f\x7f]', stem)
                or name.casefold() in seen or not _public(row)):
            return {}
        seen.add(name.casefold())
        if ext.group(1).lower() == 'djvu.xml':
            exports += 1
            size = str(row.get('size', ''))
            if re.fullmatch('[0-9]{1,8}', size) and 0 < int(size) <= 90_000_000:
                xml[stem] = row
        else:
            count = str(row.get('filecount', ''))
            if (re.fullmatch('[0-9]{1,5}', count) and 0 < int(count) <= 20000
                    and str(info.get('imagecount', count)) == count):
                stacks[stem] = int(count)
    if exports < 2:
        return {}
    return {stem: (row, stacks[stem]) for stem, row in xml.items() if stem in stacks}


def page_count(meta, file):
    """Expected number of physical OBJECTs for an exact public XML/JP2 pair."""
    for row, count in _pairs(meta).values():
        if row == file:
            return count
    return None


class _ArchiveHead(HTTPRedirectHandler):
    # urllib normally changes HEAD to GET at IA's redirect to a storage node.
    max_redirections = 2

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urlsplit(newurl)
        if url.scheme != 'https' or not re.fullmatch(r'(?:[a-z0-9-]+\.)*archive\.org', url.netloc):
            return None
        return Request(newurl, headers=req.headers, method='HEAD')


def _image_name(key, width, timeout):
    request = Request(f'https://archive.org/download/{key}/page/n0_w{width}.jpg',
                      headers={'User-Agent': 'eArchive/1.0 (https://github.com/eisaShamsi/eArchive)'},
                      method='HEAD')
    try:
        with build_opener(_ArchiveHead).open(request, timeout=timeout) as response:
            headers = response.headers
            if (response.status != 200 or headers.get_content_type() != 'image/jpeg'
                    or len(headers.get_all('Content-Disposition', [])) != 1):
                return None
            # get_filename() strips leading spaces, which can identify a
            # different issue. Preserve the exact stem, decoding only once.
            params = headers.get_params([], header='Content-Disposition')
            names = [value for attr, value in params if attr.lower() == 'filename']
            if len(names) != 1:
                return None
            name = names[0]
            if isinstance(name, str):
                return name
            if (name[0] or '').lower() not in ('utf-8', 'us-ascii'):
                return None
            try:
                return collapse_rfc2231_value(name, errors='strict')
            except UnicodeError:
                return None
    except HTTPError as error:
        error.close()
        if error.code >= 500 or error.code in (408, 425, 429):
            raise  # Let the caller retry transient failures on the shorter schedule.
    return None


def _default_name(key, timeout):
    deadline = time.monotonic() + timeout
    try:
        return _image_name(key, 64, timeout)
    except HTTPError as error:
        # A thumbnail can fail independently of the page used by our
        # reader. Check that same first page once within the original budget.
        if (error.code not in (500, 502, 503, 504) or
                (error.headers and error.headers.get('Retry-After') is not None) or
                deadline - time.monotonic() <= 1):
            raise
        time.sleep(1)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise
        return _image_name(key, 1600, remaining)


def select(meta, key, files, timeout=12):
    """Return the matching DjVu XML row for the default issue, or decline."""
    if (len(files) < 2 or not KEY.fullmatch(key)
            or meta.get('metadata', {}).get('identifier') != key):
        return None
    pairs = _pairs(meta)
    if not pairs:
        return None
    name = _default_name(key, timeout)
    for stem, (row, _) in pairs.items():
        if name == stem + '_0000.jpg' and row in files:
            return row
    return None
