import { outlets, communityURL } from "./community.js";
import { broadcastGroups, broadcastLink } from "./broadcast.js";
import { countrySources, providers, browseCountry } from "./global.js";
import { coverage } from "./federation.js";
import { archives } from "./archives.js";
import { esc, link, safe } from "./sources.js";
import { prefs } from "./settings.js";
import { locales } from "./ui-language.js";
import { authorityFor } from "./name-authority.js";
import { worldPlaceFor } from "./world-places.js";
import { fold as nameKey } from "./search-intent.js";

const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي");
const external = (url, label) =>
  `<a target="_blank" rel="noopener noreferrer" href="${esc(safe(url))}">${esc(label)} ↗</a>`;
const kinds = {
  Q2122214: "أرشيف وطني",
  Q22806: "مكتبة وطنية",
  Q166118: "أرشيف",
  Q212805: "مكتبة رقمية",
  Q635985: "بوابة أرشيفات",
  Q1224984: "أرشيف رقمي",
  Q1934883: "أرشيف عسكري",
  Q3621673: "أرشيف تاريخي",
  Q27030941: "أرشيف تخصصي",
  Q27031009: "أرشيف عام",
  Q27032392: "أرشيف إقليمي",
  Q27032435: "أرشيف جامعي",
  Q52341833: "أرشيف حكومي",
  Q81540907: "مكتبة خرائط",
  Q119712417: "أرشيف حكومي",
};
const regions = locales.map(
  (l) => new Intl.DisplayNames([l], { type: "region" }),
);
const ar = regions[locales.indexOf("ar")];
const countriesByCode = new Map();
function countryNames(code) {
  if (!countriesByCode.has(code))
    countriesByCode.set(code, [...new Set(regions.map((r) => r.of(code)))]);
  return countriesByCode.get(code);
}
const gulf = ["AE", "OM", "BH", "KW", "QA", "SA"];

// Resolve just one complete, unquoted name. Never split a mixed filter
// into independently expanded terms or send a query to a remote resolver.
function singleName(text) {
  if (
    text.length < 2 ||
    text.length > 100 ||
    !/^\p{L}[\p{L}\p{M}]*(?:[ '’-]\p{L}[\p{L}\p{M}]*)*$/u.test(text)
  )
    return false;
  const letters = text.replace(/[^\p{L}]/gu, "");
  return ![
    /\p{Script=Latin}/u,
    /\p{Script=Arabic}/u,
    /\p{Script=Cyrillic}/u,
  ].some(
    (script) =>
      script.test(letters) && [...letters].some((c) => !script.test(c)),
  );
}

async function directoryNames(text, signal) {
  // An ambiguous authority entry is an explicit veto, not a failed lookup.
  const record =
    (await authorityFor(text, signal)) ??
    (await worldPlaceFor(
      text,
      document.documentElement.lang.split("-")[0],
      signal,
    ));
  if (!record || record.ambiguous || !(record.entity || record.place)) return;
  const inputKey = nameKey(text);
  const aliases = [];
  for (const name of record.aliases) {
    const key = nameKey(name);
    if (key.length < 2 || key === inputKey) continue;
    // Match one Arabic proclitic as in the page reader (e.g. لبومباي).
    // Keep the word boundaries and never strip letters from the user's term.
    const forms = [key];
    if (/^[ء-ي]{4,}(?: |$)/u.test(key))
      for (const letter of "وفبل") forms.push(letter + key);
    aliases.push({ name, forms: forms.map((form) => " " + form + " ") });
  }
  if (!aliases.length) return;
  const credit = record.entity
    ? external("https://www.wikidata.org/wiki/" + record.entity, "Wikidata")
    : external("https://www.geonames.org/" + record.place + "/", "GeoNames") +
      " · " +
      external("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0");
  return { aliases, credit };
}

function entry(
  [name, url, place, desc, pattern, engine, countries = "", catalogue],
  category,
  id,
) {
  const codes = countries.split(" ").filter((c) => c.length === 2);
  const fields = [name, place, desc, ...codes.flatMap(countryNames)];
  const words = fold([...fields, url, ...codes].join(" "));
  // Additional names must match whole words within one descriptive field.
  // URL fragments and two-letter country codes are not evidence of a name.
  const names = " " + fields.filter(Boolean).map(nameKey).join(" | ") + " ";
  return {
    name,
    url,
    place,
    desc,
    pattern,
    engine,
    codes,
    catalogue,
    category,
    id,
    words,
    names,
  };
}
const featured = archives.map((a) => entry(a, "featured"));
for (const [key, o] of Object.entries(outlets)) {
  if (!key.startsWith("press-")) continue;
  featured.push({
    ...entry(
      [
        o.publisher,
        o.url,
        ar.of(o.country),
        "أخبار المجتمع · " +
          (o.digital
            ? "مصدر إخباري محلي"
            : o.type === "newspaper"
              ? "صحيفة محلية"
              : "مجلة محلية") +
          " · عناوين مختارة وروابط الأخبار الأصلية",
        null,
        "community",
        o.country,
      ],
      "featured",
    ),
    key,
  });
}
const broadcasts = Array.from(broadcastGroups, ([key, g]) => ({
  ...entry(
    [g.name, g.url, g.place, g.info, null, "broadcast", g.code],
    "broadcast",
  ),
  key,
}));
const nations = Array.from(countrySources, ([key, { name, code }]) => {
  const [, url, info] = providers[key.slice(0, 2)];
  return {
    ...entry(
      [name, url, ar.of(code), info, null, "globalDocs", code],
      "countries",
    ),
    key,
  };
});
function card(
  {
    name,
    url,
    place,
    desc,
    pattern,
    engine,
    catalogue,
    id,
    category,
    key,
    codes,
  },
  value,
) {
  const integrated =
    engine && prefs.engines.some((e) => e.kind === engine && e.enabled);
  const live =
    engine === "agda" &&
    prefs.engines.some((e) => e.kind === "gulfText" && e.enabled);
  const tag =
    integrated && engine === "agda"
      ? live
        ? "بحث حي وفهرس ثنائي اللغة"
        : "فهرس محلي ثنائي اللغة"
      : live
        ? "بحث حي"
        : integrated && ["blIndex", "bombay", "partners"].includes(engine)
          ? "بحث مدمج جزئي"
          : integrated && engine === "holdings"
            ? "مقتنيات مفهرسة جزئيًا"
            : engine
              ? integrated
                ? "بحث مدمج"
                : "الدمج غير مفعّل"
              : id
                ? "ويكي بيانات"
                : pattern
                  ? "فهرس خارجي"
                  : "رابط خارجي";
  const target = pattern || url;
  const pin =
    target && category !== "custom"
      ? `<button class="pinArchive" data-source="${esc(target)}" data-label="${esc(name)}">${prefs.engines.some((e) => e.url === target) ? "تعديل الرابط" : "تثبيت الرابط"}</button>`
      : "";
  const code = codes.find((c) => ar.of(c) === place);
  const locationLabel = code
    ? `<span data-region="${esc(code)}">${esc(place)}</span>`
    : `<span>${esc(place)}</span>`;
  return `<section class="archiveCard"><small>${locationLabel} · <span>${tag}</span></small>
 <h3 dir="auto" translate="no">${esc(name)}</h3><p><span>${esc(desc)}</span>${id && url ? ` · <bdi>${esc(new URL(url).hostname)}</bdi>` : ""}</p>
 <div>${key && integrated ? '<a href="' + esc(engine === "broadcast" ? broadcastLink(key, value) : engine === "community" ? communityURL(key, value) : browseCountry(key, value)) + '">' + (value ? "بحث في المجموعة" : "تصفّح المجموعة") + "</a>" : ""}${url ? external(url, "فتح الموقع") : ""}${catalogue ? external(catalogue, "تصفّح الوثائق") : ""}${pattern && value ? external(link({ url: pattern }, value), "بحث في الفهرس") : ""}${id ? external("https://www.wikidata.org/wiki/" + id, "بطاقة المؤسسة") : ""}${pin}</div></section>`;
}
export function setupArchives() {
  const panel = document.querySelector("#archives");
  panel.innerHTML = `<div class="row"><h2>دليل الأرشيفات والمكتبات</h2><a class="directoryLink" href="#indexing">حالة الفهرسة</a><button data-page="الرئيسة">الرئيسة</button></div>
 <p>اختر البلد أو ابحث عن مؤسسة. أدخل موضوعًا لعرض نتائج الأرشيفات المدمجة معًا. يبدأ البحث الموحّد في جميع المصادر الأرشيفية المفعّلة بغض النظر عن تصفية الدليل. لتثبيت رابط ضمن مصادر البحث، اختر «تثبيت الرابط» ثم احفظه في التضبيطات. قد تتطلب الوثائق تسجيلًا أو طلب نسخة.</p>
 <div class="directoryTools">
 <label>تصفية الدليل<input type="search" id="archiveFilter" placeholder="بومباي، مخطوطات، أرشيف عسكري"></label>
 <label>الدولة أو الإقليم<select id="archiveCountry"><option value="">كل البلدان</option><option value="gulf">دول مجلس التعاون الخليجي</option></select></label>
 <label>نوع المصدر<select id="archiveMode"><option value="all">كل المصادر</option><option value="featured">مصادر مختارة</option><option value="integrated">بحث مدمج</option><option value="query">رابط بحث مباشر</option><option value="countries">وثائق الدول في المصادر الدولية</option><option value="national">أرشيفات ومكتبات وطنية</option><option value="broadcast">الإذاعات والتلفزيون</option><option value="direct">مواقع المؤسسات</option><option value="custom">روابطي</option></select></label>
 <form action="./search.html" method="get"><input type="hidden" name="scope" value="records"><label>عبارة البحث في الفهارس<input name="q" required id="archiveTerm" type="search" maxlength="240" placeholder="الشارقة أو الشارجة أو Sharjah أو Sharga"></label><button type="submit">بحث موحّد في الأرشيفات المدمجة</button></form>
 </div><p id="worldStatus"></p>
 <p id="archiveAliases" role="status" hidden></p>
 <div class="row"><strong role="status" id="archiveCount"></strong><button id="newArchive">＋ إضافة رابط</button></div>
 <div id="archiveList"></div><button id="archiveMore">عرض المزيد</button>`;
  const $ = (id) => panel.querySelector("#" + id);
  const filter = $("archiveFilter"),
    term = $("archiveTerm"),
    mode = $("archiveMode"),
    country = $("archiveCountry");
  let world = [],
    limit = 36,
    loading = false;
  let timer, lookup, expansion;
  function scheduleNames() {
    clearTimeout(timer);
    lookup?.abort();
    lookup = undefined;
    expansion = undefined;
    const text = filter.value.trim();
    if (location.hash !== "#archives" || !singleName(text)) return;
    lookup = new AbortController();
    const { signal } = lookup;
    timer = setTimeout(async () => {
      const names = await directoryNames(
        text,
        AbortSignal.any([signal, AbortSignal.timeout(4500)]),
      ).catch(() => undefined);
      if (signal.aborted || text !== filter.value.trim()) return;
      lookup = undefined;
      expansion = names;
      $("archiveList").setAttribute("aria-busy", "false");
      if (names || !$("archiveList").querySelector(".archiveCard")) draw();
    }, 180);
  }
  function draw() {
    const mine = prefs.engines
      .filter((e) => e.kind === "link" && e.enabled)
      .map((e) => {
        const search = e.url.includes("{q}");
        return entry(
          [
            e.name,
            search ? new URL(e.url).origin : e.url,
            "روابطي",
            "رابط مخصص من التضبيطات",
            search ? e.url : null,
          ],
          "custom",
        );
      });
    const words = fold(filter.value.trim()).split(/\s+/);
    const eligible = [
      ...mine,
      ...featured,
      ...broadcasts,
      ...nations,
      ...world,
    ].filter((r) => {
      if (
        country.value &&
        !r.codes.some((c) =>
          country.value === "gulf" ? gulf.includes(c) : c === country.value,
        )
      )
        return false;
      switch (mode.value) {
        case "all":
          return true;
        case "direct":
          return !!r.url;
        case "query":
          return !!r.pattern;
        case "integrated":
          return !!r.engine;
        default:
          return mode.value === r.category;
      }
    });
    const matches = [],
      extra = [],
      used = new Set();
    for (const row of eligible) {
      if (words.every((w) => row.words.includes(w))) {
        matches.push(row);
        continue;
      }
      const alias = expansion?.aliases.find(({ forms }) =>
        forms.some((form) => row.names.includes(form)),
      );
      if (alias) {
        extra.push(row);
        used.add(alias.name);
      }
    }
    matches.push(...extra);
    const note = $("archiveAliases");
    note.hidden = !used.size;
    note.innerHTML = used.size
      ? "<strong>التسميات البديلة</strong> · " +
        [...used].map((name) => `<bdi>${esc(name)}</bdi>`).join(" · ") +
        " · " +
        expansion.credit +
        "<br><small>تشمل المطابقة الأسماء المتاحة. تحقّق من تاريخ استخدام كل تسمية.</small>"
      : "";
    const pending = lookup && !matches.length;
    $("archiveList").setAttribute("aria-busy", String(!!lookup));
    $("archiveCount").textContent = pending
      ? "جارٍ تحديد الموضوع وتسمياته…"
      : `عرض ${Math.min(limit, matches.length)} من ${matches.length} نتيجة`;
    $("archiveList").innerHTML =
      matches
        .slice(0, limit)
        .map((r) => card(r, term.value.trim()))
        .join("") ||
      (pending
        ? ""
        : "<p>لا توجد مصادر مطابقة. جرّب اسم البلد أو موضوعًا آخر.</p>");
    $("archiveMore").hidden = limit >= matches.length;
  }
  $("archiveMore").onclick = () => {
    limit += 36;
    draw();
  };
  panel.oninput = (e) => {
    if (e.target !== term) limit = 36;
    if (e.target === filter) scheduleNames();
    draw();
  };
  async function load() {
    if (world.length || loading) return;
    loading = true;
    $("worldStatus").textContent = "جارٍ تحميل الدليل العالمي…";
    try {
      const { default: rows } = await import("./world.json");
      world = rows.map(([code, kind, name, url, id]) =>
        entry(
          [
            name,
            url,
            ar.of(code),
            kinds[kind] || "أرشيف",
            null,
            coverage.repositories[id] ? "holdings" : null,
            code,
          ],
          ["Q2122214", "Q22806"].includes(kind) ? "national" : "global",
          id,
        ),
      );
      const codes = [
        ...new Set(
          [...featured, ...broadcasts, ...nations, ...world].flatMap(
            (r) => r.codes,
          ),
        ),
      ].sort((a, b) => ar.of(a).localeCompare(ar.of(b), "ar"));
      codes.forEach((c) => country.add(new Option(ar.of(c), c)));
      $("worldStatus").textContent =
        `يغطي الدليل ${codes.length} دولة وإقليمًا. توجد روابط مقتنيات مفهرسة لـ ${Object.keys(coverage.repositories).length} مؤسسة من ويكي بيانات. تضم نتائج ويكي بيانات سجلات تعريفية قد لا يتوفر لها موقع مستقل. قد تتغير الروابط أو تتكرر المؤسسة بمجموعات مختلفة.`;
      draw();
    } catch {
      $("worldStatus").textContent =
        "تعذّر تحميل الدليل العالمي. تظهر المصادر المختارة فقط.";
    } finally {
      loading = false;
    }
  }
  function show() {
    if (location.hash !== "#archives") {
      scheduleNames();
      return;
    }
    term.value =
      document.querySelector("#hero input").value ||
      new URLSearchParams(location.search).get("q") ||
      "";
    filter.value = "";
    scheduleNames();
    mode.value = "all";
    country.value = "";
    limit = 36;
    draw();
    load();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", show);
  show();
}
