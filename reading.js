import { normalize } from "./sources.js";
import { includesPhrase, literatureRequest } from "./search-intent.js";
import { ranges } from "./advanced.js";
const fold = (s) =>
  String(s || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[ـ\p{M}]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const alternatives = (s) =>
  [
    ...new Set(
      (s || "")
        .split(/[|،,]/)
        .map((t) => t.trim())
        .filter((t) => fold(t)),
    ),
  ].slice(0, 12);
const gulfNames = [
  "الخليج العربي",
  "خليج فارس",
  "الخليج الفارسي",
  "Arabian Gulf",
  "Persian Gulf",
];
const identity = [
  "عروبة الخليج",
  "عروبة سواحل الخليج",
  "عروبة بحر الخليج",
  "الهوية العربية للخليج",
  "الطابع العربي للخليج",
  "arab identity",
  "arab character",
  "arabness",
];
const naming = [
  "تسمية الخليج",
  "اسم الخليج",
  "naming dispute",
  "name dispute",
  "name of the gulf",
];
export function readingPlan(q, f = {}) {
  const text = fold(q);
  const gulf =
    /(?:عروبه|الهويه العربيه) (?:ل?بحر |سواحل )?(?:الخليج|للخليج|خليج فارس)/.test(
      text,
    );
  const request = !f.subject && !f.synonyms && !f.focus && literatureRequest(q);
  const mode = f.within || (gulf || request ? "literature" : "");
  if (!Object.hasOwn(ranges, mode)) return null;
  const preset =
    gulf && !f.subject && !f.focus && !f.synonyms && mode !== "title";
  const names = preset
    ? gulfNames
    : [
        ...new Set([
          f.subject || request?.subject || q,
          ...alternatives(f.synonyms),
        ]),
      ];
  const focus = preset ? [...identity, ...naming] : alternatives(f.focus);
  return {
    mode,
    preset,
    names,
    focus,
    q,
    ...(request && !preset ? { formats: request.formats } : {}),
  };
}
const bodySources = [
  "gulfPages",
  "fulltext",
  "lawText",
  "guides",
  "europePMC",
  "gulfText",
  "cambridge",
  "google",
];
const literatureSources = [
  "google",
  "archive",
  "library",
  "libraryIndex",
  "globalDocs",
  "openalex",
  "crossref",
  "datacite",
  "europePMC",
  "fulltext",
  "international",
  "guides",
];
export function readingEngines(engines, p, scope, enabled, plan) {
  if (!p) return engines;
  const result = [];
  if (
    !plan &&
    enabled("archive") &&
    ["all", "book", "journal"].includes(scope) &&
    p.mode !== "summary"
  )
    result.push({
      kind: "reading",
      name: "أرشيف الإنترنت · فهرس صفحات الكتب",
      page: 1,
    });
  if (
    !plan &&
    enabled("crossref") &&
    ["all", "journal"].includes(scope) &&
    p.preset &&
    ["literature", "topic"].includes(p.mode)
  )
    result.push({
      kind: "bibliography",
      name: "Crossref · مراجع التسمية",
      page: 1,
    });
  for (const e of engines) {
    if (p.mode === "body" && !bodySources.includes(e.kind)) continue;
    if (p.mode === "literature" && !literatureSources.includes(e.kind))
      continue;
    if (
      p.mode === "title" &&
      [
        "gulfPages",
        "fulltext",
        "lawText",
        "guides",
        "europePMC",
        "gulfText",
      ].includes(e.kind)
    )
      continue;
    if (
      p.mode === "summary" &&
      ["gulfPages", "fulltext", "lawText", "guides", "europePMC"].includes(
        e.kind,
      )
    )
      continue;
    if (
      p.preset &&
      !literatureSources.includes(e.kind) &&
      !bodySources.includes(e.kind) &&
      !plan
    )
      continue;
    const expand = [
      "google",
      "openalex",
      "crossref",
      "archive",
      "library",
      "gulfText",
      "qdl",
      "europePMC",
      "datacite",
    ].includes(e.kind);
    let queries = p.names.map((name, i) =>
      [name, p.focus[i] || p.focus[0]].filter(Boolean).join(" "),
    );
    if (p.focus.length > 1)
      queries.push(...p.focus.slice(1).map((term) => p.names[0] + " " + term));
    if (p.queries?.length) queries = p.queries;
    if (p.preset)
      queries = [
        "عروبة الخليج",
        "Persian Gulf naming dispute",
        "Arabian Gulf Arab identity",
      ];
    if (p.preset && ["fulltext", "lawText", "guides"].includes(e.kind))
      queries = ["Persian Gulf naming dispute", "Arabian Gulf Arab identity"];
    if (p.preset && e.kind === "archive")
      queries = [
        "تسمية الخليج العربي",
        "عروبة الخليج",
        "Persian Gulf naming dispute",
      ];
    if (
      !p.preset &&
      [
        "international",
        "agda",
        "british",
        "globalDocs",
        "holdings",
        "community",
      ].includes(e.kind)
    ) {
      result.push({ ...e, lookups: [...p.names], lookup: p.names[0] });
      continue;
    }
    if (["fulltext", "lawText", "guides", "libraryIndex"].includes(e.kind)) {
      result.push({ ...e, lookups: [...new Set(queries)], lookup: queries[0] });
      continue;
    }
    for (const lookup of [...new Set(queries)].slice(
      0,
      expand
        ? p.preset || ["gulfText", "qdl"].includes(e.kind)
          ? 3
          : p.formats
            ? 4
            : 6
        : 1,
    ))
      result.push({
        ...e,
        lookup,
        name: e.name,
        requestLabel: e.name + " · " + lookup,
      });
  }
  return result;
}
function includes(s, value) {
  const needle = fold(value);
  return needle && includesPhrase(s, needle);
}
// Both topics must occur independently, including when one is a
// substring of the other. Check a complete occurrence on either side.
function separate(passage, topic, aspect) {
  const a = fold(topic),
    b = fold(aspect);
  for (
    let start = passage.indexOf(a);
    start >= 0;
    start = passage.indexOf(a, start + 1)
  ) {
    const end = start + a.length;
    const first = passage.lastIndexOf(" ", start) + 1;
    const space = passage.indexOf(" ", end);
    const last = space < 0 ? passage.length : space;
    // Test the complete surrounding tokens, so a substring such as
    // "port" in "report" is never counted as an independent mention.
    if (!includesPhrase(passage.slice(first, last), a)) continue;
    if (
      includesPhrase(passage.slice(0, start), b) ||
      includesPhrase(passage.slice(end), b)
    )
      return true;
  }
  return false;
}
function evidence(value, p) {
  const line = fold(value);
  if (!line) return "";
  if (p.phrases?.length) return p.phrases.find((t) => includes(line, t)) || "";
  const name = p.names.find((n) => includes(line, n));
  if (p.preset) {
    const arab = [...identity, ...naming].find(
      (n) => /^[ء-ي]/.test(n) && includes(line, n),
    );
    if (arab) return arab;
    if (!name) return "";
    const focus = p.focus.find((n) => /^[a-z]/.test(n) && includes(line, n));
    if (focus) return name + " · " + focus;
    if (
      includes(line, "Arabian Gulf") &&
      includes(line, "Persian Gulf") &&
      /\b(name|naming|dispute|toponym)\b/.test(line)
    )
      return "Arabian Gulf · Persian Gulf";
    return "";
  }
  if (!name || !p.focus.length) return name || "";
  // Require both parts of a research question in the same short passage.
  const words = line.split(" ");
  for (let start = 0; start < words.length; start += 24) {
    const passage = words.slice(start, start + 48).join(" ");
    const topics = p.names.filter((n) => includes(passage, n));
    if (!topics.length) continue;
    const aspects = p.focus.filter((n) => includes(passage, n));
    for (const topic of topics)
      for (const aspect of aspects)
        if (separate(passage, topic, aspect)) return topic + " · " + aspect;
  }
  return "";
}
export function qualify(b, p, kind) {
  // Bundled books predate the format field. Some book catalogues also
  // describe digitised volumes as generic records. Speeches and laws are
  // not books even if their subject is a perfect match.
  const format =
    b.format || (kind === "local" && b.type === "الكتب" ? "book" : "");
  const volume =
    format === "records" &&
    ["international", "libraryIndex", "fulltext", "guides", "archive"].includes(
      kind,
    ) &&
    !["وثيقة دبلوماسية", "رسم هندسي", "فقرة دستورية"].includes(b.category);
  if (p.formats && !p.formats.includes(volume ? "book" : format)) return null;
  if (
    p.mode === "literature" &&
    ["video", "image", "audio", "television", "radio", "photograph"].includes(
      format,
    )
  )
    return null;
  if (
    p.mode === "literature" &&
    ![
      "book",
      "ebook",
      "journal",
      "research",
      "reference",
      "thesis",
      "report",
      "manual",
    ].includes(format) &&
    !volume &&
    !["international", "fulltext", "guides", "archive"].includes(kind)
  )
    return null;
  const fields = [];
  if (!["summary", "body"].includes(p.mode))
    fields.push(["العنوان", b.title, 1], ["العنوان البديل", b.alternate, 2]);
  if (!["title", "summary"].includes(p.mode)) {
    if (p.preset && b.pageEvidence)
      return {
        ...b,
        proof: "عبارة في النص" + " · " + b.pageEvidence,
        readingRank: !b.pageEvidence.includes("عروبة") ? 2 : 0,
      };
    if (b.excerpt) fields.push(["مقتطف من النص", b.excerpt, 3]);
    if (kind === "gulfPages" && b.fullTextQuery)
      fields.push(["تطابق في صفحة الملف", b.fullTextQuery, 4]);
    if (b.pageEvidence && (!p.phrases?.length || p.mode === "body"))
      fields.push(["كلمات في الصفحة نفسها", b.pageEvidence, 4, true]);
    if (kind === "gulfText" && b.matchedPage && b.fullTextQuery)
      fields.push(["صفحة مطابقة بحسب الأرشيف", b.fullTextQuery, 6]);
    if (
      ["fulltext", "guides", "lawText", "europePMC"].includes(kind) &&
      b.fullTextQuery &&
      (!p.phrases?.length || kind === "europePMC" || p.mode === "body")
    )
      fields.push([
        kind === "europePMC" ? "متن البحث" : "كلمات في الصفحة أو الوثيقة نفسها",
        b.fullTextQuery,
        6,
      ]);
  }
  if (
    !["title", "body"].includes(p.mode) &&
    !["fulltext", "lawText", "guides", "reading", "europePMC"].includes(kind)
  )
    fields.push(["الوصف أو الملخص", b.summary, 5]);
  for (const [label, value, rank, verified] of fields) {
    const hit = verified ? value : evidence(value, p);
    if (hit)
      return {
        ...b,
        proof: label + " · " + hit,
        readingRank: !p.preset
          ? rank === 1 && fold(hit) === fold(value)
            ? 0
            : rank
          : /تسمية|اسم الخليج|naming|name dispute|name of|Arabian Gulf · Persian Gulf/.test(
                hit,
              )
            ? 2
            : 1,
      };
  }
  return null;
}
const references = [
  [
    "Analyzing the Persian Gulf Naming Dispute from International Law Perspective",
    "Ali Omidi",
    "2024",
    "10.1093/cjcl/cxae010",
  ],
  [
    "Mapping the Persian Gulf Naming Dispute",
    "Martin H. Levinson",
    "2011",
    "10.66774/etc_6803_279",
  ],
];
export async function readLocal(kind, p, scope, signal) {
  if (kind === "bibliography")
    return {
      items: references.map(([title, author, year, doi]) =>
        normalize({
          title,
          author,
          year,
          format: "journal",
          language: "en",
          source: "Crossref",
          url: "https://doi.org/" + doi,
        }),
      ),
    };
  const r = await fetch("./indices/reading.bin", { signal });
  if (!r.ok) throw Error("reading index");
  const books = await new Response(
    r.body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
  const items = [];
  for (const [id, title, author, format, index] of books) {
    if (scope !== "all" && scope !== format) continue;
    const base = {
      title,
      author,
      format,
      language: "ar",
      source: "أرشيف الإنترنت",
      url: "https://archive.org/details/" + id,
    };
    if (p.mode !== "body") items.push(normalize(base));
    if (p.mode === "title") continue;
    const pages = new Map();
    if (p.preset) {
      for (const [phrase, positions] of Object.entries(index)) {
        if (!phrase.startsWith("@")) continue;
        for (const pos of positions)
          if (!pages.has(pos) || phrase.includes("عروبة"))
            pages.set(pos, phrase.slice(1));
      }
    } else {
      for (const name of p.names)
        for (const term of p.focus.length ? p.focus : [""]) {
          const phrase = [name, term].filter(Boolean).join(" ");
          const groups = fold(phrase)
            .split(" ")
            .map((t) => (Object.hasOwn(index, t) ? index[t] : []))
            .sort((a, b) => a.length - b.length);
          for (const pos of groups[0])
            if (groups.every((g) => g.includes(pos))) pages.set(pos, phrase);
        }
    }
    for (const [pos, hit] of pages) {
      const row = normalize({
        ...base,
        url: base.url + "/page/n" + pos + "/mode/1up",
        title: title + " · صورة " + (pos + 1),
        summaryKind: "notice",
        summary:
          (p.preset
            ? "وردت العبارة في النص المستخرج آليًا"
            : "وردت الكلمات في الصفحة نفسها وقد تكون متباعدة") +
          " «" +
          hit +
          "». قد يختلف رقم الصفحة المطبوع.",
      });
      items.push({ ...row, pageEvidence: hit });
    }
  }
  return { items };
}
