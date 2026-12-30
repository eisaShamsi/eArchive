import { summaryFields } from "./catalogue-summary.js";
import { toRIS } from "./bibliography.js";

// Keep portable metadata only. Never copy fetched HTML, a user's search,
// annotations, commerce data, permissions or an imported identity key.
const control = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u;
function text(value, size = 512) {
  if (Number.isSafeInteger(value)) return String(value);
  if (typeof value !== "string") return "";
  return value
    .slice(0, size)
    .replace(new RegExp(control, "gu"), " ")
    .replace(/\s+/gu, " ")
    .trim();
}
function link(value) {
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    !/^https:\/\//i.test(value) ||
    control.test(value)
  )
    return "";
  try {
    const u = new URL(value);
    if (u.username || u.password || control.test(decodeURIComponent(u.href)))
      return "";
    return u.href.length <= 4096 ? u.href : "";
  } catch {
    return "";
  }
}
function doi(value) {
  if (typeof value !== "string" || value.length > 512 || control.test(value))
    return "";
  const v = value
    .trim()
    .replace(/^(?:doi:\s*|https:\/\/(?:dx\.)?doi\.org\/)/i, "");
  return /^10\.\d{4,9}\/[^\s?#]+$/iu.test(v) && link("https://doi.org/" + v)
    ? v
    : "";
}
function isbn(value) {
  const v = text(value, 48).replace(/[ -]/g, "").toUpperCase();
  const ten = /^\d{9}[\dX]$/.test(v);
  if (!ten && !/^97[89]\d{10}$/.test(v)) return "";
  const sum = [...v].reduce(
    (sum, c, i) =>
      sum + (c === "X" ? 10 : Number(c)) * (ten ? 10 - i : i % 2 ? 3 : 1),
    0,
  );
  return sum % (ten ? 11 : 10) === 0 ? v : "";
}
export function canonicalISBN(value) {
  const raw = isbn(value);
  if (raw.length !== 10) return raw;
  const digits = "978" + raw.slice(0, 9);
  const sum = [...digits].reduce(
    (total, c, i) => total + Number(c) * (i % 2 ? 3 : 1),
    0,
  );
  return digits + ((10 - (sum % 10)) % 10);
}
function values(input) {
  return Array.isArray(input) ? input : [input];
}
// Keep existing database keys intact. Some projects predate normalized
// identifiers and may contain both ISBN forms with different user notes.
export function referenceIndex(existing = []) {
  const seen = new Set();
  function keys(r) {
    if (typeof r === "string") return [r];
    const result = [r.key];
    // Reuse the database identity rules for edition, chapter and page.
    if (r.isbn)
      result.push(
        identity({ ...r, doi: "", pmid: "", isbn: canonicalISBN(r.isbn) }),
      );
    if (r.pmid && r.doi) result.push(identity({ ...r, doi: "" }));
    if (r.fileKey) result.push("file:" + r.fileKey);
    return result;
  }
  const add = (record) => keys(record).forEach((key) => seen.add(key));
  for (const record of existing) add(record);
  return { add, has: (record) => keys(record).some((key) => seen.has(key)) };
}
function identity(r) {
  // Course lists and authors' catalogues often use one URL for many works.
  // Page and edition locators still distinguish hits within one publication.
  let base;
  if (r.doi) base = ["doi", r.doi.toLowerCase()];
  else if (r.pmid) base = ["pmid", r.pmid];
  // The ISBN of a chapter belongs to its parent book. Do not collapse
  // different contributions into that book or into one another.
  else if (r.isbn && r.format === "chapter")
    base = ["chapter", r.isbn, r.title.normalize("NFC"), r.author, r.firstPage];
  else if (r.isbn) base = ["isbn", r.isbn];
  else if (r.fileKey) base = ["pdf", r.fileKey];
  else if (r.rawReference && !r.url && r.id === undefined)
    base = ["printed", r.rawReference.normalize("NFKC").toLowerCase()];
  else {
    let canonical = "";
    if (r.url) {
      const u = new URL(r.url);
      for (const k of [...u.searchParams.keys()])
        if (/^(utm_|fbclid$|gclid$)/i.test(k)) u.searchParams.delete(k);
      u.searchParams.sort();
      canonical = u.href;
    }
    base = [canonical || r.id, r.title.normalize("NFC"), r.author, r.year];
  }
  return JSON.stringify([
    ...base,
    r.edition,
    r.reference,
    r.locator,
    r.page,
    r.folio,
  ]);
}

export function cleanRecord(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const volume =
    input.volume &&
    typeof input.volume === "object" &&
    !Array.isArray(input.volume)
      ? input.volume
      : null;
  const b = volume || input;
  const title = text(b.title, 1500);
  if (!title) return null;
  const id = Number.isSafeInteger(input.id) && input.id >= 0 ? input.id : null;
  const source = text(b.source || b.repository);
  const refs = [];
  const add = (label, raw) => {
    if (refs.length >= 24) return;
    const url = link(raw);
    if (url && !refs.some((row) => row[1] === url))
      refs.push([text(label) || new URL(url).hostname, url]);
  };
  const rows = Array.isArray(input.refs)
    ? input.refs.slice(0, 24).filter(Array.isArray)
    : [];
  add(rows.find(([, url]) => url === input.url)?.[0] || source, input.url);
  for (const [label, href] of rows) add(label, href);
  const identifier =
    doi(b.doi || b.DOI) ||
    doi(refs.find(([, url]) => /^https:\/\/(dx\.)?doi\.org\//i.test(url))?.[1]);
  if (identifier && !refs.length)
    add(source || "DOI", "https://doi.org/" + identifier);
  const pmid = text(b.pmid, 16);
  const pubmed = /^[1-9]\d{0,8}$/.test(pmid) ? pmid : "";
  if (pubmed) add("PubMed", "https://pubmed.ncbi.nlm.nih.gov/" + pubmed + "/");
  const fileKey =
    typeof b.fileKey === "string" && /^[a-f0-9]{64}$/.test(b.fileKey)
      ? b.fileKey
      : "";
  const code = text(b.code, 64) || text(b.isbn, 64);
  const number = isbn(b.isbn) || isbn(code);
  const rawReference = text(b.rawReference, 3000);
  if (!refs.length && !number && id === null && !fileKey && !rawReference)
    return null;

  const brief =
    Array.isArray(b.brief) && b.brief.length === 5
      ? b.brief.map((x) => text(x, 3000))
      : [];
  const format = text(b.format || b.type, 40);
  const record = {
    title,
    author: text(b.author),
    publisher: text(b.publisher),
    year: text(b.year, 32),
    dateRange: text(b.dateRange, 120),
    url: refs[0]?.[1] || "",
    source: source || refs[0]?.[0] || "",
    refs,
    format: /^[a-z][a-z0-9_-]*$/i.test(format)
      ? format
      : b.type === "المجلات"
        ? "magazine"
        : id !== null || number
          ? "book"
          : "records",
    type: text(b.type, 100),
    category: text(b.category, 160),
    language: text(b.language, 100),
    summary: text(b.summary, 6000) || brief[0] || "",
    aliases: [
      ...new Set(
        [b.alternate, ...values(b.aliases ?? b.catalogueAliases).slice(0, 48)]
          .filter(Boolean)
          .slice(0, 48)
          .map((x) => text(x, 300))
          .filter((x) => x && !brief.includes(x)),
      ),
    ],
    doi: identifier,
    code,
    isbn: number,
    issn: [
      ...new Set(
        values(b.issn)
          .slice(0, 4)
          .map((x) => text(x, 20).toUpperCase())
          .filter((x) => /^\d{4}-?\d{3}[\dX]$/.test(x)),
      ),
    ],
    translator: text(b.translator),
    edition: text(b.edition, 120),
    reference: text(b.reference || (volume && b.id)),
    locator: text(input.locator),
    page: text(input.page ?? input.pageNumber ?? (input.matchedPage || ""), 60),
    folio: text(input.folio, 60),
  };
  if (["chapter", "journal", "magazine", "newspaper"].includes(record.format)) {
    for (const key of [
      "containerTitle",
      "publicationVolume",
      "issueNumber",
      "firstPage",
      "lastPage",
    ]) {
      const value = text(b[key], key === "containerTitle" ? 512 : 48);
      if (value) record[key] = value;
    }
  }
  if (pubmed) record.pmid = pubmed;
  if (rawReference) record.rawReference = rawReference;
  if (fileKey) record.fileKey = fileKey;
  if (id !== null) record.id = id;
  Object.assign(record, summaryFields(b, record.summary));
  if (brief.length && brief.every(Boolean)) record.brief = brief;
  // Preserve the verified, family-name-first forms for curated editions.
  if (id !== null && record.url && link(input.citation?.url) === record.url)
    record.citation = {
      url: record.url,
      author: text(input.citation.author),
      translator: text(input.citation.translator),
      isbn: number,
      sharedPage: input.citation.sharedPage === true,
    };
  record.key = identity(record);
  return record;
}

// Export manuscript and page records as well as bibliographic works. An
// image number is a locator, not necessarily the printed start page (SP).
const kinds = new Map(
  Object.entries({
    book: "BOOK",
    ebook: "EBOOK",
    manual: "BOOK",
    chapter: "CHAP",
    webpage: "ELEC",
    patents: "PAT",
    datasets: "DATA",
    report: "RPRT",
    thesis: "THES",
    serial: "JFULL",
    journal: "JOUR",
    manuscript: "MANSCPT",
    map: "MAP",
    image: "ART",
    audio: "SOUND",
    video: "VIDEO",
    newspaper: "NEWS",
    magazine: "MGZN",
  }),
);
function ris(r) {
  if (
    r.citation &&
    !r.page &&
    !r.folio &&
    !r.locator &&
    !r.edition &&
    !r.reference
  ) {
    const curated = toRIS([{ ...r, page: undefined }]);
    if (curated) return curated;
  }
  const lines = [];
  const add = (tag, value) => {
    if (value) lines.push(tag + "  - " + value);
  };
  add("TY", kinds.get(r.format) || "GEN");
  add("TI", r.title);
  add(r.format === "journal" ? "JO" : "T2", r.containerTitle);
  add("VL", r.publicationVolume);
  add("IS", r.issueNumber);
  add("SP", r.firstPage);
  add("EP", r.lastPage);
  for (const name of (r.citation?.author || r.author).split(" | "))
    add("AU", name);
  add("A4", r.citation?.translator || r.translator);
  if (/^[1-9]\d{3}$/.test(r.year)) add("PY", r.year);
  for (const name of r.publisher.split(" | ")) add("PB", name);
  add("ET", r.edition);
  add("LA", r.language === "العربية" ? "ar" : r.language);
  add("SN", r.isbn);
  for (const serial of r.issn) add("SN", serial);
  add("DO", r.doi);
  add("DB", r.source);
  add("AN", r.reference || (r.pmid && "PMID: " + r.pmid));
  add(
    "N1",
    [
      r.locator,
      r.dateRange !== r.year && r.dateRange,
      r.folio && "Folio " + r.folio,
      r.page && "Page / image " + r.page,
    ]
      .filter(Boolean)
      .join(" · "),
  );
  add("UR", r.url);
  return [...lines, "ER  -", ""].join("\r\n");
}
export function libraryRIS(records) {
  const unique = new Map();
  for (const entry of records) {
    const r = cleanRecord(entry);
    if (r && !unique.has(r.key)) unique.set(r.key, r);
  }
  return [...unique.values()].map(ris).join("\r\n");
}
