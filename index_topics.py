"""Build the packaged multilingual fallback from CC0 Wikidata names.

Run python3 index_topics.py CACHE_DIRECTORY. Use an empty cache to refresh.
Only IDs are used from the multilingual core articles list and eArchive's
institution directory. No encyclopedia articles/descriptions are bundled.
"""
import gzip
import hashlib
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

AGENT = "eArchive/1.0 (https://github.com/eisaShamsi/eArchive)"
CORE = "https://meta.wikimedia.org/wiki/List_of_articles_every_Wikipedia_should_have"
CODES = "https://query.wikidata.org/sparql?" + urlencode(
    {"format": "json", "query": "SELECT ?c ?iso WHERE { ?c wdt:P297 ?iso }"}
)
# Include the languages in the advanced search menu and common source scripts.
LANGS = ("mul ar en fr de es fa tr ru zh hi it pt ja ur ko he nl sv el id bn vi th pl ta "
         "ml ms mr ne pa te af am ro fi uk sa sw hy ka az be cs da et eu gu hu is kn "
         "km lo my no si sk sr bg ca cy uz ps sd la tl ha yo zu so sq bs hr sl lv lt "
         "mn mk ku bal bo as kk ky dv tt tg ug or mi jv mg rw ht tk yi gl mt ga gd").split()


def get(cache, name, url):
    path = cache / name
    if not path.exists():
        for n in range(4):
            try:
                with urlopen(Request(url, headers={"User-Agent": AGENT}), timeout=45) as response:
                    data = response.read()
                if name.endswith(".json"):
                    value = json.loads(data)
                    if "error" in value:
                        raise ValueError(value["error"])
                path.write_bytes(data)
                time.sleep(0.4)
                break
            except (OSError, ValueError):
                if n == 3:
                    raise
                time.sleep(4 * 2**n)
    return path.read_bytes()


def build(cache):
    cache.mkdir(parents=True, exist_ok=True)
    ids = set(re.findall(r'www.wikidata.org/wiki/(Q\d+)"', get(cache, "vital.html", CORE).decode()))
    if len(ids) < 900:
        raise ValueError("Incomplete topic identifiers")
    countries = json.loads(get(cache, "countries.json", CODES))["results"]["bindings"]
    ids.update(r["c"]["value"].split("/")[-1] for r in countries)
    ids.update(row[-1] for row in json.loads(Path("world.json").read_text()))
    ids = sorted(q for q in ids if re.fullmatch(r"Q\d+", q))
    items = {}
    for i in range(0, len(ids), 50):
        batch = "|".join(ids[i:i + 50])
        name = hashlib.sha256(batch.encode()).hexdigest()[:16] + ".json"
        url = "https://www.wikidata.org/w/api.php?" + urlencode({
            "action": "wbgetentities", "ids": batch, "props": "labels|aliases",
            "format": "json", "redirects": "yes",
        })
        result = json.loads(get(cache, name, url))
        for q, entity in result["entities"].items():
            if "missing" in entity:
                continue
            labels = entity.get("labels") or {}
            aliases = entity.get("aliases") or {}
            names = {}
            for lang in LANGS:
                label = labels.get(lang, {}).get("value")
                if not label or len(label) > 100:
                    continue
                values = [label]
                for a in aliases.get(lang, []):
                    value = a["value"]
                    if 3 < len(value) <= 80 and not value.isupper() and value not in values:
                        values.append(value)
                names[lang] = values[:4]
            if len(names) >= 2:
                items[q] = names
        print(i + 1, len(ids), len(items), flush=True)
    if len(items) < 1200:
        raise ValueError("Incomplete topic names")
    raw = json.dumps(items, ensure_ascii=False, separators=(",", ":")).encode()
    Path("public/indices/topic-names.bin").write_bytes(gzip.compress(raw, mtime=0))
    print(len(items), len({lang for record in items.values() for lang in record}), len(raw))


if __name__ == "__main__":
    build(Path(sys.argv[1]))
