"""Extract page postings from verified public Bombay scans lacking DjVu OCR."""
import hashlib
import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

from update_catalogues import fetch, pack, today, words
from update_text import SHARDS, unpack

SCANS = json.loads(Path("bombay_scans.json").read_text())


def page(job):
    pdf, number = job
    image = subprocess.check_output(["pdftoppm", "-f", str(number), "-l", str(number),
                                     "-gray", "-scale-to", "1550", "-singlefile", pdf], timeout=90)
    if not image.startswith(b"P5"):
        raise ValueError("Missing page")
    return subprocess.check_output(["tesseract", "stdin", "stdout", "-l", "eng", "--dpi", "180"],
                                   input=image, env=dict(os.environ, OMP_THREAD_LIMIT="1"),
                                   timeout=120).decode()


def scan(key, folder):
    filename, signature = SCANS[key]
    meta = json.loads(fetch("https://archive.org/metadata/"+key))
    if str(meta["metadata"].get("access-restricted-item")).lower() == "true":
        raise ValueError("Restricted")
    file = next(f for f in meta["files"] if f["name"] == filename and not f.get("private"))
    if file["sha1"] != signature or int(file["size"]) > 55_000_000:
        raise ValueError("Changed file")
    pdf = Path("scan.pdf")
    content = fetch("https://archive.org/download/"+key+"/"+quote(filename, safe=""), binary=True)
    if hashlib.sha1(content).hexdigest() != signature:
        raise ValueError("Incomplete PDF")
    pdf.write_bytes(content)
    info = subprocess.check_output(["pdfinfo", pdf], timeout=40).decode()
    count = int(re.search(r"^Pages:\s+(\d+)", info, re.M)[1])
    if not 0 < count <= 2500:
        raise ValueError("Unexpected page count")
    print(key, count, "PDF pages", flush=True)
    postings = defaultdict(list)
    indexed = 0
    with ThreadPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool:
        for n, text in enumerate(pool.map(page, ((pdf, i+1) for i in range(count)))):
            terms = [t for t in words(text) if len(t) <= 70]
            for term in terms:
                postings[term].append(n)
            indexed += bool(terms)
            if n % 50 == 0:
                print(n+1, "processed", flush=True)
    if indexed < count / 5:
        raise ValueError("Insufficient readable text")
    folder.mkdir(exist_ok=True)
    pack(folder/(key+".bin"), [count, dict(sorted(postings.items()))])
    print(key, indexed, "with tokens", flush=True)


def publish(out, folder, catalogue):
    rows = {r[3]: r for r in unpack(catalogue) if r[3]}
    manifest = out/"text.json"
    meta = json.loads(manifest.read_text())
    known = {v[1] for p in meta["parts"] for v in p["volumes"]}
    known.update(v[1] for p in json.loads(Path("local-ocr.json").read_text())["parts"] for v in p["volumes"])
    buckets = [defaultdict(list) for _ in range(SHARDS)]
    volumes = []
    for key, (filename, _) in SCANS.items():
        path = folder/(key+".bin")
        if key in known or key not in rows or not path.is_file():
            continue
        title, _, year, _ = rows[key]
        count, postings = unpack(path)
        if not (0 < count <= 2500 and postings):
            raise ValueError("Invalid volume")
        for term, pages in postings.items():
            if not pages or pages != sorted(set(pages)) or not 0 <= pages[0] <= pages[-1] < count:
                raise ValueError("Invalid page")
            buckets[sum(map(ord, term)) % SHARDS][term].append([len(volumes), pages])
        volumes.append(["bombay", key, title[:230], str(year)[:4], count, filename])
        meta['checked'].pop(key, None)
    if volumes:
        name = 'part-'+str(len(meta["parts"]))
        (out/name).mkdir()
        for i, bucket in enumerate(buckets):
            pack(out/name/f"{i}.bin", bucket)
        meta["parts"].append(dict(name=name, volumes=volumes, updated=today(), shards=SHARDS))
        manifest.write_text(json.dumps(meta, ensure_ascii=False, indent=1)+"\n")
    print("New searchable PDFs", len(volumes))


if __name__ == "__main__":
    if sys.argv[1] == "publish":
        publish(*map(Path, sys.argv[2:]))
    else:
        scan(sys.argv[1], Path("postings"))
