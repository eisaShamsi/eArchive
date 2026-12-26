"""Append searchable, resumable batches from public IA library catalogues."""
import gzip
import json
import re
import sys
import subprocess
import time
from collections import defaultdict
from pathlib import Path

from audit_day import BASELINE
from update_catalogues import clean, fetch, pack, today, words

API = "https://archive.org/services/search/v1/scrape"
SOURCES = json.loads(Path("library_sources.json").read_text())
AD_PATTERNS = json.loads(Path("service-ads.json").read_text())


def service_ad(title):
    return all(re.search(rule, title) for rule in AD_PATTERNS.values())


SIZE = 5000
SHARDS = 64


def page(source, cursor):
    params = dict(q=f"collection:{source} AND mediatype:texts",
                  fields="identifier,title,creator,year,language", count=SIZE)
    if cursor:
        params["cursor"] = cursor
    result = fetch(API, **params)
    items = result["items"]
    nxt = result.get("cursor", "")
    if (result["count"] != len(items) or len(items) > SIZE or
            (nxt and (nxt == cursor or not items)) or not isinstance(result["total"], int)):
        raise ValueError("Invalid catalogue page")
    return items, nxt, result['total']


def publish(out, source, state, rows, seconds):
    name = "set-" + str(len(state["parts"]))
    folder = out/name
    folder.mkdir(exist_ok=True)
    buckets = [defaultdict(list) for _ in range(SHARDS)]
    for i, row in enumerate(rows):
        for token in words(" ".join(row)):
            if len(token) <= 100:
                buckets[sum(map(ord, token)) % SHARDS][token].append(i)
    for i, bucket in enumerate(buckets):
        pack(folder/f"w{i}.bin", dict(sorted(bucket.items())))
    for i in range(0, len(rows), SIZE):
        pack(folder/f"r{i//SIZE}.bin", rows[i:i+SIZE])
    pack(folder/"ids.bin", [row[0] for row in rows])
    state["parts"].append(dict(name=name, source=source, count=len(rows),
                               shards=SHARDS, updated=today(), seconds=round(seconds, 2)))


def advance(out, state, source, pages):
    current = state["sources"].get(source, {})
    cursor = current.get("cursor", "")
    seen = set()
    for part in state["parts"]:
        if part["source"] == source:
            with gzip.open(out/part["name"]/"ids.bin") as f:
                seen.update(json.load(f))
    rows = []
    # The scrape endpoint reports the remaining total on cursor pages.
    original_total = current.get("total")
    excluded_ads = current.get("excludedAds", 0)
    start = time.monotonic()
    for i in range(pages):
        try:
            items, nxt, total = page(source, cursor)
        except Exception:
            if not rows:
                raise
            print("Interrupted, saving completed pages", flush=True)
            break
        if original_total is None:
            original_total = total
        for doc in items:
            key = doc.get("identifier", "")
            title = clean(doc.get("title"))
            if not re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_.-]*', key) or key in seen or not title:
                continue
            if service_ad(title):
                excluded_ads += 1
                continue
            rows.append([key, title[:350], clean(doc.get("creator"))[:160],
                         clean(doc.get("year"))[:4], clean(doc.get("language"))[:50]])
            seen.add(key)
        cursor = nxt
        print(source, i+1, len(rows), total, flush=True)
        if not cursor:
            break
        time.sleep(2)
    if rows:
        publish(out, source, state, rows, time.monotonic()-start)
    state["sources"][source] = dict(cursor=cursor, done=not cursor, total=original_total,
                                    count=len(seen), updated=today(), excludedAds=excluded_ads)
    return len(rows)


def run(out, pages=12):
    path = out/"libraries.json"
    state = json.loads(path.read_text()) if path.exists() else dict(parts=[], sources={}, turn=0)
    sources = list(SOURCES)
    for _ in sources:
        key = sources[state["turn"] % len(sources)]
        state["turn"] += 1
        if state["sources"].get(key, {}).get("done"):
            continue
        try:
            count = advance(out, state, key, pages)
        except Exception as exc:
            print("::warning::", key, str(exc)[:140], flush=True)
            time.sleep(5)
            continue
        path.write_text(json.dumps(state, indent=1)+'\n')
        return count
    if any(not state["sources"].get(k, {}).get("done") for k in sources):
        raise RuntimeError("No source available")
    print("First pass complete")
    return 0


def budget(activity, now):
    # Size batches from first appearances, not requests or catalogue row counts.
    # Do not depend on the finite BL backlog. Allow for delayed runs and overlap.
    start = max(now - 86400, BASELINE)
    recent = sum(counts.get("IA", 0) for stamp, counts in activity["batches"]
                 if start < stamp <= now)
    print("New IA identifiers (excluding opening balance):", recent)
    if recent >= 1_350_000:
        return 2
    if recent >= 1_100_000:
        return 6
    return 12


if __name__ == "__main__":
    try:
        ledger = json.loads(fetch("https://raw.githubusercontent.com/eisaShamsi/eArchive/activity/daily.json"))
        pages = budget(ledger, int(time.time()))
    except (KeyError, ValueError, TypeError, OSError, subprocess.CalledProcessError):
        print("::warning::Using standard batch size without fresh activity")
        pages = 12
    run(Path(sys.argv[1]), pages)
