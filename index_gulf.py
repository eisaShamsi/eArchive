"""Index public AGDA OCR by word position, leaving scans and text at the source.

Usage: python3 index_gulf.py [directory-of-cached-AGDA-responses]
Published OCR © National Library and Archives of the UAE, accessed via
Arabian Gulf Digital Archives. See https://agda.ae/en/terms-use §§ 2.2, 3.
The page links in gulf-pages.json identify the documents to index. A missing
response is fetched from the publisher. Do not advance across page boundaries.
"""
import gzip
import html
import json
import re
import subprocess
import sys
import time
import unicodedata
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit


def words(value):
    text = html.unescape(re.sub(r"<[^>]+>", "", value)).lower()
    text = unicodedata.normalize("NFKD", text).translate(str.maketrans(
        "ىة٠١٢٣٤٥٦٧٨٩", "يه0123456789", "ـ"))
    text = "".join(c for c in text if not unicodedata.category(c).startswith("M"))
    return re.findall(r"[^\W_]+", text)


def document(route, cache, language):
    key = route.replace("/", "-")
    path = cache / (key + ".json") if cache else None
    if path and path.is_file():
        response = path.read_bytes()
    else:
        time.sleep(2)
        url = f"https://agda.ae/api/catalogue-archive/{route.lower()}?lang={language}&status=published"
        response = subprocess.check_output(["curl", "--compressed", "--max-time", "45", "-fsS", url])
    data = json.loads(response)["data"]
    if data["pieceId"] != key or not data["isPublished"] or data["language"] != language:
        raise ValueError("Unpublished or mismatched record " + key)
    return data


def build(files, cache=None):
    pages, postings = [], defaultdict(list)
    offset = 0
    for file in files:
        if file["source"] != "agda":
            continue
        url = urlsplit(file["pages"][0]["url"])
        path = re.fullmatch(r"/(ar|en)/archives/(TNA/[A-Z]+/\d+/\d+)", url.path)
        if url.scheme != "https" or url.netloc != "agda.ae" or not path:
            raise ValueError("Unexpected catalogue path")
        language, route = path.groups()
        data = document(route, cache, language)
        if data["catalogueReference"] != file["reference"]:
            raise ValueError("Reference mismatch")
        # A page can serve as a verified link without storing any excerpt.
        # It must still exist and contain indexable text in this edition.
        expected = {p["page"]: words(p["quote"]) if "quote" in p else None
                    for p in file["pages"]}
        seen = set()
        for page in data["pages"]:
            n = page["pageNumber"]
            if not isinstance(n, int) or n < 1 or n in seen:
                raise ValueError("Invalid page")
            seen.add(n)
            tokens = words(page.get("ocrToShow") or "")
            if not tokens:
                continue
            if n in expected:
                quote = expected.pop(n)
                if quote is not None and (
                    not quote or " " + " ".join(quote) + " " not in " " + " ".join(tokens) + " "
                ):
                    raise ValueError(f"Stored quote no longer matches {route} page {n}")
            pages.append([file["reference"], n, offset])
            for pos, term in enumerate(tokens):
                if len(term) <= 100:
                    postings[term].append(offset + pos)
            # A gap cannot match any token, even when a scan has no OCR.
            offset += len(tokens) + 1
        if expected:
            raise ValueError("Missing previously verified pages")
    return {"pages": pages, "postings": postings}


if __name__ == "__main__":
    files = json.loads(Path("gulf-pages.json").read_text())
    index = build(files, Path(sys.argv[1]) if len(sys.argv) > 1 else None)
    raw = json.dumps(index, separators=(",", ":"), ensure_ascii=False).encode()
    Path("public/indices/gulf-positions.bin").write_bytes(gzip.compress(raw, mtime=0))
    print(len(index["pages"]), "pages,", len(index["postings"]), "terms")
