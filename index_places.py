"""Build the offline UAE name authority from GeoNames' AE.txt (CC BY 4.0).

Download https://download.geonames.org/export/dump/AE.zip and pass the
extracted AE.txt as the only argument. Keep provenance for local additions
separate from the names in the source.
"""
import json
import sys
import unicodedata
from pathlib import Path


def key(name):
    return "".join(c for c in unicodedata.normalize("NFKD", name.lower()) if c.isalnum())


def build(path):
    records = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        row = line.split("\t")
        if len(row) != 19 or row[8] != "AE" or not row[0].isdigit() or row[0] in records:
            raise ValueError("Invalid or duplicate UAE place identifier")
        names = {}
        for name in [row[1], *row[3].split(","), row[2]]:
            if 0 < len(name) <= 100 and not any(c in name for c in "<>|"):
                names.setdefault(key(name), name)
        if not names:
            continue
        records[row[0]] = list(names.values())
    return records


if __name__ == "__main__":
    places = build(Path(sys.argv[1]))
    if "Khawr al Madfaq" not in places["291587"]:
        raise ValueError("Unexpected GeoNames data")
    Path("places-ae.json").write_text("{\n" + ",\n".join(
        f'  "{k}": ' + json.dumps(v, ensure_ascii=False) for k, v in sorted(places.items())
    ) + "\n}\n", encoding="utf-8")
    print(len(places), "UAE entries")
