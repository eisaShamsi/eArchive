"""Build the expanded local name index from CC0 Wikidata labels and aliases.

python3 index_name_authority.py /path/to/cache
Only entity IDs are used from Meta's expanded list. Start with an empty
cache directory for a refresh. Archive-specific citations are maintained
separately in name-authority.js.
"""
from collections import defaultdict
from datetime import date
import gzip
import hashlib
import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from index_world_places import fold, shard
from urllib.parse import urlencode
from urllib.request import Request, urlopen

OVERVIEW = "https://meta.wikimedia.org/wiki/List_of_articles_every_Wikipedia_should_have/Expanded"
LANGS = "ar en fr de es pt fa tr hi ur zh he ja ru it nl el ko sv bn pl ms ta vi th sw uk id sa la mr ml".split()
UA = "eArchive/1.1 (https://github.com/eisaShamsi/eArchive)"
TOPICS = Path("public/indices/topic-names.bin")


def get(path, url):
    if not path.exists():
        for attempt in range(4):
            try:
                request = Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
                with urlopen(request, timeout=24) as response:
                    raw = response.read()
                if raw[:2] == b"\x1f\x8b":
                    raw = gzip.decompress(raw)
                if path.suffix == ".json":
                    data = json.loads(raw)
                    if "entities" not in data:
                        raise ValueError(data.get("error"))
                path.write_bytes(raw)
                time.sleep(0.3)
                break
            except (OSError, ValueError) as err:
                print(path.name, err, flush=True)
                if attempt == 3:
                    raise
                time.sleep(4 * 2**attempt)
    return path.read_bytes()


# Additional seed IDs selected from Wikidata entities with an ended official
# name (P1448, P582, English or Arabic) and at least 50 sitelinks in Dec 2026.
# Every name and historical assertion is retrieved again on refresh.
EXTRA = """
Q380 Q698 Q1158 Q1342 Q1387 Q1499 Q2003 Q2007 Q2009 Q2096
Q2292 Q2311 Q5794 Q7156 Q7414 Q8685 Q8810 Q9617 Q11245 Q14116
Q16553 Q16642 Q18656 Q18760 Q19568 Q28515 Q35484 Q35715 Q36312 Q37320
Q39542 Q43196 Q43359 Q48256 Q48493 Q54136 Q63327 Q79809 Q79941 Q94919
Q111266 Q117892 Q122141 Q125673 Q134712 Q134905 Q156717 Q158419 Q160284 Q165956
Q172030 Q173474 Q173496 Q174193 Q178340 Q181479 Q183314 Q188273 Q200166 Q200491
Q203384 Q204181 Q204220 Q206521 Q207361 Q213417 Q217136 Q217142 Q220289 Q259011
Q319821 Q334465 Q368241 Q464955 Q468557 Q473190 Q478214 Q481778 Q483152 Q491114
Q572134 Q583725 Q637413 Q655407 Q720403 Q725967 Q731938 Q755559 Q789915 Q842909
Q899091 Q929667 Q2429253 Q21708200 Q116793893
""".split()


def download(cache):
    cache.mkdir(parents=True, exist_ok=True)
    overview = get(cache / "overview", OVERVIEW).decode()
    ids = set(re.findall(r'www.wikidata.org/wiki/(Q\d+)"', overview))
    if len(ids) < 9900:
        raise ValueError("Incomplete list")
    ordered = sorted(ids, key=lambda q: int(q[1:])) + [qid for qid in EXTRA if qid not in ids]
    existing = json.loads(gzip.decompress(TOPICS.read_bytes()))
    ids = [q for q in ordered if q not in existing]


    def fetch(start):
        batch = "|".join(ids[start:start+50])
        query = urlencode({"action": "wbgetentities", "ids": batch, "props": "labels|aliases",
                           "languages": "|".join(LANGS), "format": "json", "redirects": "yes"})
        key = hashlib.sha256(query.encode()).hexdigest()[:16]
        path = cache / (key + ".json")
        get(path, "https://www.wikidata.org/w/api.php?" + query)
        print(start, len(ids), path.name, flush=True)
        return path

    with ThreadPoolExecutor(max_workers=2) as executor:
        files = list(executor.map(fetch, range(0, len(ids), 50)))
        pages = list(executor.map(lambda start: former_names(cache, ordered[start:start+100]),
                                  range(0, len(ordered), 100)))
    return files, pages, existing


def former_names(cache, batch):
    items = " ".join("wd:" + item for item in batch)
    query = ("SELECT DISTINCT ?item ?name ?until WHERE {VALUES ?item {" + items +
             "} ?item p:P1448 ?statement. ?statement ps:P1448 ?name; pq:P582 ?until. "
             "MINUS { ?statement wikibase:rank wikibase:DeprecatedRank }}")
    path = cache / ("former-" + hashlib.sha256(query.encode()).hexdigest()[:16])
    url = "https://query.wikidata.org/sparql?" + urlencode({"format": "json", "query": query})
    return json.loads(get(path, url))["results"]["bindings"]


PARTS = 64
DEST = Path("public/indices/name-authority")
BAD = re.compile(r'[<>{}|,،;\t\n\r"\\/:()\[\]]|^[A-Z]{1,3}$|^Q[0-9]+$')


def valid(term):
    if not isinstance(term, str) or not 2 <= len(term) <= 90 or BAD.search(term):
        return False
    if re.search(r"(?i)\b[a-z0-9-]+\.(?:com|org|gov|net|edu|io|info|co)\b|^([A-Z]\. )+[A-Z][a-z]+$", term):
        return False
    if len(term) < 3 and not re.search("[\u3400-\u9fff\uac00-\ud7af]", term):
        return False
    return any(ch.isalpha() for ch in term)


def collect(files, pages, core):
    former = defaultdict(list)
    for block in pages:
        for row in block:
            ended = re.match(r"^(\d{4})-", row["until"]["value"])
            if not ended or int(ended[1]) >= date.today().year:
                continue
            lang = row["name"].get("xml:lang")
            term = row["name"]["value"]
            if valid(term):
                priority = LANGS.index(lang) if lang in LANGS else len(LANGS)
                former[row["item"]["value"].split("/")[-1]].append((priority, term))
    records = {qid: names for qid, names in core.items() if qid in former}
    for path in files:
        for qid, item in json.loads(path.read_bytes())["entities"].items():
            if qid in core or "missing" in item:
                continue
            names = {}
            for lang, label in (item.get("labels") or {}).items():
                if lang not in LANGS:
                    continue
                names[lang] = [label["value"]]
                if lang in ("ar", "en", "fr", "es", "ru"):
                    names[lang].extend(alias["value"] for alias in
                                       (item.get("aliases") or {}).get(lang, []))
            records[qid] = names
    return former, records


def build(cache):
    files, pages, core = download(cache)
    former, records = collect(files, pages, core)
    owners, data = {}, {}
    for qid, names in records.items():
        # Current English, Arabic and attested ended official names come
        # before translations. Never infer a historical link from overlap.
        current = [names[c][0] for c in LANGS if names.get(c)]
        if len(current) < 2:
            continue
        previous = [name for _, name in sorted(former[qid])]
        primary = [names[c][0] for c in ["ar", "en"] if names.get(c)]
        extra = []
        for code in ("ar", "en", "fr", "es", "ru"):
            for value in names.get(code, [])[1:4]:
                # Avoid initials and surnames alone in a full personal name.
                if valid(value) and len(value) >= 4 and (" " in value or " " not in names[code][0]):
                    extra.append(value)
        forms = {}
        for term in primary + previous + extra[:2] + current + extra[2:]:
            if valid(term):
                k = fold(term)
                if len(k) > 1:
                    forms.setdefault(k, term)
        if len(forms) < 2:
            continue
        for k in forms:
            if owners.setdefault(k, qid) != qid:
                owners[k] = None
        data[qid] = (forms, set(previous) - set(current))
    for qid, names in core.items():
        for lang in LANGS:
            for value in names.get(lang, []):
                key = fold(value)
                if key in owners and owners[key] != qid:
                    owners[key] = None

    # Protect independent geographic homonyms. A lone match to an unrelated
    # town is not enough to turn a surname into a place, or vice versa.
    places = {}
    for path in DEST.with_name("world-places").glob("names-*.bin"):
        places.update(json.loads(gzip.decompress(path.read_bytes())))
    keys = [{} for _ in range(PARTS)]
    items = [{} for _ in range(PARTS)]
    historic_count = with_history = new_count = 0
    for qid, (forms, historical) in data.items():
        geographic = [places[k] for k in forms if k in places]
        valid_forms = {k: value for k, value in forms.items() if owners[k] == qid
                       and (k not in places or geographic.count(places[k]) >= 2)}
        if len(valid_forms) < 2:
            continue
        identifier = int(qid[1:])
        old = [name for name in valid_forms.values() if name in historical]
        items[identifier % PARTS][identifier] = [list(valid_forms.values()), old]
        historic_count += len(old)
        with_history += bool(old)
        new_count += qid not in core
        for key in valid_forms:
            keys[shard(key) % PARTS][key] = identifier
    for key, owner in owners.items():
        if owner is None:
            keys[shard(key) % PARTS][key] = 0
    DEST.mkdir(parents=True, exist_ok=True)
    for section, partitions in (("items", items), ("names", keys)):
        for i, values in enumerate(partitions):
            raw = json.dumps(values, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
            (DEST / f"{section}-{i}.bin").write_bytes(gzip.compress(raw, mtime=0))
    stats = {
        "source": "Wikidata (CC0)",
        "license": "https://creativecommons.org/publicdomain/zero/1.0/",
        "seed": OVERVIEW,
        "formerNames": "Ended P1448 statements with P582; deprecated ranks excluded",
        "languagesRequested": LANGS,
        "entities": sum(map(len, items)),
        "newEntitiesBeyondCore": new_count,
        "historicalNames": historic_count,
        "entitiesWithHistory": with_history,
        "lookupKeys": sum(bool(x) for group in keys for x in group.values()),
        "collisions": sum(not x for group in keys for x in group.values()),
    }
    (DEST / "about.json").write_text(json.dumps(stats, indent=2) + "\n", encoding="utf8")
    print(stats)


if __name__ == "__main__":
    build(Path(sys.argv[1]))
