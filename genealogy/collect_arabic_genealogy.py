"""Rebuild the reviewed Arabic genealogy selection from Internet Archive.
Only request catalogue metadata for these identifiers. Recheck any title,
language or source changes against the previous output before publication.
The country of the holding service is not the location covered by a work.
"""

from pathlib import Path
from urllib.parse import urlencode
import json
import re
import subprocess
import unicodedata

# Reviewed public records. Studies of registers belong to history.
GROUPS = {
    "chart": """
        1_20230916_20230916_1626 20200102_20200102_0526 20200516_20200516_0301
        20211018_20211018_0620 20221223_20221223_0140 20221223_20221223_0354
        20230609_20230609_2008 20230701_1749 20240207_20240207_1319
        20240317_20240317_0451 20240403_20240403_1628 20240503_20240503_0416
        20240608_20240608_0941 20250701_20250701_2349 20250705_20250705_1755
        20251006_20251006_1402 binder-1_20240825 fstfamily.blogspot.com_201803
        genealogical-tree-of-sheikh-gazi-alqasmi-descendants ibadinet-b01587 khalidalabbass_gmail_2654_201810
        olomnasb_ymail_20170720 olomnasb_ymail_20180624_0738 olomnasb_ymail_20180820
        olomnasb_ymail_3_201901 tree_arabic 20230929_20230929_1222
        20240406_20240406_0724 2025_20250726 olomnasb_ymail_20170317
    """.split(),
    "register": """
        182-1446_202407 20250203_20250203_1906 AAskZad-1245095
        AAskZad-1245096
    """.split(),
    "history": """
        000045 000149_201802 01-32796_202512
        01651-pdf-1948 0181p.d.f171 1_20230523_20230523_0701
        20200221_20200221_2109 20200816_20200816_0751 20210507_20210507_0650
        20210825_20210825_2201 20220131_20220131_1130 20220604_20220604_1204
        20220713_20220713_2326 20220718_20220718_0957 20220808_20220808_0405
        20220903_20220903_1200 20230406_20230406_1324 20230427_20230427_1629
        20230507_20230507_1010 20231011_20231011_0819 20240920_20240920_2215
        20250524_20250524_1300 2_20230514_20230514 ALOQUAB_GMAIL
        azm101010_gmail_20180422_1603 azm101010_gmail_20180424_1336 elshandawily15322
        hasanfst_202104 history00066 kbylh_gnayh2
        KitabAnsabAlArab makhtotateanssab2 menhagmuslim-book-26334-0e852aad05eb
        nasbq1 olomnasb_ymail_20160318 olomnasb_ymail_20160830_1541
        olomnasb_ymail_20160910_0130 olomnasb_ymail_201610 olomnasb_ymail_20170803_2105
        olomnasb_ymail_20180516_0728 olomnasb_ymail_2_201611 tahirkhan576-504
        0_20240124_20240124_2005 1_20261003_20261003_1141 20210107_20210107_1120
        20210202_20210202_1943..misarh 20210317_20210317_2328 20210924_20210924_2152
        20220801_20220801_1238 20221118_20221118_0706 20221118_20221118_0812
        20230427_20230427_1511 20240116_20240116_1231 20240203_20240203_1114
        20240326_20240326_2303 20240503_20240503_0056 20240517_20240517_2149
        20240606_20240606_0708 20250208_20250208_2334 20250727_20250727_2247
        20251019_20251019_1820 20260330_20260330_1231 20260330_20260330_1233
        azm101010_gmail_20180422_1612 ibadinet2-b02291 library-elhamma-6152021
        olomnasb_ymail_20160309_0729 olomnasb_ymail_20170130_1005 olomnasb_ymail_20180628_2254
        20230104_20230104_1809 20240108_20240108_2107 20250704_20250704_1242
        20250722_20250722_1611 banyyas_manaseer olomnasb_ymail_20160421_1934
        olomnasb_ymail_20170514_1945 20201101_20201101_0830 20220630_20220630_2044
        20230810_20230810_1451 20231102_20231102_1556 20240812_20240812_1250
        20250505_20250505_1943 elshandawily9988 segelatalmahakimalshareia
    """.split(),
}
CREATOR = set("""
    20200516_20200516_0301 20240317_20240317_0451 ibadinet-b01587 olomnasb_ymail_3_201901
    tree_arabic 1_20230523_20230523_0701 20200221_20200221_2109 20210507_20210507_0650
    20210825_20210825_2201 20220131_20220131_1130 20220718_20220718_0957 20220808_20220808_0405
    2_20230514_20230514 elshandawily15322 tahirkhan576-504 20220801_20220801_1238
    20221118_20221118_0812 20250208_20250208_2334 ibadinet2-b02291 olomnasb_ymail_20170130_1005
""".split())
SUBJECT = set("""
    20230701_1749 20240317_20240317_0451 20250524_20250524_1300 2_20230514_20230514
    20201101_20201101_0830 20220630_20220630_2044 20230810_20230810_1451 20250203_20250203_1906
    20250505_20250505_1943 20250722_20250722_1611 banyyas_manaseer
""".split())

def clean(value):
    if isinstance(value, list):
        return " · ".join(map(clean, value))
    return " ".join(unicodedata.normalize("NFC", re.sub(
        r"[\u200e\u200f\u202a-\u202e\u2066-\u2069]", "", str(value or ""))).split())


def retrieve(ids):
    query = "mediatype:texts AND (" + " OR ".join(
        'identifier:"' + ident + '"' for ident in ids) + ")"
    url = "https://archive.org/advancedsearch.php?" + urlencode(dict(
        q=query, fl="identifier,title,creator,year,language,subject", rows=len(ids),
        sort="identifier asc", output="json"))
    raw = subprocess.check_output([
        "curl", "-fsSL", "--compressed", "--retry", "2", "--max-time", "40",
        "--max-filesize", "1000000",
        "-A", "eArchive/1.0 (https://github.com/eisaShamsi/eArchive)", url,
    ])
    rows = {r["identifier"]: r for r in json.loads(raw)["response"]["docs"]}
    if set(rows) != set(ids):
        raise ValueError("Changed or missing record identifiers: " + str(set(ids) ^ set(rows)))
    return rows


def collect():
    ids = [i for group in GROUPS.values() for i in group]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate identifier")
    rows = {}
    for pos in range(0, len(ids), 28):
        rows.update(retrieve(ids[pos:pos + 28]))
    result = []
    for kind, group in GROUPS.items():
        for key in group:
            row = rows[key]
            if clean(row.get("language")).lower() not in ("arabic", "ara", "ar", ""):
                raise ValueError("Check language of " + key)
            title = clean(row["title"])
            title = re.sub(r"^(?:0[0-9]+\.? |Book )", "", title)
            title = re.sub(r"^كتاب Pdf ", "", title)
            title = re.sub(r" P\.d\.f كتاب 171$", "", title)
            if not re.search("[ء-ي]", title) or "<" in title:
                raise ValueError("Check title of " + key)
            tags = clean(row.get("subject")) if key in SUBJECT else ""
            result.append(dict(
                title=title, url="https://archive.org/details/" + key, reference=key,
                year=clean(row.get("year")), description=tags, source="Internet Archive",
                country="US", language="ara", type=kind,
                author=clean(row.get("creator")) if key in CREATOR else "",
            ))
    return result


if __name__ == "__main__":
    output = Path(__file__).with_name("arabic.json")
    output.write_text(json.dumps(collect(), ensure_ascii=False, indent=2) + "\n",
                      encoding="utf-8")
