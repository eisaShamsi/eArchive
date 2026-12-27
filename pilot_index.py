"""Build the eArchive research sample from two immutable posting snapshots.

Run git fetch origin text-index, then python3 pilot_index.py. This reads
pinned Git objects and the checked-in IA page corrections. It downloads no
originals and publishes no OCR text or images. The unit is a numbered IA image,
not a printed page number or an assertion of a distinct intellectual work.
The manifest records the source collection and its country when known.
Country is not the topic or place of publication. Rights to images and
underlying texts remain with the original institutions and rights holders.
The pinned sample does not add first-publication records to activity.json.
"""
from bisect import bisect_left
from collections import Counter, defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import gzip
import hashlib
import json
import re
import subprocess

CATALOGUE = "345280f2825956c3935b1cdabba06e6c4c3927a4"
TEXT = "c2c0c956346ae5d94a4a72ef32c5d48fff6f13b1"
PARTS = ("part-151", "part-152", "part-156")
DEST = Path("public/indices/pilot")
SHARDS = 256
PAGES = 100_000
MIN_TERMS = 10


def read(ref, name):
    return json.loads(subprocess.check_output(["git", "show", ref + ":" + name]))


def buckets(ref, paths):
    """Read many blobs with one git process; unpack one input shard at a time."""
    requests = "".join(ref + ":" + path + "\n" for path in paths)
    data = subprocess.check_output(["git", "cat-file", "--batch"], input=requests.encode())
    cursor = 0
    for path in paths:
        end = data.index(b"\n", cursor)
        header = data[cursor:end].split()
        if len(header) != 3 or header[1] != b"blob":
            raise ValueError("Missing " + path)
        cursor = end + 1
        end = cursor + int(header[2])
        yield json.loads(gzip.decompress(data[cursor:end]))
        cursor = end + 1


def sources():
    catalog = {**read(CATALOGUE, "collections.json"), **read(CATALOGUE, "library_sources.json")}
    for key, outlet in read(CATALOGUE, "community.json")["outlets"].items():
        catalog.setdefault(key, [outlet["publisher"], outlet["country"], outlet["type"]])
    catalog["bombay"] = ["أرشيف بومباي", "IN", "government"]
    return catalog


def inputs():
    for part in read(CATALOGUE, "local-ocr.json")["parts"]:
        if part["name"] == "part-local":
            yield part, buckets(CATALOGUE, ["public/indices/ocr-20261225.bin"])
        else:
            paths = [f"public/indices/{part['name']}/{i}.bin" for i in range(part["shards"])]
            yield part, buckets(CATALOGUE, paths)
    remote = {p["name"]: p for p in read(TEXT, "text.json")["parts"]}
    for name in PARTS:
        part = remote[name]
        yield part, buckets(TEXT, [f"{name}/{i}.bin" for i in range(part["shards"])])


def record(row, catalog, part):
    source, key, title, year, size = row
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", key) or size <= 0:
        raise ValueError(key)
    name, country, kind = (catalog[source] + [""])[:3]
    if country and not re.fullmatch("[A-Z]{2}", country):
        raise ValueError(country)
    if kind == "ms":
        kind = "manuscript"
    elif kind not in ("newspaper", "magazine", "report"):
        kind = "records" if kind else "book"
    return dict(id=key, source=source, repository=name, country=country, type=kind,
                title=title, year=str(year or ""), images=size, part=part,
                url="https://archive.org/details/" + key)


def add(parts, catalog):
    """Keep one entry per (identifier, image), with a binary posting per word."""
    metadata = []
    lengths = []
    index = defaultdict(list)
    seen = set()
    for part, chunks in parts:
        ids = {}
        for i, row in enumerate(part["volumes"]):
            # Exclude publisher PDFs, text-only volumes, plans and diplomatic
            # TEI units: their offsets are not IA book-reader image numbers.
            if len(row) != 5 or row[0] == "frUS" or row[1] in seen:
                continue
            seen.add(row[1])
            v = record(row, catalog, part["name"])
            start = len(lengths)
            ids[i] = list(range(start, start + v["images"]))
            lengths.extend([0] * v["images"])
            metadata.append((v, start))
        if not ids:
            continue
        for chunk in chunks:
            for word, occurrences in chunk.items():
                if not word or not word.isalnum():
                    raise ValueError("Invalid indexed term " + word)
                for number, positions in occurrences:
                    if number not in ids:
                        continue
                    images = ids[number]
                    if not positions:
                        continue
                    hits = index[word]
                    for pos in positions:
                        if pos < 0 or pos >= len(images):
                            raise ValueError("Image outside source volume")
                        page = images[pos]
                        if hits and hits[-1] >= page:
                            raise ValueError("Duplicate or out of order posting")
                        hits.append(page)
                        lengths[page] += 1
        print(part["name"], len(lengths), len(index), flush=True)
    return metadata, lengths, index


def realign(metadata, lengths, index):
    """Replace provisional text-file page breaks with IA DjVu OBJECT offsets.

    Each group lists the old offsets, verified offsets, and affected terms.
    Keep the original vocabulary and reject a patch for a different snapshot.
    """
    path = Path(__file__).with_name("pilot_realignments.json")
    patch = json.loads(path.read_bytes())
    volumes = {v["id"]: (start, v["images"]) for v, start in metadata}
    for key, groups in patch["corrections"].items():
        start, size = volumes[key]
        for before, after, terms in groups:
            if not after or sorted(set(after)) != after or after[0] < 0 or after[-1] >= size:
                raise ValueError(f"Invalid corrected image for {key}")
            for term in terms:
                hits = index[term]
                a, b = bisect_left(hits, start), bisect_left(hits, start + size)
                if [p - start for p in hits[a:b]] != before:
                    raise ValueError(f"Stale image correction for {key} / {term}")
                hits[a:b] = [start + p for p in after]
            for p in before:
                lengths[start + p] -= len(terms)
            for p in after:
                lengths[start + p] += len(terms)
    return patch["provenance"]


def choose(metadata, lengths, target=PAGES):
    """Keep all qualifying packaged pages, then round-robin the extra volumes."""
    local, remote = [], []
    for volume, start in metadata:
        pages = [i for i in range(start, start + volume["images"]) if lengths[i] >= MIN_TERMS]
        if volume["part"].startswith("part-local"):
            local.extend(pages)
        else:
            remote.append(pages)
    # Select across volumes before advancing to the next qualifying page.
    additional = sorted((i, page) for pages in remote for i, page in enumerate(pages))
    if not len(local) <= target <= len(local) + len(additional):
        raise ValueError("Sample target not attainable for the pinned snapshots")
    selected = set(local)
    selected.update(page for _, page in additional[:target - len(local)])
    remap = [-1] * len(lengths)
    positions, counts, volumes = [], [], []
    for volume, start in metadata:
        base = len(counts)
        for offset in range(volume["images"]):
            old = start + offset
            if old in selected:
                remap[old] = len(counts)
                positions.append(offset)
                counts.append(lengths[old])
        if len(counts) > base:
            volumes.append(dict(volume, base=base, count=len(counts) - base))
    if len(counts) != target:
        raise ValueError("Missing page identifiers")
    return volumes, dict(lengths=counts, positions=positions), remap


def shard(word):
    number = 0
    for ch in word:
        number = (31 * number + ord(ch)) % SHARDS
    return number


def encode(postings, remap):
    """Delta encode IDs, reserving zero as a valid first page."""
    values, previous = [], 0
    for old in postings:
        page = remap[old]
        if page >= 0:
            values.append(page - previous)
            previous = page
    return values


def raw(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def publish(index, pages, volumes, remap, dest, realignment=None):
    terms = [[] for _ in range(SHARDS)]
    for word in index:
        terms[shard(word)].append(word)
    digest = hashlib.sha256()

    def pack(filename, data):
        payload = raw(data)
        digest.update(payload)
        (dest / filename).write_bytes(gzip.compress(payload, compresslevel=6, mtime=0))

    pack("pages.bin", pages)
    total = freq = 0
    for i, words in enumerate(terms):
        block = {}
        for word in sorted(words):
            delta = encode(index.pop(word), remap)
            if delta:
                block[word] = delta
                freq += len(delta)
        total += len(block)
        pack(str(i) + ".bin", block)
    if freq != sum(pages["lengths"]):
        raise ValueError("Incomplete postings")
    n = len(pages["lengths"])
    totals = Counter()
    for volume in volumes:
        totals[volume["type"]] += volume["count"]
    manifest = dict(
        pages=n, terms=total, shards=SHARDS, avgLength=round(freq / n, 4),
        minLength=MIN_TERMS, postings=freq,
        sources=len({v["source"] for v in volumes}),
        countries=len({v["country"] for v in volumes} - {""}),
        pageTypes=dict(sorted(totals.items())),
        snapshots={"main": CATALOGUE, "text-index": TEXT},
        volumes=volumes,
    )
    if realignment:
        manifest["realignment"] = realignment
    digest.update(raw(manifest))
    manifest["version"] = "1-" + digest.hexdigest()[:16]
    (dest / "manifest.json").write_bytes(raw(manifest))
    print({k:v for k,v in manifest.items() if k != "volumes"}, len(volumes))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEST)
    out = parser.parse_args().output
    md, sizes, postings = add(inputs(), sources())
    corrections = realign(md, sizes, postings)
    docs, data, ids = choose(md, sizes)
    out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out.parent) as tmp:
        stage = Path(tmp)
        publish(postings, data, docs, ids, stage, corrections)
        for path in sorted(stage.iterdir(), key=lambda p: p.name == "manifest.json"):
            path.replace(out / path.name)
