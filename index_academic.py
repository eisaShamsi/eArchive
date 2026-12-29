"""Build the CC0 ROR education directory from the official v2 release (offline ZIP optional)."""
import csv
import gzip
import hashlib
import io
import json
import re
import sys
import unicodedata
import zipfile
from collections import Counter
from pathlib import Path
from urllib.request import urlopen

RELEASE = 'v2.17-2026-12-14-ror-data'
URL = f'https://raw.githubusercontent.com/ror-community/ror-data/main/{RELEASE}.zip'
SHA256 = '7811484f69ecc2db94d1ecf2f74a7a6e82d0103722295c36094cda9c996392e8'

# Discovery hints only. Use current labels (not previous names, acronyms or URLs).
# The source classifies organizations by type, not by academic discipline.
SECTORS = {
    "defense": r"defen[cs]e|defensa|defesa|verteidigung|difesa|الدفاع|دفاع|обороны",
    "military": r"militar\w*|militaire\w*|army|armed forces|war college|naval|navy|air force|air corps|bundeswehr|west point military|العسكري\w*|الحربي\w*|القوات المسلحة|военн\w*",
    "security": r"police|policia|polizei|public safety|security|gendarmerie|seguridad|securite|seguranca|criminology|forensic sciences|الشرطة|العلوم الامنية|الامن\w*|شرطة|الشرطية",
    "economics": r"econom\w*|business|finance|financial|banking|accountancy|commerce|management|wirtschaft\w*|negocios|comercio|الاقتصاد\w*|المصرفية|المالية|التجارة|ادارة الاعمال|экономическ\w*",
    "government": r"government|governance|public (?:policy|affairs|administration)|political (?:studies|sciences?)|administration publique|السياسات العامة|الحكومية|الحكومة|الادارة العامة|العلوم السياسية",
    "law": r"law|legal|judicial|justice|jurisprudence|droit|derecho|direito|القانون\w*|القضا\w*|الحقوق",
    "technology": r"technology|technolog\w*|computer\w*|computing|informatics|polytech\w*|tecnolog\w*|informatica|التكنولوجيا|التقنية|للتقنية|الحاسوب|الذكاء الاصطناعي",
    "diplomacy": r"diploma(?:cy|tic\w*)|international (?:relations|affairs|studies)|relations internationales|الدبلوماس\w*|العلاقات الدولية",
    "transport": r"transport\w*|aviation|railways?|railroad|maritime|aeronautic\w*|nautical|navigation|الطيران|البحرية|النقل",
    "education": r"teacher\w*|education(?:al)? sciences|of education|teacher training|pedagog\w*|ecole normale|educacion|معلمين|المعلمين|التربية|التربوية",
    "health": r"health|medic\w*|dent(?:al|istry)|nursing|pharmac\w*|surgery|biomedic\w*|public health|clinical|hospital|sante|salud|saude|الطب\w*|الصحة|الصحية|الصيدلة|التمريض|مستشفي|медицинск\w*",
    "history": r"histor(?:y|ical|ia|ie)|heritage|archaeolog\w*|archival|histoire|patrimoine|التاريخ\w*|التراث|الاثار",
    "science": r"(?:natural|earth|physical|biological|mathematical|life|marine) sciences?|of science and technology|physics|biology|astronomy|chemistry|mathematics|الفيزياء|الكيمياء|الرياضيات|العلوم الطبيعية",
    "environment": r"environment\w*|ecolog\w*|climate|forestry|water resources|sustainability|البيئ\w*|المناخ|الغابات",
    "media": r"journalism|mass communication\w*|communication studies|media|periodismo|الاعلام\w*|الصحافة",
    "social": r"social|humanities|psychology|sociology|anthropology|human sciences|sciences humaines|الاجتماع\w*|علم النفس|الانسانية",
    "engineering": r"engineering|teknik|ingenier\w*|ingenieur\w*|architecture|الهندس\w*|العمارة",
    "energy": r"energy|petroleum|oil and gas|power engineering|mining|الطاقة|البترول|النفط|التعدين",
    "arts": r"arts?|music\w*|design|theatre|theater|creative arts|drama|cinema|film|dance|conservator\w*|الفنون|الموسيقي|المسرح|السينما|التصميم",
    "agriculture": r"agricultur\w*|agronom\w*|veterinar\w*|fisheries|horticulture|food science|الزراع\w*|البيطر\w*|الاغذية",
    "religion": r"theolog\w*|religio\w*|divinity|islamic studies|seminary|quran\w*|sharia\w*|لاهوت|الشريعة|الدراسات الاسلامية|القران",
    "sports": r"sport\w*|physical education|kinesthesiology|الرياضة|الرياضية",
    "languages": r"linguistics|languages?|literature|philolog\w*|translation|interpretation|اللغات|الاداب|الترجمة",
    "tourism": r"tourism|hospitality|hotel management|السياحة|الفنادق",
}
patterns = {code: re.compile(r'\b(?:' + regex + r')\b') for code, regex in SECTORS.items()}


def sector_hints(labels):
    text = unicodedata.normalize('NFD', ' | '.join(labels).casefold())
    text = ''.join(c for c in text if unicodedata.category(c) != 'Mn').replace('ى', 'ي')
    return [code for code, pattern in patterns.items() if pattern.search(text)]


def names(row, kind):
    for part in row['names.types.' + kind].split('; '):
        lang, _, name = part.partition(': ')
        if name.strip():
            yield lang, name.strip()


def build(data):
    if hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError("Unexpected ROR release. Check version and checksum.")
    output = []
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        with archive.open(RELEASE + '.csv') as csvfile:
            for row in csv.DictReader(io.TextIOWrapper(csvfile, encoding='utf-8')):
                if 'education' not in row['types'].split('; ') or row['status'] not in {'active', 'inactive'}:
                    continue
                code = row['locations.geonames_details.country_code']
                key = row['id'].removeprefix('https://ror.org/')
                if not re.fullmatch('[A-Z]{2}', code) or not re.fullmatch('0[a-z0-9]{6}[0-9]{2}', key):
                    raise ValueError(row['id'])
                labels = list(names(row, 'label'))
                display = row['names.types.ror_display']
                hints = sector_hints({display, *(name for _, name in labels)})
                variants = dict(labels)
                aliases = dict.fromkeys(name for _, name in labels + list(names(row,'acronym')) + list(names(row,'alias')))
                aliases.pop(display, None)
                aliases.pop(variants.get('ar'), None)
                output.append([key, code, display, variants.get('ar',''), list(aliases), hints,
                               int(row['established'] or 0), row['status'] == 'inactive'])
    if len(output) < 30000 or len({r[0] for r in output}) != len(output):
        raise ValueError("Incomplete or duplicate organization records")
    print(len(output), len({r[1] for r in output}), Counter(s for r in output for s in r[5]))
    return {'release': RELEASE, 'rows': sorted(output)}


if __name__ == '__main__':
    raw = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urlopen(URL, timeout=120).read()
    encoded = json.dumps(build(raw), separators=(',', ':'), ensure_ascii=False).encode()
    Path('public/indices/academic.bin').write_bytes(gzip.compress(encoded, mtime=0))
