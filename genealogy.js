import {
  familyAliases,
  familyKey as key,
  familyRequest,
  familyTypes,
} from "./family-query.js";
import { matches } from "./advanced.js";

// Only a reviewed record or its own metadata can establish the material type.
// A collection name can describe many thousands of unrelated titles.
const chart =
  /مشجر|شجرة (?:ال)?(?:نسب|عايل|ال |اسر)|جدول انساب|\b(?:genealogical (?:chart|table|tree)s?|family trees?|pedigree(?:s| chart)?|genealogische tafeln|stammtafeln?|arbre genealogique|arbol genealogico)\b|家谱|族谱/;
const census =
  /\b(?:census|recensement|censo|population schedules)\b|تعداد سكاني/;
const vital = {
  birth:
    /\b(?:births?|baptisms?|naissances?|nacimientos?)\b|مواليد|الولادات|الميلاد/,
  marriage:
    /\b(?:marriages?|weddings?|mariages?|matrimonios?)\b|الزواج|الانكحة/,
  death: /\b(?:deaths?|burials?|deces|defunciones?)\b|الوفيات|الوفاة/,
};
const reg =
  /\b(?:registers?|registry|records?|indices|indexes?|certificates?|returns?|registrations?)\b|سجل|سجلات|شهادات|عقود/;
export function familyKind(row) {
  if (
    row.familyKind === "statistics" ||
    Object.hasOwn(familyTypes, row.familyKind)
  )
    return row.familyKind;
  const t = key(row.title);
  if (chart.test(t)) return "chart";
  if (census.test(t)) return "census";
  if (/\bvital statistics\b/.test(t)) return "statistics";
  if (reg.test(t)) {
    const hits = Object.keys(vital).filter((k) => vital[k].test(t));
    if (hits.length === 1) return hits[0];
    if (hits.length || /parish register|vital records|سجلات النفوس/.test(t))
      return "register";
  }
  if (
    /\b(?:genealog\w*|family histor\w*|descendants|ancestors)\b|الانساب|انساب |نسب |تاريخ عايلة/.test(
      t,
    )
  )
    return "history";
  return "other";
}
export function familyLabel(row) {
  if (familyKind(row) === "statistics") return "إحصاءات حيوية";
  return familyTypes[familyKind(row)] || "مادة من مجموعات الأنساب";
}
// Local spelling equivalences, not claims that different lineages are related.
function variants(s) {
  return s
    .replace(/(^| )ابن(?= )/g, "$1بن")
    .replace(/(^| )عبد (ال[ء-ي]+)/g, "$1عبد$2")
    .replace(/(^| )ال بو ?(?=[ء-ي])/g, "$1البو")
    .replace(/(^| )al bu (?=[a-z])/g, "$1albu ")
    .replace(/(^| )ابو ظبي(?= |$)/g, "$1ابوظبي")
    .replace(/(^| )بنو (?=[ء-ي])/g, "$1بني ");
}
const placeNames = [
  ["أونتاريو", "Ontario"],
  ["أبو ظبي", "Abu Dhabi", "Abu Zabi"],
  ["دبي", "Dubai", "Dibai"],
  ["الشارقة", "Sharjah", "Shargah"],
  ["البحرين", "Bahrain", "Bahrein"],
  ["قطر", "Qatar"],
  ["الكويت", "Kuwait", "Koweit"],
  ["مسقط", "Muscat"],
  ["رأس الخيمة", "Ras al Khaimah"],
  ["عجمان", "Ajman"],
  ["الدوحة", "Doha", "Dohah"],
  ["زنجبار", "Zanzibar"],
].map((names) => names.map((n) => variants(key(n))));
function placeKeys(s) {
  const name = variants(key(s));
  return placeNames.find((group) => group.includes(name)) || [name];
}
const within = (text, word) =>
  word &&
  (/\p{Script=Han}/u.test(word)
    ? text.includes(word)
    : (" " + text + " ").includes(" " + word + " "));
export function familyMatcher(query, options = {}) {
  const req = options.familyRequest || familyRequest(query);
  const type = options.familyType || req.type;
  const exact = req.exact || options.familyMode === "exact";
  const subject = key(req.subject);
  const headings =
    exact || options.subject || options.synonyms || options.focus
      ? []
      : familyAliases(req.subject).map(key);
  const names = exact
    ? [subject]
    : [
        ...new Set(
          [
            subject,
            ...placeKeys(subject),
            ...(options.lookups || []).map(key),
          ].filter(Boolean),
        ),
      ].map(variants);
  const places = options.familyPlace ? placeKeys(options.familyPlace) : [];
  return (row) => {
    const kind = familyKind(row);
    if (
      type &&
      type !== kind &&
      !(type === "register" && (kind in vital || kind === "census"))
    )
      return -1;
    const titles = [key(row.title), key(row.alternate)];
    const summary = key(row.summary);
    const fields = [
      ...titles,
      key(row.author),
      summary,
      key(row.category),
      key(row.reference),
      key(row.year),
      key(row.dateRange),
    ];
    if (
      places.length &&
      !fields.some((t) => places.some((n) => within(variants(t), n)))
    )
      return -1;
    if (!matches(row, options)) return -1;
    const bonus = kind === req.type ? 10 : 0;
    if (req.browse) return bonus;
    if (!subject) return -1;
    if (titles.some((t) => within(t, subject))) return 8 + bonus;
    if (fields.some((t) => within(t, subject))) return 6 + bonus;
    if (exact) return -1;
    // Match complete family headings in descriptive fields. The author
    // of an unrelated chart may have the same name as the requested family.
    if (headings.length) {
      if (headings.some((n) => titles.some((t) => within(t, n))))
        return 5 + bonus;
      if (headings.some((n) => within(summary, n))) return 4 + bonus;
    }
    const folded = fields.map(variants);
    if (names.some((n) => within(folded[0], n) || within(folded[1], n)))
      return 5 + bonus;
    if (names.some((n) => folded.some((t) => within(t, n)))) return 4 + bonus;
    // All terms must occur as complete words. Never reduce a compound
    // family name to a single common particle or match Smith in Smithson.
    if (headings.length) return -1;
    const terms = variants(subject).split(" ");
    return terms.length > 1 &&
      terms.every((n) => folded.some((t) => within(t, n)))
      ? 1 + bonus
      : -1;
  };
}
export function familyResults(records, query, options, cursor) {
  if (!cursor) {
    const score = familyMatcher(query, options);
    cursor = records
      .map((row) => ({ row, score: score(row) }))
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.row);
  }
  const offset = ((options.page || 1) - 1) * 40;
  return {
    rows: cursor.slice(offset, offset + 40),
    cursor,
    more: cursor.length > offset + 40,
  };
}
export async function familyCatalogue(providers, query, options, cursor) {
  if (cursor) return familyResults([], query, options, cursor);
  const rows = [];
  const { default: records } = await import("./genealogy/records.js");
  for (const r of records) {
    const provider = {
      "archive.org": "archive",
      "www.qdl.qa": "qdl",
      "searcharchives.bl.uk": "british",
      "agda.ae": "agda",
    }[new URL(r.url).hostname];
    if (!providers.includes(provider)) continue;
    rows.push({
      ...r,
      format: "genealogy",
      familyKind: r.type,
      category: familyTypes[r.type],
      author: r.author || "",
      summary: [r.description, r.reference].filter(Boolean).join(" · "),
    });
  }
  return familyResults(rows, query, options);
}
