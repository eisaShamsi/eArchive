import catalogue from "./community.json" with { type: "json" };
import { matches } from "./advanced.js";
import { fold } from "./search-intent.js";

export const outlets = catalogue.outlets;
const regions = new Intl.DisplayNames(["ar"], { type: "region" });
const english = new Intl.DisplayNames(["en"], { type: "region" });
const feedURL =
  "https://raw.githubusercontent.com/eisaShamsi/eArchive/text-index/community.bin";
const topics = [
  "أعراس عرس أفراح زواج زفاف خطوبة عرسان عريس wedding weddings casamento casamentos enlaces bodas",
  "تخرج تخريج خريجين خريجي خريجات خريجون graduation graduates graduación diplomation",
  "منح منحة بعثات scholarship scholarships bourses becas",
  "تكافل تضامن solidaria solidarité solidariedade",
  "متبرعين متبرعون donors",
  "مدارس مدرسية مدرسة مدرسي تعليم تلاميذ school schools",
  "تكريم جوائز جائزة مكرمين awards award homenaje",
  "تطوع متطوعين تطوعية متطوعون volunteers volunteering",
  "عزاء وفاة وفيات وفياتهم نعي جنازة funeral funerals obituary",
  "فعاليات مهرجان مهرجانات احتفالات أعياد مناسبات أنشطة festival festivals",
  "تبرعات تبرع خيري خيرية fundraising charity donations donation caridad beneficencia",
];
const token = (word) => word.replace(/^(?:وال|بال|ال)(?=[ء-ي]{3})/u, "");
const variants = new Map();
for (const text of topics) {
  const tokens = fold(text).split(" ");
  for (const t of tokens) variants.set(t, tokens);
}
export function communityURL(id, value = "") {
  return (
    "./search.html?" +
    new URLSearchParams({
      scope: "community",
      archives: id,
      q: value.trim() || "أخبار المجتمع",
    })
  );
}
let fresh;
export async function pressItems(signal) {
  if (fresh && Date.now() - fresh.at < 900000) return fresh;
  const items = new Map(catalogue.items.map((a) => [a.url, a]));
  try {
    const r = await fetch(feedURL, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(4000)])
        : AbortSignal.timeout(4000),
    });
    if (!r.ok) throw Error();
    const data = await new Response(
      r.body.pipeThrough(new DecompressionStream("gzip")),
    ).json();
    for (const a of data.items) {
      const outlet = outlets[a.source];
      if (
        !outlet ||
        items.has(a.url) ||
        !a.title ||
        !a.topic ||
        !/^\d{4}-\d{2}-\d{2}$/.test(a.date)
      )
        continue;
      const url = new URL(a.url);
      if (
        !url.port &&
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        url.hostname.replace(/^www\./, "") ===
          new URL(outlet.url).hostname.replace(/^www\./, "")
      )
        items.set(a.url, {
          source: a.source,
          title: a.title,
          topic: a.topic,
          date: a.date,
          url: a.url,
          language: a.language,
          automatic: true,
        });
    }
    fresh = {
      items: [...items.values()],
      at: Date.now(),
      checked: data.checked,
      sources: data.sources,
    };
    return fresh;
  } catch (e) {
    if (signal?.aborted) throw e;
    return fresh || { items: catalogue.items };
  }
}
export function pressMatches(items, query, options) {
  const phrase = fold(query).replace(/^اخبار المجتمع(?: |$)/, "");
  const parts = phrase
    .split(" ")
    .filter((w) => w && !["في", "عن", "من"].includes(w))
    .map(token);
  if (
    !parts.length &&
    options.scope !== "community" &&
    !/^اخبار المجتمع/.test(fold(query))
  )
    return [];
  const rows = [];
  for (const a of items) {
    const o = outlets[a.source];
    if (
      !o ||
      (options.allowed && !options.allowed.has(a.source)) ||
      (options.countries?.length && !options.countries.includes(o.country)) ||
      (options.archives?.length && !options.archives.includes(a.source)) ||
      (["newspaper", "magazine"].includes(options.scope) &&
        (o.digital || options.scope !== o.type))
    )
      continue;
    const place = regions.of(o.country);
    const content = [
      a.title,
      a.topic,
      a.date,
      a.term,
      place,
      english.of(o.country),
      o.publisher,
      a.issue,
    ]
      .filter(Boolean)
      .join(" ");
    const words = new Set(fold(content).split(" ").map(token));
    if (
      !parts.every(
        (w) =>
          words.has(w) || (variants.get(w) || []).some((t) => words.has(t)),
      )
    )
      continue;
    const row = {
      title: a.title,
      year: a.date.slice(0, 4),
      dateRange: a.date,
      publisher: o.publisher,
      source: o.publisher + " · " + place,
      category: "أخبار المجتمع · " + a.topic,
      author: a.date.length === 10 ? a.date : a.issue,
      format: o.digital ? "community" : o.type,
      language: a.language,
      url: a.url,
      summaryKind: "notice",
      summary: a.issue
        ? "وصف للخبر في العدد «" +
          a.issue +
          "». " +
          (a.term ? "تظهر عبارة «" + a.term + "» في " : "") +
          "صورة الصفحة " +
          a.page +
          "."
        : "نُشر في " +
          o.publisher +
          " · " +
          place +
          " · " +
          a.date +
          (a.wholeIssue ? " · الرابط يفتح العدد الكامل" : "") +
          (a.automatic ? " · تصنيف آلي من عنوان الخبر" : ""),
    };
    if (matches(row, options)) rows.push(row);
  }
  return rows.sort((a, b) => b.dateRange.localeCompare(a.dateRange));
}
export async function communitySearch(text, options, signal) {
  const data = await pressItems(signal);
  const rows = options.lookups?.length
    ? [
        ...new Map(
          options.lookups
            .flatMap((term) => pressMatches(data.items, term, options))
            .map((row) => [row.url, row]),
        ).values(),
      ].sort((a, b) => b.dateRange.localeCompare(a.dateRange))
    : pressMatches(data.items, text, options);
  const start = ((options.page || 1) - 1) * 30;
  return {
    rows: rows.slice(start, start + 30),
    more: rows.length > start + 30,
    note:
      "أخبار وصفحات مختارة من الصحافة المحلية" +
      (data.checked
        ? " · آخر فحص للخلاصات " + String(data.checked).slice(0, 10)
        : " · النسخة المرفقة"),
  };
}
