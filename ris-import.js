import { cleanRecord, referenceIndex } from "./library-records.js";
import { featuredBooks } from "./featured-books.js";

export const MAX_RIS_BYTES = 2 * 1024 * 1024;
export const MAX_RIS_RECORDS = 1000;

const formats = {
  BOOK: "book",
  EBOOK: "ebook",
  CHAP: "chapter",
  ECHAP: "chapter",
  JOUR: "journal",
  EJOUR: "journal",
  JFULL: "serial",
  NEWS: "newspaper",
  MGZN: "magazine",
  RPRT: "report",
  THES: "thesis",
  MANSCPT: "manuscript",
  MAP: "map",
  ART: "image",
  SOUND: "audio",
  VIDEO: "video",
  MPCT: "video",
  ELEC: "webpage",
  PAT: "patents",
  DATA: "datasets",
};
const curated = featuredBooks.map(cleanRecord);
const metadata = new Set(
  "TI T1 CT AU A1 A4 PY Y1 DA SN DO UR PB ET LA DB AN AB JF JO T2 JA VL IS SP EP".split(
    " ",
  ),
);

function readRecord(f) {
  if (!/^[A-Z0-9]+$/i.test(f.TY[0])) return null;
  const format = formats[f.TY[0].toUpperCase()] || "records";
  const containerTitle = f.JF?.[0] || f.JO?.[0] || f.T2?.[0] || f.JA?.[0];
  const serials = (f.SN || []).map((s) =>
    s.replace(/^(?:ISBN(?:-1[03])?|ISSN)[: ]+ */i, ""),
  );
  const urls = f.UR || [];
  const pmid = /^PMID\s*:\s*([1-9]\d{0,8})$/i.exec(f.AN?.[0])?.[1];
  const doi =
    f.DO?.[0] || urls.find((v) => /^https?:\/\/(?:dx\.)?doi\.org\//i.test(v));
  const date = f.PY?.[0] || f.Y1?.[0] || f.DA?.[0] || "";
  const year = date.replace(/^([\p{N}]{4})\/.*$/u, "$1");
  const record = cleanRecord({
    title: f.TI?.[0] || f.T1?.[0] || f.CT?.[0],
    format,
    author: (f.AU || f.A1)?.join(" | "),
    translator: f.A4?.join(" | "),
    publisher: f.PB?.join(" | "),
    year,
    source: f.DB?.[0] || containerTitle,
    containerTitle,
    publicationVolume: f.VL?.[0],
    issueNumber: f.IS?.[0],
    firstPage: f.SP?.[0],
    lastPage: f.EP?.[0],
    summary: f.AB?.[0],
    edition: f.ET?.[0],
    language: f.LA?.[0],
    reference: pmid ? "" : f.AN?.[0],
    pmid,
    page: f.page,
    folio: f.folio,
    doi: doi?.replace(/^http:\/\/(?:dx\.)?doi\.org\//i, ""),
    isbn: serials
      .map((s) => s.replace(/[ -]/g, "").toUpperCase())
      .find((s) => /^(?:\d{9}[\dX]|97[89]\d{10})$/.test(s)),
    issn: serials,
    refs: urls.map((url) => ["", url]),
  });
  // Our curated book exports use a verified family-first author. Recover
  // the catalogue identity only for that edition, never from an RIS ID.
  if (
    record?.format === "book" &&
    !record.doi &&
    !record.edition &&
    !record.reference &&
    !record.page &&
    !record.folio
  ) {
    const matched = curated.find(
      (b) =>
        b.url === record.url &&
        b.title === record.title &&
        b.isbn === record.isbn &&
        b.year === record.year &&
        b.citation?.author === record.author &&
        b.citation?.translator === record.translator,
    );
    if (matched) return cleanRecord(matched);
  }
  return record;
}

// Parse the entire file before the caller starts a storage transaction.
// Accept complete TY…ER records only. Ignore attachments, IDs, private
// notes and tags. Never dereference an imported URL.
export function parseRIS(text, existing = []) {
  if (typeof text !== "string") throw new Error("invalid");
  if (
    text.length > MAX_RIS_BYTES ||
    new TextEncoder().encode(text).length > MAX_RIS_BYTES
  )
    throw new Error("limit");
  if (/[\u0000\ufffd]/u.test(text)) throw new Error("invalid");
  const seen = referenceIndex(existing);
  const records = [];
  let duplicates = 0,
    invalid = 0,
    count = 0,
    fields,
    continuation;
  for (const [line] of text.replace(/^\uFEFF/, "").matchAll(/[^\r\n]+/g)) {
    const tag = /^([a-z0-9]{2})[ \t]+-[ \t]*(.*)$/is.exec(line);
    if (!tag) {
      if (continuation && /^[ \t]/.test(line) && continuation[0].length < 6000)
        continuation[0] += " " + line.trim();
      continue;
    }
    continuation = null;
    const code = tag[1].toUpperCase(),
      value = tag[2].trim();
    if (code === "TY") {
      if (++count > MAX_RIS_RECORDS) throw new Error("limit");
      if (fields) invalid++;
      fields = { TY: [value] };
    } else if (!fields) continue;
    else if (code === "ER") {
      const record = readRecord(fields);
      if (!record) invalid++;
      else if (seen.has(record)) duplicates++;
      else {
        seen.add(record);
        records.push(record);
      }
      fields = null;
    } else if (code === "N1") {
      // Library exports put these two machine-readable numbers in N1.
      // Do not import arbitrary notes or infer a printed page number.
      const hit =
        /(?:^| · )(?:Folio (\d+[rv]?)(?: · )?)?(?:Page \/ image (\d+))?$/.exec(
          value,
        );
      if (hit?.[1]) fields.folio = hit[1];
      if (hit?.[2]) fields.page = hit[2];
    } else if (value && metadata.has(code)) {
      const values = (fields[code] ??= []);
      if (values.length < 100) values.push(value);
      if (values.length === 1 && ["TI", "T1", "CT", "AB"].includes(code))
        continuation = values;
    }
  }
  if (!count) throw new Error("invalid");
  if (fields) invalid++;
  return { records, duplicates, invalid };
}
