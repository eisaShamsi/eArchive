import { shops } from "./shops.js";

const types = {
  book: "BOOK",
  ebook: "EBOOK",
  journal: "JOUR",
  report: "RPRT",
  research: "GEN",
  thesis: "THES",
  reference: "GEN",
  manual: "BOOK",
};
const stores = Object.values(shops).map(([, host]) =>
  host.replace(/^www\./, ""),
);
const control = /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u;
const line = (v) =>
  typeof v === "string"
    ? v.replace(new RegExp(control, "gu"), " ").replace(/\s+/gu, " ").trim()
    : "";
const known = (v) =>
  /^(?:unknown|n\/?a|غير (?:معروف|محدد|متاح)|مجهول|[-–—])$/i.test(line(v))
    ? ""
    : line(v);

function doi(value) {
  if (typeof value !== "string" || control.test(value)) return "";
  const id = value
    .trim()
    .replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/i, "");
  return /^10\.\d{4,9}\/[^\s?#]+$/iu.test(id) ? id : "";
}

function link(value) {
  if (
    typeof value !== "string" ||
    control.test(value) ||
    !/^https?:\/\//i.test(value.trim())
  )
    return;
  try {
    const u = new URL(value);
    if (u.username || u.password || control.test(decodeURIComponent(u.href)))
      return;
    const host = u.hostname.replace(/^www\./, "");
    if (
      stores.includes(host) ||
      /^(?:amazon|ebay)\.[a-z.]+$|^(?:books\.apple\.com|play\.google\.com|abebooks\.com)$/i.test(
        host,
      )
    )
      return;
    const path = decodeURIComponent(u.pathname);
    if (
      /\/page\/(?:n?\d+|leaf\d+)(?:[/.]|$)|\.(?:jpg|jpeg|png|tiff?|jp2|webp)$/i.test(
        path,
      ) ||
      /^#(?:page|p)=\d+/i.test(u.hash)
    )
      return;
    const id = /^(?:dx\.)?doi\.org$/.test(host) ? doi(path.slice(1)) : "";
    if (id)
      return {
        url: "https://doi.org/" + u.pathname.slice(1),
        key: "doi:" + id.toLowerCase(),
        doi: id,
      };
    // Preserve query identifiers and case-sensitive paths. Ignore tracking
    // and the in-page location only for comparison, never for navigation.
    const url = u.href;
    for (const k of [...u.searchParams.keys()])
      if (/^(?:utm_.*|fbclid|gclid)$/i.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    return { url, key: u.host + u.pathname.replace(/\/$/, "") + u.search };
  } catch {
    return;
  }
}

function cite(row) {
  const title = line(row?.title);
  const format = row?.format ?? row?.type;
  if (
    !title ||
    typeof format !== "string" ||
    !Object.hasOwn(types, format) ||
    row.condition === "used" ||
    row.passage ||
    row.passages?.length ||
    row.page != null ||
    row.matchedPage ||
    row.pageEvidence ||
    row.pageNumber ||
    /(?:^| · )(?:صورة|صفحة|page|scan)\s+[\p{N}]+(?:$| · )/iu.test(title) ||
    /^(?:صفحة من |تطابق نصّي|صورة$)/u.test(line(row.category))
  )
    return;
  // A curated publisher record can show the price on the edition page.
  // Other sale links, including those merged in from stores, remain excluded.
  const edition =
    format === "book" && Number.isSafeInteger(row.id) ? row.citation : null;
  const offers = new Set(
    (Array.isArray(row.offers) ? row.offers : []).map((o) => link(o?.[2])?.key),
  );
  const refs = (Array.isArray(row.refs) ? row.refs : [[row.source, row.url]])
    .filter(Array.isArray)
    .map(([label, value]) => ({ source: line(label), ...link(value) }))
    .filter((r) => r.url && (!offers.has(r.key) || r.url === edition?.url));
  if (!refs.length) return;
  const first =
    refs.find((r) => r.url === edition?.url) ||
    refs.find((r) => r.doi) ||
    refs[0];
  const citation = first.url === edition?.url ? edition : null;
  const id = first.doi || doi(row.doi) || doi(row.DOI);
  const year = String(row.year ?? "").trim();
  return {
    ...row,
    title,
    format,
    url: first.url,
    source: first.source,
    author: known(row.author),
    publisher: known(row.publisher),
    year: /^[1-9]\d{3}$/.test(year) ? year : "",
    doi: id,
    refs: refs.map((r) => [r.source, r.url]),
    language: line(row.language),
    summary: line(row.summary),
    citation,
    key: id
      ? "doi:" + id.toLowerCase()
      : citation?.sharedPage
        ? first.key + "#" + row.id
        : first.key,
  };
}

export function bibliography(rows) {
  const unique = new Map();
  for (const row of rows) {
    const record = cite(row);
    if (record && !unique.has(record.key)) unique.set(record.key, record);
  }
  return [...unique.values()];
}

export function toRIS(records) {
  const lines = [];
  const add = (tag, value) => {
    if (value) lines.push(tag + "  - " + line(value));
  };
  for (const b of bibliography(records)) {
    add("TY", types[b.format]);
    add("TI", b.title);
    add("AU", b.citation?.author || b.author);
    add("A4", b.citation?.translator);
    add("SN", b.citation?.isbn);
    add("PY", b.year);
    // A general search result may use a full source note as its publisher.
    if (b.citation || b.publisher !== b.source) add("PB", b.publisher);
    if (!b.citation || b.publisher !== b.source) add("N1", b.source);
    add("LA", b.citation && b.language === "العربية" ? "ar" : b.language);
    add("DO", b.doi);
    add("UR", b.url);
    lines.push("ER  -", "");
  }
  return lines.join("\r\n");
}
