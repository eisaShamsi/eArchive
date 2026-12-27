"""Build lazy search shards from GeoNames, licensed under CC BY 4.0.

Download allCountries.zip, countryInfo.txt, cities15000.zip and alternateNamesV2.zip
from https://download.geonames.org/export/dump/ to a directory outside the repo.
Run python3 index_world_places.py /path/to/downloads. Use a matching snapshot
of all four files. No API key or service is needed to look up the resulting names.
"""
import argparse
import gzip
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

SHARDS = 128
DEST = Path("public/indices/world-places")
# Keep native and historical spellings, and a range of archive languages.
LANGS = "en ar fr de es pt ru fa tr zh ja hi it nl he ur ko el id bn sv pl vi hu ta ms sw th uk cs la".split()
BIDI = re.compile("[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]")
TRANSLATE = str.maketrans("ىة٠١٢٣٤٥٦٧٨٩", "يه0123456789")
ARCHIVE_FORMS = {b"745044": "Stamboul", b"1227603": "Ceylon"}
BAD = re.compile('[<>{}|,،;\t\n\r"\\\\/:]|^[A-Z]{2,3}$|^Q[0-9]+$')


def fold(text):
    """Mirror search-intent.js fold, including Arabic letter variants."""
    value = unicodedata.normalize("NFKD", BIDI.sub("", text)).lower().translate(TRANSLATE)
    return " ".join("".join(
        ch if ch.isalnum() else " " for ch in value
        if ch != "ـ" and not unicodedata.category(ch).startswith("M")
    ).split())


def shard(name):
    index = 0
    for ch in name:
        index = (index * 31 + ord(ch)) % SHARDS
    return index


def clean(name):
    name = " ".join(BIDI.sub("", name).split())
    if not name or len(name) > 100 or BAD.search(name):
        return ""
    # Short abbreviations produce many false positives in document text.
    if not any(ch.isalpha() for ch in name):
        return ""
    if len(name) < 2 or (len(name) < 3 and not re.search("[\u3400-\u9fff\uac00-\ud7af]", name)):
        return ""
    return name


def candidates(source, ids):
    with ZipFile(source / "allCountries.zip") as archive, archive.open("allCountries.txt") as stream:
        for row in stream:
            fields = row.split(b"\t")
            gid, names, group, kind = fields[0], fields[3], fields[6], fields[7]
            # Consider non-city features with a substantial name inventory or
            # names in the Arabic script. Filter on actual language tags later.
            if gid in ids or (group != b"P" and (
                    kind in (b"ADM1", b"PCLH", b"ADMDH") or names.count(b",") >= 12
                    or b"\xd8" in names or b"\xd9" in names)):
                yield gid, fields[1].decode(), kind.decode(), fields[8].decode()


def alternates(source, ids):
    with ZipFile(source / "alternateNamesV2.zip") as archive, archive.open("alternateNamesV2.txt") as stream:
        for row in stream:
            if row.split(b"\t", 2)[1] in ids:
                yield row


def languages(source):
    countries, native = {}, {}
    for row in (source / "countryInfo.txt").read_text(encoding="utf8").splitlines():
        if not row or row.startswith("#"):
            continue
        fields = row.split("\t")
        countries[fields[16].encode()] = fields[0]
        native[fields[0]] = [tag.split("-")[0] for tag in fields[15].split(",") if tag][:4]
    return countries, native


def build(source):
    countries, native = languages(source)
    with ZipFile(source / "cities15000.zip") as archive, archive.open("cities15000.txt") as stream:
        cities = {row.partition(b"\t")[0] for row in stream}
    core = cities.union(countries)
    info = {gid: (name, kind, cc) for gid, name, kind, cc in candidates(source, core)}
    names = defaultdict(list)
    for row in alternates(source, info):
        _, gid, lang, name, pref, short, colloquial, historic, *_ = row.rstrip(b"\n").split(b"\t")
        # Some preferred names are also marked "short" (e.g. Iran).
        # Unlabelled country aliases include older exonyms such as Ceylon.
        if colloquial or (short and not pref) or not (
                (len(lang) == 2 and lang.isalpha()) or (historic and len(lang) in (0, 3))
                or (not lang and gid in countries)):
            continue
        name = clean(name.decode())
        if name:
            names[gid].append((lang.decode(), name, bool(pref), bool(historic)))
    rows, owners = {}, {}
    for gid in sorted(info):
        name, kind, cc = info[gid]
        entries = names.pop(gid, [])
        if not entries:
            continue
        local = native.get(cc, [])
        priority = LANGS[:2] + local + LANGS[2:]
        allowed = set(priority)
        labels, extra, old, unlabelled = {}, [], [], []
        entries.sort(key=lambda e: (not e[2], len(e[1])))
        for lang, term, _, historic in entries:
            if historic:
                old.append((lang, term))
            elif not lang:
                if len(term) > 3:
                    unlabelled.append(term)
            elif lang in allowed or gid in countries:
                if lang not in labels:
                    labels[lang] = term
                elif lang in ("ar", "en"):
                    extra.append(term)
        if gid not in core and not (old or ("ar" in labels and "en" in labels) or
                                    len(labels) >= 6 or kind in ("ADM1", "PCLH", "ADMDH")):
            continue
        if not labels and not old:
            continue
        labels = {code: labels[code] for code in dict.fromkeys(priority + sorted(labels)) if code in labels}
        # Untagged Latin spellings are common in older sources. Rank them
        # after English and Arabic and before other language-specific forms.
        # These editorial tie-breaks only reorder forms present in the dump.
        archive_priority = ["en", "ar", "", *priority[2:]]
        old.sort(key=lambda pair: (
            archive_priority.index(pair[0]) if pair[0] in archive_priority else len(archive_priority),
            pair[1] != ARCHIVE_FORMS.get(gid),
        ))
        unlabelled.sort(key=lambda term: term != ARCHIVE_FORMS.get(gid))
        forms, historical = {}, {}
        first = unlabelled[:1] if gid in ARCHIVE_FORMS else []
        for term in [*first, clean(name), *labels.values(), *extra[:6], *unlabelled]:
            if term:
                forms.setdefault(fold(term), term)
        for _, term in old:
            historical.setdefault(fold(term), term)
        keys = {key for key in forms.keys() | historical.keys() if len(key) >= 2}
        if len(keys) < 2:
            continue
        identifier = int(gid)
        # Do not guess which of two identically named places was intended.
        for key in keys:
            if owners.setdefault(key, identifier) != identifier:
                owners[key] = None
        rows[identifier] = [cc, labels, list(historical.values()), [
            term for term in forms.values() if term not in labels.values()
        ]]
    return rows, owners, countries, cities


def write(rows, owners, countries, cities, snapshot=None):
    DEST.mkdir(parents=True, exist_ok=True)
    keys = [{} for _ in range(SHARDS)]
    values = [{} for _ in range(SHARDS)]
    for key, gid in sorted(owners.items()):
        if gid is not None:
            keys[shard(key)][key] = gid
    for gid, row in rows.items():
        values[gid % SHARDS][gid] = row
    for prefix, data in (("names", keys), ("places", values)):
        for i, part in enumerate(data):
            encoded = json.dumps(part, ensure_ascii=False, separators=(",", ":")).encode()
            (DEST / f"{prefix}-{i}.bin").write_bytes(gzip.compress(encoded, compresslevel=6, mtime=0))
    stats = {
        "source": "GeoNames",
        "snapshot": snapshot,
        "url": "https://download.geonames.org/export/dump/",
        "license": "https://creativecommons.org/licenses/by/4.0/",
        "changes": "Selected multilingual place names, normalized lookup keys and historical flags",
        "places": len(rows),
        "countriesAndTerritories": sorted(cc for gid, cc in countries.items() if int(gid) in rows),
        "cities": sum(int(gid) in rows for gid in cities),
        "arabicLabels": sum('ar' in row[1] for row in rows.values()),
        "historicalNames": sum(len(row[2]) for row in rows.values()),
        "placesWithHistory": sum(bool(row[2]) for row in rows.values()),
        "unambiguousKeys": sum(map(len, keys)),
        "ambiguousKeys": sum(v is None for v in owners.values()),
        "labelLanguages": sorted({lang for row in rows.values() for lang in row[1]}),
    }
    (DEST / "about.json").write_text(json.dumps(stats, indent=2) + "\n", encoding="utf8")
    print({k: len(v) if isinstance(v, list) else v for k, v in stats.items()})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    directory = parser.parse_args().source
    with ZipFile(directory / "alternateNamesV2.zip") as archive:
        snapshot = "%04d-%02d-%02d" % archive.getinfo("alternateNamesV2.txt").date_time[:3]
    write(*build(directory), snapshot=snapshot)
