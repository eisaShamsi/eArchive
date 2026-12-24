"""Build an offline directory from CC0 Wikidata statements. Run manually with Python 3."""
import json, re, sys
from pathlib import Path
from urllib.parse import urlsplit, quote
from urllib.request import Request, urlopen

groups = {
    "national": ["Q2122214", "Q22806"],
    "more": ["Q635985","Q1224984","Q1934883","Q3621673","Q27030941","Q27031009",
             "Q27032392","Q27032435","Q52341833","Q81540907","Q119712417"],
    "Q212805": ["Q212805"],
    "Q166118": ["Q166118"],
}

def rows(key, query):
    if len(sys.argv)>1:
        raw = (Path(sys.argv[1])/key).read_bytes()
    else:
        req = Request("https://query.wikidata.org/sparql?format=json&query="+quote(query),
                      headers={"User-Agent":"eArchive/1.0 (https://github.com/eisaShamsi/eArchive)"})
        with urlopen(req,timeout=90) as r:
            raw=r.read()
    return [{k:v["value"].removeprefix("http://www.wikidata.org/entity/") for k,v in row.items()}
            for row in json.loads(raw)["results"]["bindings"]]

def link(value):
    try:
        parsed = urlsplit(value)
        host = parsed.hostname or ""
        if (parsed.scheme != "https" or parsed.username or parsed.password or parsed.port
            or not re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}",host)
            or host.endswith((".local",".internal",".example",".localhost"))
            or re.search(r"[\s\\<>]",value)):
            return ""
        return value
    except ValueError:
        return ""

countries={r["c"]:r["iso"] for r in rows("countries",'SELECT ?c ?iso WHERE { ?c wdt:P297 ?iso }')}
countries["Q55"]="NL"
codes={r["alpha_2"] for r in json.load(open("/usr/share/iso-codes/json/iso_3166-1.json"))["3166-1"]}
records={}
for group, kinds in groups.items():
    site="?a wdt:P856 ?url ."
    if group=="national":
        site="OPTIONAL {"+site+"}"
    q="""SELECT ?a ?country ?url ?aLabel ?kind WHERE {
        VALUES ?kind { %s } ?a wdt:P31 ?kind ; wdt:P17 ?country .
        %s SERVICE wikibase:label { bd:serviceParam wikibase:language "en,ar,fr,es,it,de,ru,pt,ja,zh" . }
    }"""%(" ".join("wd:"+k for k in kinds),site)
    items=rows(group,q)
    if not items:
        raise ValueError(group)
    for row in items:
        country=countries.get(row["country"])
        name=row["aLabel"].strip()
        ident=row["a"]
        url=link(row.get("url",""))
        if (country not in codes or not re.fullmatch(r"Q\d+",ident) or re.fullmatch(r"Q\d+",name)
            or not name or (not url and group!="national")):
            continue
        item=[country,row.get("kind",kinds[0]),name,url,ident]
        old=records.get(ident)
        if not old or (url and (not old[3] or len(url)<len(old[3]))):
            records[ident]=item

result=sorted(records.values(),key=lambda a:(not a[3],a[1] not in groups["national"],a[0],a[2]))
if len(result)<1000:
    raise ValueError("Incomplete directory")
Path("world.json").write_text("[\n"+",\n".join(json.dumps(x,ensure_ascii=False) for x in result)+"\n]\n")
print(len(result),sum(bool(x[3]) for x in result),len(set(x[0] for x in result)))
