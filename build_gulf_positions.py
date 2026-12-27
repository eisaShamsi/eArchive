"""Build coordinate overlays for gulf-pages.json from Qatar Digital Library IIIF.

Run python3 build_gulf_positions.py /path/to/private-cache from the repo root.
Requires curl, Pillow and Tesseract 5 (English). Keep cache outside public.
Start with an empty cache to refresh the rights checks and original scans.
Image files are unmodified. For quote-only pages this builder emits only the
pre-existing excerpt and its coordinates, linking to the image at QDL.
"""
import argparse
import csv
import hashlib
import html
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

DEST = Path("public/indices/gulf-layout")
PREFIX = "./indices/gulf-layout/"
LICENSE = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/2/"
CREDIT = ("British Library, India Office Records via Qatar Digital Library. "
          "Contains public sector information licensed under the Open Government Licence v2.0.")


def cached(url, path):
    if path.is_file():
        return path.read_bytes()
    data = subprocess.check_output([
        "curl", "--http1.1", "--proto", "=https", "--max-time", "45",
        "--retry", "2", "--retry-all-errors", "-fsSL", url,
    ])
    path.write_bytes(data)
    return data


def covers(folio, ranges):
    """Verify the named folio falls inside the licensed recto/verso ranges."""
    def order(label):
        if not re.fullmatch(r"\d+[rv]", label):
            return None
        return 2 * int(label[:-1]) + int(label[-1] == "v")
    key = order(folio)
    for val in ranges.split(","):
        item = val.strip()
        if item == folio:
            return True
        if key is not None and ":" in item:
            lo, hi = map(order, item.split(":", 1))
            if lo is not None and hi is not None and lo <= key <= hi:
                return True
    return False


def image_for(record, page, source):
    """Bind the URL, folio, image sequence and rights statement to one record."""
    tags = dict(re.findall(r'<meta property="og:([\w]+)" content="([^"]+)"', source))
    title = html.unescape(tags["title"]).replace("\u200e", "")
    folio = page["folio"]
    if tags["url"] != page["url"] or f'[{folio}] ({page["page"]}/' not in title:
        raise ValueError("Wrong folio or page number")
    m = re.fullmatch(
        r"(https://iiif\.qdl\.qa/iiif/images/81055/vdc_[0-9]+\.0x[\da-f]+/"
        r"[a-zA-Z0-9_()-]+\.jp2)/full/[^/]+/0/default\.jpg", tags["image"])
    if not m or not m[1].endswith(f'_{page["page"]:04}.jp2'):
        raise ValueError("Unexpected IIIF image")
    image = m[1] + "/full/1600,/0/default.jpg"
    blocks = re.findall(r'<div class="copyright-block-item">(.*?)</div>', source, re.S)
    terms = [s for s in blocks if f'<dt>Reference</dt><dd>{record["reference"]}</dd>' in s]
    if len(terms) != 1:
        raise ValueError("Missing or ambiguous rights statement")
    span = re.search(r"<dt>Pages</dt><dd>([^<]+)</dd>", terms[0])
    allowed = bool(span and covers(folio, span[1]) and
                   f'href="{LICENSE}"' in terms[0] and 'Open Government Licence' in terms[0])
    if not allowed and not page.get("quote"):
        raise ValueError("No licence or approved excerpt")
    return image, allowed and bool(page.get("text"))


def parse_tsv(tsv, size):
    """Word rectangles are [text, left, top, width, height] in image pixels."""
    width, height = size
    lines = {}
    rows = csv.DictReader(tsv.splitlines(), delimiter="\t", quoting=csv.QUOTE_NONE)
    for row in rows:
        x, y, w, h = (int(row[k]) for k in ("left", "top", "width", "height"))
        if row["level"] == "1" and (w, h) != size:
            raise ValueError("OCR/image dimension mismatch")
        if row["level"] != "5" or not any(c.isalnum() for c in row["text"]):
            continue
        if not (0 <= x < x + w <= width and 0 <= y < y + h <= height):
            raise ValueError("Invalid coordinates")
        ident = tuple(row[k] for k in ("block_num", "par_num", "line_num"))
        lines.setdefault(ident, []).append([row["text"], x, y, w, h])
    if not lines:
        raise ValueError("No words available")
    return dict(w=width, h=height, lines=list(lines.values()))


def excerpt_only(layout, quote):
    """Keep exactly the published quote, fail closed on a mismatch."""
    def norm(word):
        return word.casefold().strip(".,:;!?")
    wanted = quote.split()
    result = []
    for line in layout["lines"]:
        for i in range(len(line) - len(wanted) + 1):
            span = line[i:i + len(wanted)]
            if all(norm(s) == norm(w[0]) for s, w in zip(wanted, span)):
                result.append([[s, *w[1:]] for s, w in zip(wanted, span)])
    if not result:
        raise ValueError("Cannot locate approved excerpt")
    return {**layout, "lines": result}


def dump(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":"))+"\n",
                    encoding="utf-8")


def build_page(cache, dest, record, page):
    from PIL import Image
    match = re.fullmatch(r"https://www\.qdl\.qa/en/archive/81055/(vdc_\d+\.0x[\da-f]+)", page["url"])
    if not match:
        raise ValueError("Unknown document host")
    name = match[1]
    source = cached(page["url"], cache / (name + ".html")).decode()
    image, licensed = image_for(record, page, source)
    path = cache / (name + ".jpg")
    jpeg = cached(image, path)
    with Image.open(path) as img:
        if img.format != "JPEG" or img.width != 1600:
            raise ValueError("Unexpected scan format")
        img.load()
        size = img.size
    digest = hashlib.sha256(jpeg).hexdigest()
    table = cache / (digest + ".tsv")
    if not table.is_file():
        table.write_bytes(subprocess.check_output(
            ["tesseract", str(path), "stdout", "-l", "eng", "--psm", "6", "tsv"],
            env={**os.environ, "OMP_THREAD_LIMIT": "1"}))
    layout = parse_tsv(table.read_text(encoding="utf-8"), size)
    # Reviewed against the original 70r telegram. Bind the correction to the
    # precise scan, tokens and rectangle, never rewrite other occurrences.
    if digest == "bb2bbfab92af9029f9cdf77507d194175f4550ec66c5f657d8bfec18a118ad52":
        for line in layout["lines"]:
            for word in line:
                if word == ["Madfag", 846, 936, 88, 39]:
                    word[0] = "Madfaq"
    entry = dict(url=page["url"], reference=record["reference"], folio=page["folio"],
                 page=page["page"], data=PREFIX+name+".json", sourceImage=image)
    if licensed:
        (dest / path.name).write_bytes(jpeg)
        entry.update(image=PREFIX+path.name, license=LICENSE)
    else:
        layout = excerpt_only(layout, page["quote"])
        entry.update(image=image, partial=True)
    entry["words"] = sum(map(len, layout["lines"]))
    dump(dest / (name+".json"), layout)
    return entry


def build(cache):
    if cache.resolve().is_relative_to(Path("public").resolve()):
        raise ValueError("Cache must be outside public/")
    cache.mkdir(exist_ok=True, parents=True)
    catalog = json.loads(Path("gulf-pages.json").read_text(encoding="utf-8"))
    with TemporaryDirectory() as stage:
        out = Path(stage)
        pages = [build_page(cache, out, item, page)
                 for item in catalog if item["source"] == "qdl" for page in item["pages"]]
        if not pages or len({p["url"] for p in pages}) != len(pages):
            raise ValueError("Empty or duplicate QDL page set")
        words = sum(p["words"] for p in pages)
        DEST.mkdir(parents=True, exist_ok=True)
        stale = {p.name for p in DEST.glob("vdc_*") if not (out / p.name).exists()}
        if stale:
            raise ValueError(f"Review superseded QDL assets before publishing: {sorted(stale)}")
        for path in out.iterdir():
            (DEST / path.name).write_bytes(path.read_bytes())
        dump(DEST / "manifest.json", dict(pages=pages, words=words, credit=CREDIT))
        print(len(pages), "QDL images,", words, "OCR words,",
              sum(p.get("partial", False) for p in pages), "excerpt-only")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    build(parser.parse_args().cache)
