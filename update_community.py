"""Collect headings and canonical publisher links, never the article body."""
import datetime as dt
import email.utils
import gzip
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from update_catalogues import pack

RULES = {
    "أفراح ومناسبات": r"العرس الجماعي|عرس جماعي|الأعراس الجماعية|حفل زفاف|الأفراح الجماعية|mass (?:marriage|wedding)|bodas? colectivas?|casamentos? comunitários?|mariages? collectifs?",
    "فعاليات أسرية": r"مبادرات.{0,32}للأسرة|تنمية المجتمع.{0,35}للأسرة|المهرجان الأسري|الملتقى العائلي",
    "تخرج": r"حفل (?:ال)?تخرج|خريجي.{0,20}جامعة|تخريج (?:دفعة|طلبة|طلاب)|graduation ceremony|ceremonia de graduación|remise de diplômes",
    "تكريم": r"تكريم (?:الطلبة|المتفوقين|المتطوعين|الفائزين)|mayoral awards|student.{0,20}winner|élèves.{0,30}récompensés|premios? comunitarios?",
    "أنشطة مدرسية": r"معرض مدرسي|مسابقة مدرسية|الأنشطة المدرسية|school(?:s| pupils)? (?:perform|enjoy|celebrate|brings|host)|school annual day|fête de l.école|festival escolar",
    "دعم خيري وتبرعات": r"حملة (?:لل)?تبرع|معرض خيري|إفطار جماعي|fundraiser|fundraising feast|collecte de fonds|campanha solidária|raccolta fondi",
    "مبادرات مجتمعية وتطوع": r"مبادرة مجتمعية|عمل تطوعي|الحملة التطوعية|مبادرة تطوعية|volunteers? (?:make|making|help|plant|host|join)|community.led conservation|action solidaire|asociaciones vecinales",
    "مهرجانات ومناسبات محلية": r"مهرجان تراثي|مهرجان العائلة|الملتقى الأسري|community day|community choir|city celebrates|community market|winter market|concierto de navidad|concert de noël|marché artisanal|fête de quartier|local parade",
}
# Require a specific local activity, without treating a generic mention of
# a family, country, school or festival as a community story.
RULES.update({
    "أفراح ومناسبات": RULES["أفراح ومناسبات"] + r"|noces d.or|bodas de (?:oro|plata)|golden wedding|ازدواج دسته جمعی|集団結婚式",
    "تخرج": RULES["تخرج"] + r"|students? gradua(?:te|ting) from|graduate[sd] from (?:the )?\w+ school|collation des grades|entrega de diplomas|cerimônia de formatura|Abschlussfeier|afstudeerceremonie|convocation ceremony|卒業式|毕业典礼|畢業典禮|졸업식|lễ tốt nghiệp|lễ trao bằng|समारोह.{0,15}स्नातक|दीक्षांत समारोह|تقریب تقسیم اسناد|majlis graduasi|wisuda mahasiswa|törenle mezun oldu|mezuniyet töreni|выпускной вечер",
    "تكريم": RULES["تكريم"] + r"|homenaje a (?:los )?(?:maestros|voluntarios)|hommage aux bénévoles|(?:honours?|honors?|recognises) (?:outstanding |local )?(?:students|teachers|volunteers)|récompense les meilleurs élèves|تكرّم (?:الطلاب|المتطوعين)|öğrencilere ödül",
    "منح دراسية": r"منحًا دراسية|منح دراسية (?:للطلبة|للطلاب)|طلاب.{1,30}منح دراسية|students?.{0,35}(?:receive|earn|awarded|win).{0,16}scholarship|scholarships? (?:awarded|presented) to|remise de bourses|entrega de becas|uitreiking van studiebeurzen|trao học bổng|beasiswa untuk siswa",
    "أنشطة مدرسية": RULES["أنشطة مدرسية"] + r"|school (?:anniversary|concert|prize.giving)|annual school fair|feria escolar|kermesse (?:de l.école|scolaire)|Schulfest|feest op school|文化祭|学園祭|школьная ярмарка|şenliği okul|festa da escola",
    "دعم خيري وتبرعات": RULES["دعم خيري وتبرعات"] + r"|benefit concert|blood donation (?:drive|camp)|donates .{0,40}to (?:local |the )?(?:school|children|orphanage)|charity (?:bazaar|dinner|concert|run|walk)|food drive|concierto (?:benéfico|solidario|a beneficio)|campaña de donación|colecta solidaria|opération de solidarité|concert caritatif|collecte de sang|campanha de doação|Benefizkonzert|Spendenaktion|kerstpakketten|حملة للتبرع بالدم|bağış kampanyası|慈善义卖|募金活動|रक्तदान शिविर|hiến máu tình nguyện|благотворительн(?:ая ярмарка|ый концерт)",
    "مبادرات مجتمعية وتطوع": RULES["مبادرات مجتمعية وتطوع"] + r"|community clean.?up|volunteers? .{0,18}(?:clean|serve|organise|distribute)|jornada (?:de limpieza|solidaria)|voluntarios (?:de |recogen|entregan)|nettoyage citoyen|journée de bénévolat|mutirão de limpeza|gemeinsame Müllsammelaktion|vrijwilligers (?:helpen|organiseren)|地域清掃|志愿服务活动|봉사활동|gotong royong|सफाई अभियान|волонтёры помогли",
    "مهرجانات ومناسبات محلية": RULES["مهرجانات ومناسبات محلية"] + r"|town celebrates|carnaval de (?:la|los|las|carrozas)|fiestas? patronales|festival (?:de barrio|de danzas|cultural|des arts|folklorique|du village|traditionnel)|fête (?:communale|du village)|marché de noël|Dorffest|Stadtteilfest|buurtfeest|dorpsfeest|festa patronale|festa de bairro|mahalle şenliği|文化祭り|عيد القرية|مهرجان الأسر المنتجة",
})
SKIP = re.compile(r"police|homicide|abuse|arrested|crash|dead|killed|missing|hospital|illness|muerte|crime|murder|violencia|وفاة|قتلى|اعتقال|مصرع|حادث|ضحايا|@", re.I)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def records(raw, origin, source, language, today):
    if len(raw) > 6_000_000 or b'<!DOCTYPE' in raw.upper():
        raise ValueError("Unsupported RSS")
    host = urllib.parse.urlsplit(origin).hostname.removeprefix("www.")
    root = ET.fromstring(raw.lstrip())
    atom = "{http://www.w3.org/2005/Atom}"
    entries = root.findall("./channel/item") or root.findall(atom + "entry") or root.findall("{http://purl.org/rss/1.0/}item")

    if not entries:
        raise ValueError("No RSS entries")
    for element in entries:
        def field(name):
            return next((child.text.strip() for child in element
                         if child.tag.split("}")[-1] == name and child.text and child.text.strip()), "")
        title = ' '.join(html.unescape(field("title")).split())
        if not 5 <= len(title) <= 240 or SKIP.search(title):
            continue
        topic = next((t for t, pattern in RULES.items() if re.search(pattern, title, re.I)), None)
        if not topic:
            continue
        try:
            stamp = field("pubDate") or field("published") or field("date")
            date = (dt.date.fromisoformat(stamp[:10]) if re.match(r"^\d{4}-\d\d-\d\d", stamp)
                    else email.utils.parsedate_to_datetime(stamp).date())
            link = field("link") or next((a.get("href") for a in element.findall(atom + "link")
                                           if a.get("rel", "alternate") == "alternate" and a.get("href")), "")
            if any(c.isspace() or c == chr(92) for c in link):
                continue
            u = urllib.parse.urlsplit(link)
            if (u.scheme != "https" or u.username or u.password or u.port or not u.hostname
                    or u.hostname.removeprefix("www.") != host or date > today
                    or (len(u.path) < 3 and not (u.path == "/" and re.fullmatch(r"p=\d+", u.query)))):
                continue
        except (ValueError, TypeError, OverflowError):
            continue
        query = urllib.parse.urlencode([(k, v) for k, v in urllib.parse.parse_qsl(u.query)
                                      if not k.startswith("utm_") and k != "fbclid"])
        url = u._replace(query=query, fragment="").geturl()
        yield dict(source=source, title=title, topic=topic, date=date.isoformat(),
                   language=language, url=url)


def society_section(raw, source, today):
    # Join each displayed headline only to its own dated article path.
    text = raw.decode("utf-8").replace(r'\"', '"')
    dates = dict(re.findall(r'"permalink":"(news/uae/society/\d+)".{0,530}?"max_publish_time":"(\d{4}-\d{2}-\d{2})T', text))
    links = re.findall(r'<a href="/(news/uae/society/\d+)"[^>]*>([^<]+)</a>', text)
    if not dates or not links:
        raise ValueError("No section metadata")
    for path, heading in links:
        title = ' '.join(html.unescape(heading).split())
        topic = next((key for key, rule in RULES.items() if re.search(rule, title)), None)
        if path not in dates or not topic or SKIP.search(title) or not 5 <= len(title) <= 240:
            continue
        date = dt.date.fromisoformat(dates[path])
        if date <= today:
            yield dict(source=source, title=title, topic=topic, language="ara",
                       date=date.isoformat(), url="https://www.albayan.ae/" + path)


def poll(job, retry=True):
    key, outlet, feed, language, today = job
    try:
        req = urllib.request.Request(feed, headers={"User-Agent": "eArchive/1.0 (+https://github.com/eisaShamsi/eArchive)"})
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=12) as response:
            raw = response.read(6_000_001)
        if feed == outlet.get("section") and key == "press-albayan-ae":
            return list(society_section(raw, key, today))
        return list(records(raw, outlet["url"], key, language, today))
    except Exception as exc:
        if retry:
            time.sleep(2)
            return poll(job, retry=False)
        print("Feed unavailable", key, type(exc).__name__)
        return None


def refresh(out):
    path = out / "community.bin"
    snapshot = json.loads(gzip.decompress(path.read_bytes())) if path.exists() else {}
    now = dt.datetime.now(dt.timezone.utc)
    data = json.loads(Path("community.json").read_text())
    languages = {a["source"]: a["language"] for a in data["items"]}
    known = {a["url"] for a in data["items"]}
    jobs = [(key, o, o[f], languages[key], now.date()) for key, o in data["outlets"].items()
            for f in ("feed", "extraFeed", "section") if f in o]
    # Refresh new outlets on the first run after publication. A failed feed
    # is reported separately, without resetting its last successful read.
    if (snapshot.get("checked") and all(j[0] in snapshot.get("sources", {}) for j in jobs)
            and now - dt.datetime.fromisoformat(snapshot["checked"]) < dt.timedelta(hours=6)):
        return
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(poll, jobs))
    ok = sum(r is not None for r in results)
    if not ok:
        raise ValueError("No feeds available, retained the published snapshot")
    current = {a["url"]: a for a in snapshot.get("items", []) if a["url"] not in known}
    stamp = now.isoformat(timespec="seconds")
    sources = {}
    for (source, *_), batch in zip(jobs, results):
        previous = snapshot.get("sources", {}).get(source, {})
        status = sources.setdefault(source, dict(ok=False, lastSuccess=previous.get("lastSuccess")))
        if batch is not None:
            status.update(ok=True, lastSuccess=stamp)
        for item in batch or []:
            if item["url"] not in known:
                current[item["url"]] = item
    print("Community feeds read", ok, "/", len(jobs), "additional headlines", len(current))
    pack(path, dict(checked=stamp, feeds=ok, sources=sources, items=list(current.values())))


if __name__ == "__main__":
    refresh(Path(sys.argv[1]))
