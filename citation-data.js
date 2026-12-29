import { language2 } from "./advanced.js";

// An ISSN directory entry identifies the serial itself. A journal result
// may instead be an individual article. Never assign an article to a
// periodical solely because it has an ISSN.
const types = new Map(
  Object.entries({
    book: "book",
    ebook: "book",
    manual: "book",
    translations: "book",
    chapter: "chapter",
    serial: "periodical",
    journal: "article-journal",
    newspaper: "article-newspaper",
    magazine: "article-magazine",
    reference: "entry",
    report: "report",
    thesis: "thesis",
    manuscript: "manuscript",
    webhistory: "webpage",
    webpage: "webpage",
    map: "map",
    maps: "map",
    image: "graphic",
    plans: "graphic",
    photograph: "graphic",
    aerial: "graphic",
    audio: "song",
    radio: "broadcast",
    television: "broadcast",
    video: "motion_picture",
    patents: "patent",
    datasets: "dataset",
  }),
);

// CSL processors can interpret inline formatting. Only pass plain fields
// to the processor, even for metadata restored from another browser.
function text(value) {
  return String(value ?? "")
    .replace(/<!--[\s\S]*?-->|<\/?[a-z][^<>]*>/gi, "")
    .replace(/\s+/gu, " ")
    .trim();
}
function known(value) {
  const s = text(value);
  return /^(?:unknown|n\/?a|n\.?d\.?|غير (?:معروف|محدد|متاح)|مجهول|دون تاريخ|[-–—])$/i.test(
    s,
  )
    ? ""
    : s;
}
function names(raw, verified) {
  const value = known(verified) || known(raw);
  if (!value) return;
  const list = value
    .split(/\s+\|\s+/)
    .filter(Boolean)
    .map((entry) => {
      // Some feeds concatenate several complete names with commas. Preserve
      // ambiguous strings, institutions, and undivided names as supplied.
      const parts = entry.split(",").map((s) => s.trim());
      if (parts.length === 2 && parts.every(Boolean)) {
        const [family, given] = parts;
        const ambiguous =
          (/\s/.test(family) && /\s/.test(given)) ||
          /\d|،|\b(?:university|institute|department|ministry|office|association|organization|committee|council|bank|inc|ltd)\b/i.test(
            entry,
          );
        if (verified || !ambiguous) return { family, given };
      }
      return { literal: entry };
    });
  if (list.length) return list;
}
function issued(value) {
  // Keep the whole date statement when the record is approximate or
  // covers a period. Its leading digits are not a publication date.
  const digits = value.replace(/[٠-٩۰-۹]/g, (c) =>
    String(c.charCodeAt(0) & 15),
  );
  const iso =
    /^([1-9]\d{2,3})(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/.exec(
      digits,
    );
  if (iso) {
    const parts = iso.slice(1).filter(Boolean).map(Number);
    if (
      parts.length < 3 ||
      new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDate() ===
        parts[2]
    )
      return { "date-parts": [parts] };
  }
  return { literal: value };
}

// Historic catalogue adapters also use their author and publisher columns
// to display shelfmarks, dates and repositories. Do not cite these as people.
function provenance(r, url) {
  let author = known(r.author),
    publisher = known(r.publisher),
    reference = text(r.reference);
  const host = url ? new URL(url).hostname.replace(/^www\./, "") : "";
  const source = text(r.source);
  let date = known(r.dateRange) || known(r.year);
  let archive = "";
  const gulf = host === "agda.ae" || host === "qdl.qa";
  const fromPages =
    gulf && !!r.dateRange && !!r.page && /\d/.test(author) && !reference;
  const catalogue =
    host === "agda.ae" ||
    host === "searcharchives.bl.uk" ||
    host === "cudl.lib.cam.ac.uk";
  if (
    !reference &&
    author &&
    (fromPages || (catalogue && /\d/.test(author)) || /^NAID \d+$/.test(author))
  ) {
    reference = author;
    author = "";
  }
  if (!reference && host === "qdl.qa" && /\d/.test(r.category))
    reference = text(r.category);
  if (reference === author) author = "";
  if (fromPages) {
    archive = publisher;
    publisher = "";
  } else if (catalogue && reference && publisher && /\d/.test(publisher)) {
    if (!date) date = publisher;
    publisher = "";
  }
  if (
    !archive &&
    (reference || r.format === "records" || r.format === "manuscript")
  )
    archive = source;
  return { author, publisher, date, reference, archive, source };
}

export function toCslItem(record, id) {
  const title = text(record?.title);
  if (!title || typeof id !== "string" || !id.trim())
    throw new TypeError("Missing CSL title or identifier");
  const item = { id, type: types.get(record.format) || "document", title };
  const url = record.url;
  const { author, publisher, reference, date, archive, source } = provenance(
    record,
    url,
  );
  const authors = names(author, record.citation?.author);
  const translators = names(record.translator, record.citation?.translator);
  if (authors) item.author = authors;
  if (translators) item.translator = translators;
  if (date) item.issued = issued(date);
  if (publisher) item.publisher = publisher;
  if (source) item.source = source;
  if (archive) item.archive = archive;
  if (reference) item.archive_location = reference;
  if (url) item.URL = url;
  if (record.doi) item.DOI = text(record.doi);
  if (record.pmid) item.PMID = record.pmid;
  if (record.isbn) item.ISBN = record.isbn;
  if (record.issn?.length) item.ISSN = record.issn.join(", ");
  if (record.edition) item.edition = text(record.edition);
  if (record.language)
    item.language = language2(record.language) || text(record.language);

  if (item.type === "article-journal" && !record.containerTitle) {
    // Some curated reading lists supply the full journal citation as one
    // string, for example "Long Range Planning, 14(4), 76–89".
    const journal =
      /^(.+), (\d+)(?:\((\d+)\))?, (\d+[-–]\d+)$/.exec(source) ||
      /^(.+)، مجلد (\d+)، عدد (\d+)، ص (\d+[-–]\d+)$/.exec(source);
    if (journal) {
      item["container-title"] = journal[1];
      item.volume = journal[2];
      if (journal[3]) item.issue = journal[3];
      item.page = journal[4];
      if (publisher === source) delete item.publisher;
    }
  }
  // RIS can supply just a journal name and issue, or a book chapter
  // with printed pagination. Preserve each known field independently.
  if (record.containerTitle)
    item["container-title"] = text(record.containerTitle);
  if (record.publicationVolume) item.volume = text(record.publicationVolume);
  if (record.issueNumber) item.issue = text(record.issueNumber);
  if (record.firstPage) {
    item.page = text(record.firstPage);
    if (record.lastPage && record.firstPage !== record.lastPage)
      item.page += "–" + text(record.lastPage);
  }
  // Scan indexes, folios and course assignments are citation locators, not
  // printed page spans. Preserve them in CSL's designated custom data field.
  const location = {};
  for (const key of ["page", "folio", "locator"]) {
    const value = text(record[key]);
    if (value) location[key] = value;
  }
  if (Object.keys(location).length) item.custom = { eArchive: location };
  return item;
}
