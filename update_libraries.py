"""Append searchable, resumable batches from public IA library catalogues."""
import gzip
import json
import math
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
DAILY_GOAL = 1_000_000
RESERVE = 100_000
MAX_PAGES = 16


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


def advance(out, state, source, pages, *, deadline=None, load=None):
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
        if i:
            time.sleep(2)
        if deadline is not None and time.monotonic() >= deadline:
            if not i:
                return 0  # No response yet. Keep the previous cursor unchanged.
            break
        try:
            items, nxt, total = (load or page)(source, cursor)
        except Exception:
            if not i:
                raise
            # Even an all-duplicate page has a valid continuation cursor.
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
    if rows:
        publish(out, source, state, rows, time.monotonic()-start)
    state["sources"][source] = dict(cursor=cursor, done=not cursor, total=original_total,
                                    count=len(seen), updated=today(), excludedAds=excluded_ads)
    return len(rows)


def new_to_libraries(out, parts):
    """Measure the last part's overlap without loading a whole library in RAM."""
    def identifiers(part):
        with gzip.open(out/part["name"]/"ids.bin") as file:
            return json.load(file)

    latest = parts[-1]
    remaining = set(identifiers(latest))
    for prior in parts[:-1]:
        # advance() already checks every earlier batch from this source.
        if prior["source"] != latest["source"]:
            remaining.difference_update(identifiers(prior))
            if not remaining:
                break
    return len(remaining)


def run(out, pages=MAX_PAGES):
    # A scheduled job has 26 minutes including checkout and publication.
    # Leave room for the last in-flight request, indexing and pushing the files.
    deadline = time.monotonic() + 15 * 60
    path = out/"libraries.json"
    state = json.loads(path.read_text()) if path.exists() else dict(parts=[], sources={}, turn=0)
    sources = list(SOURCES)
    saved = fresh = completed = 0
    # Allow overlap recovery without an unbounded sweep when many catalogues
    # duplicate each other. Failed requests consume capacity too.
    remaining = 2 * pages

    def load(source, cursor):
        nonlocal remaining
        remaining -= 1
        return page(source, cursor)

    for _ in sources:
        if not remaining or time.monotonic() >= deadline:
            break
        key = sources[state["turn"] % len(sources)]
        state["turn"] += 1
        if state["sources"].get(key, {}).get("done"):
            continue
        try:
            needed = min(pages - fresh // SIZE, remaining)
            count = advance(out, state, key, needed, deadline=deadline, load=load)
        except Exception as exc:
            print("::warning::", key, str(exc)[:140], flush=True)
            time.sleep(5)
            continue
        path.write_text(json.dumps(state, indent=1)+'\n')
        saved += count
        completed += 1
        fresh += new_to_libraries(out, state["parts"]) if count else 0
        print("Published rows / new to library batches:", saved, fresh, flush=True)
        # Small collections can finish in one call. Continue across them until
        # enough new identifiers are present or the request/time budget runs out.
        if fresh >= pages * SIZE * .85 or not remaining:
            break
        time.sleep(2)
    print("Catalogue page requests / library additions:", 2 * pages - remaining,
          fresh, flush=True)
    if completed:
        return saved
    if any(not state["sources"].get(k, {}).get("done") for k in sources):
        raise RuntimeError("No source available")
    print("First pass complete")
    return 0


def budget(activity, now):
    # Size batches from first appearances, not requests or catalogue row counts.
    # Do not depend on the finite BL backlog. Allow for delayed runs and overlap.
    start = max(now - 86400, BASELINE)
    batches = [(stamp, counts.get("IA", 0)) for stamp, counts in activity["batches"]
               if start < stamp <= now]
    recent = sum(count for _, count in batches)
    print("New IA identifiers (excluding opening balance):", recent)
    target = DAILY_GOAL + RESERVE
    if recent < target:
        return MAX_PAGES
    # Plan ahead for bursts expiring from the rolling day. Two runs per hour,
    # reserving 20% for scheduling delays and 20% for overlapping holdings.
    pages = 0
    for hours in (2, 6, 12, 18, 24):
        cutoff = now - (24 - hours) * 3600
        retained = sum(count for t, count in batches if t > cutoff)
        slots = 2 * hours * .8
        pages = max(pages, math.ceil((target - retained) / (slots * SIZE * .8)))
    return min(MAX_PAGES, pages)


if __name__ == "__main__":
    try:
        ledger = json.loads(fetch("https://raw.githubusercontent.com/eisaShamsi/eArchive/activity/daily.json"))
        pages = budget(ledger, int(time.time()))
    except (KeyError, ValueError, TypeError, OSError, subprocess.CalledProcessError):
        print("::warning::Using standard batch size without fresh activity")
        pages = MAX_PAGES
    run(Path(sys.argv[1]), pages)
