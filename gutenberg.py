"""Read only Project Gutenberg's public metadata feed. Do not mirror books."""
import csv
import gzip
import io
from update_catalogues import fetch, clean

URL = "https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz"


def catalogue(raw=None):
    data = gzip.decompress(raw if raw is not None else fetch(URL, binary=True))
    items = {}
    for row in csv.DictReader(io.StringIO(data.decode('utf-8-sig'), newline='')):
        ident = row['Text#']
        if row['Type'] != 'Text' or not ident.isascii() or not ident.isdigit():
            continue
        title = clean(row['Title'])
        if not title or title.startswith('No title'):
            continue
        # Issued refers to digital release, never the original publication year.
        items[ident] = [ident, title[:350], clean(row['Authors'])[:200], '',
                        clean(row['Language']), clean(row['Subjects'])[:240], row['Issued']]
    if len(items) < 50000:
        raise ValueError('Incomplete Project Gutenberg catalogue')
    return list(items.values()), len(items)
