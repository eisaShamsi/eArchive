import { firstDescription, openAlexAbstract } from "./catalogue-summary.js";
import { catalogueRequest } from "./catalogue-request.js";
import { canonicalISBN, cleanRecord } from "./library-records.js";
import { featuredBooks } from "./featured-books.js";
import books from "./catalog.json" with { type: "json" };

// Accept one identifier only. A pasted URL is parsed for its identifier,
// never fetched. Typed prefixes cannot silently turn into another ID type.
export function parseIdentifier(raw, hint = "auto") {
  if (Number.isSafeInteger(raw) && raw > 0) raw = String(raw);
  if (typeof raw !== "string" || raw.length > 2048) return null;
  let s = raw
    .normalize("NFKC")
    .trim()
    .replace(/[٠-٩۰-۹]/gu, (c) => String(c.charCodeAt(0) & 15));
  if (!s || /[\p{Cc}\p{Cf}\p{Cs}\\]/u.test(s)) return null;
  const kind = String(hint).toLowerCase();
  if (kind === "auto" || kind === "doi") {
    let value = s.replace(/^doi(?:\s*:\s*|\s+)/i, "");
    const url = /^https?:\/\/(?:dx\.)?doi\.org\/([^?#]+)(?:[?#].*)?$/i.exec(
      value,
    );
    if (url) {
      try {
        value = decodeURIComponent(url[1]);
      } catch {
        return null;
      }
    }
    if (
      value.length <= 512 &&
      /^10\.\d{4,9}\/[^\s\p{C}?#\\]+$/iu.test(value) &&
      !/(?:^|\/)\.{1,2}(?:\/|$)/.test(value)
    ) {
      return { kind: "doi", value: value.toLowerCase() };
    }
  }
  if (kind === "auto" || kind === "pmid") {
    const input = s.replace(/^(?:pmid|pubmed(?: id)?)(?:\s*:\s*|\s+)/i, "");
    const url =
      /^https?:\/\/(?:pubmed\.ncbi\.nlm\.nih\.gov\/|(?:www\.)?ncbi\.nlm\.nih\.gov\/pubmed\/)(\d+)\/?(?:[?#].*)?$/i.exec(
        input,
      );
    const value = url?.[1] || input;
    if (/^[1-9]\d{0,8}$/.test(value)) return { kind: "pmid", value };
  }
  if (kind === "auto" || kind === "isbn") {
    s = s.replace(/[\u2010-\u2015\u2212]/gu, "-");
    const prefix =
      /^(?:(?:urn:)?isbn(?:[\s-]?(10|13))?|ردمك|الرقم الدولي المعياري للكتاب)(?:\s*:\s*|\s+)/i.exec(
        s,
      );
    const number = s.slice(prefix?.[0].length || 0);
    if (number.startsWith("-") || number.endsWith("-")) return null;
    const digits = number.replace(/[ -]/g, "");
    if (
      !/^(?:\d{9}[\dX]|\d{13})$/i.test(digits) ||
      (prefix?.[1] && digits.length !== Number(prefix[1]))
    )
      return null;
    const value = canonicalISBN(digits);
    if (value) return { kind: "isbn", value };
  }
  return null;
}

function plain(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}
function titled(main, subtitle) {
  const title = plain(main),
    extra = plain(subtitle);
  if (!title || !extra || title.includes(extra)) return title;
  return title + " — " + extra;
}
function authors(list) {
  return list
    ?.map((a) => {
      if (typeof a === "string") return plain(a);
      const family = a.family || a.familyName || a.lastName;
      const given = a.given || a.givenName || a.firstName;
      return plain(
        family
          ? [family, given].filter(Boolean).join(", ")
          : a.name || a.collectiveName || a.fullName,
      );
    })
    .filter(Boolean)
    .join(" | ");
}
function pages(value) {
  const [firstPage, lastPage] = plain(value).split(
    /\s*[-–—]\s*(?=\d|[a-z]+\d)/i,
    2,
  );
  return { firstPage, lastPage };
}
const year = (date) => String(date || "").match(/\b[1-9]\d{3}\b/)?.[0];
const doi = (value) => parseIdentifier(value, "doi")?.value;
function format(type) {
  switch (type) {
    case "journal-article":
    case "JournalArticle":
      return "journal";
    case "book-chapter":
    case "book-section":
    case "BookChapter":
      return "chapter";
    case "monograph":
    case "edited-book":
    case "book":
    case "Book":
      return "book";
    case "dissertation":
    case "Dissertation":
      return "thesis";
    case "report":
    case "Report":
      return "report";
    case "dataset":
    case "Dataset":
      return "datasets";
    default:
      return "research";
  }
}

function crossref(data, id) {
  const r = data.message;
  if (doi(r?.DOI) !== id) return;
  return {
    doi: id,
    format: format(r.type),
    title: titled(r.title?.[0], r.subtitle?.[0]),
    author: authors(r.author),
    publisher: plain(r.publisher),
    containerTitle: plain(r["container-title"]?.[0]),
    publicationVolume: r.volume,
    issueNumber: r.issue,
    ...pages(r.page),
    year: (r.published || r.issued)?.["date-parts"]?.[0]?.[0],
    edition: r["edition-number"],
    language: r.language,
    issn: r.ISSN,
    isbn: r.ISBN?.find((v) => canonicalISBN(v)),
    summary: firstDescription(r.abstract),
    summaryKind: "abstract",
  };
}
function datacite(data, id) {
  const r = data.data?.attributes;
  if (
    !r ||
    doi(r.doi || data.data.id) !== id ||
    (data.data.id && doi(data.data.id) !== id)
  )
    return;
  return {
    doi: id,
    format: format(r.types?.resourceTypeGeneral),
    title: plain(r.titles?.[0]?.title),
    author: authors(r.creators),
    publisher: plain(r.publisher?.name || r.publisher),
    year: r.publicationYear,
    language: r.language,
    containerTitle: plain(r.container?.title),
    publicationVolume: r.container?.volume,
    issueNumber: r.container?.issue,
    firstPage: r.container?.firstPage,
    lastPage: r.container?.lastPage,
    summary: firstDescription(
      r.descriptions?.find(
        (d) => d.descriptionType === "Abstract" && d.description?.trim(),
      )?.description,
    ),
    summaryKind: "abstract",
  };
}

function openLibrary(data, id) {
  const r = data["ISBN:" + id],
    ids = r?.identifiers;
  // The API can return a related edition. Require an ISBN from the
  // actual record, independent of the query key.
  if (
    !ids ||
    ![ids.isbn_13, ids.isbn_10].flat().some((v) => canonicalISBN(v) === id)
  )
    return;
  return {
    format: "book",
    isbn: id,
    title: titled(r.title, r.subtitle),
    author: authors(r.authors),
    publisher: authors(r.publishers),
    year: year(r.publish_date),
    summary: firstDescription(r.description),
    summaryKind: "description",
    edition: r.edition_name,
    url: "https://openlibrary.org/isbn/" + id,
  };
}
function googleBooks(data, id) {
  const r = data.items?.find((item) =>
    item.volumeInfo?.industryIdentifiers?.some(
      (i) =>
        /^ISBN_(10|13)$/.test(i.type) && canonicalISBN(i.identifier) === id,
    ),
  )?.volumeInfo;
  if (!r) return;
  return {
    format: "book",
    isbn: id,
    title: titled(r.title, r.subtitle),
    author: authors(r.authors),
    publisher: plain(r.publisher),
    year: year(r.publishedDate),
    language: r.language,
    summary: firstDescription(r.description),
    summaryKind: "description",
    url: "https://books.google.com/books?vid=ISBN" + id,
  };
}
function pubmedLinks(id, identifier) {
  return {
    pmid: id,
    format: "journal",
    url: "https://pubmed.ncbi.nlm.nih.gov/" + id + "/",
    doi: identifier,
    refs: identifier ? [["DOI", "https://doi.org/" + identifier]] : [],
  };
}
function europePMC(data, id) {
  const r = data.resultList?.result?.find(
    (item) =>
      item.source === "MED" &&
      String(item.pmid || item.id) === id &&
      (!item.id || String(item.id) === id),
  );
  if (!r) return;
  const j = r.journalInfo;
  return {
    ...pubmedLinks(id, doi(r.doi)),
    title: plain(r.title),
    author: authors(r.authorList?.author) || plain(r.authorString),
    year: r.pubYear,
    containerTitle: plain(j?.journal?.title || j?.journal?.medlineAbbreviation),
    publicationVolume: j?.volume,
    issueNumber: j?.issue,
    ...pages(r.pageInfo),
    issn: [j?.journal?.issn, j?.journal?.essn],
    language: r.language,
    summary: firstDescription(r.abstractText),
    summaryKind: "abstract",
  };
}
function pubmed(data, id) {
  const r = data.result?.[id];
  if (
    !r ||
    String(r.uid) !== id ||
    r.error ||
    r.articleids?.some((i) => i.idtype === "pubmed" && String(i.value) !== id)
  )
    return;
  return {
    ...pubmedLinks(
      id,
      doi(r.articleids?.find((i) => i.idtype === "doi")?.value),
    ),
    title: plain(r.title),
    author: authors(r.authors),
    year: year(r.pubdate || r.epubdate),
    containerTitle: plain(r.fulljournalname || r.source),
    publicationVolume: r.volume,
    issueNumber: r.issue,
    ...pages(r.pages),
    issn: [r.issn, r.essn],
    language: r.lang?.[0],
  };
}

function openAlex(data, id) {
  if (doi(data?.doi) !== id) return;
  return {
    title: plain(data.title),
    doi: id,
    summary: firstDescription(openAlexAbstract(data)),
    summaryKind: "abstract",
  };
}
function providers({ kind, value }) {
  if (kind === "doi")
    return [
      [
        "Crossref",
        "crossref",
        "https://api.crossref.org/works/" + encodeURIComponent(value),
        crossref,
      ],
      [
        "DataCite",
        "datacite",
        "https://api.datacite.org/dois/" +
          value.split("/").map(encodeURIComponent).join("/"),
        datacite,
      ],
    ];
  if (kind === "isbn")
    return [
      [
        "Open Library",
        "openlibrary",
        "https://openlibrary.org/api/books?bibkeys=ISBN%3A" +
          value +
          "&jscmd=data&format=json",
        openLibrary,
      ],
      [
        "Google Books",
        "google",
        "https://www.googleapis.com/books/v1/volumes?q=isbn%3A" +
          value +
          "&maxResults=5",
        googleBooks,
      ],
    ];
  return [
    [
      "Europe PMC",
      "europepmc",
      "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID%3A" +
        value +
        "+AND+SRC%3AMED&format=json&resultType=core&pageSize=1",
      europePMC,
    ],
    [
      "PubMed",
      "pubmed",
      "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=" +
        value +
        "&retmode=json",
      pubmed,
    ],
  ];
}

// Reference imports can use metadata-only hits. An explicit summary lookup
// continues to the next provider until the matching edition has actual prose.
function usableSummary(record) {
  const s = record.summary;
  return !!(
    s &&
    s !== record.title &&
    /\p{L}/u.test(s) &&
    !/^(?:n\/?a|none|null|(?:no |without )?(?:abstract|description|summary)(?: (?:not )?available)?[.]?|https?:\/\/\S+)$/i.test(
      s,
    )
  );
}
export async function resolveIdentifier(
  id,
  { signal, requireSummary = false } = {},
) {
  signal?.throwIfAborted();
  const parsed = parseIdentifier(id?.value, id?.kind);
  if (!parsed || id.kind !== parsed.kind) throw Error("invalid");
  const { kind, value } = parsed;
  if (kind === "isbn") {
    const local = [...featuredBooks, ...books].find(
      (r) => canonicalISBN(r.isbn || r.code) === value,
    );
    const record = local && cleanRecord(local);
    if (record && (!requireSummary || usableSummary(record)))
      return { record, provider: "eArchive" };
  }
  const attempts = providers(parsed);
  if (requireSummary && kind === "doi")
    attempts.push([
      "OpenAlex",
      "openalex",
      "https://api.openalex.org/works/https://doi.org/" +
        value.split("/").map(encodeURIComponent).join("/") +
        "?select=doi,title,abstract_inverted_index",
      openAlex,
    ]);
  let unavailable = false,
    timedOut = false;
  for (const [provider, key, url, map] of attempts) {
    signal?.throwIfAborted();
    // PubMed eSummary has citation metadata but no abstract. Europe PMC
    // above is the abstract-bearing MED endpoint for this PMID.
    if (requireSummary && key === "pubmed") continue;
    const timeout = AbortSignal.timeout(9000);
    try {
      const data = await catalogueRequest(key, url, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      signal?.throwIfAborted();
      timeout.throwIfAborted();
      const raw = map(data, value);
      if (!raw) continue;
      const record = cleanRecord({ ...raw, source: provider });
      if (
        record &&
        record[kind] === value &&
        (!requireSummary || usableSummary(record))
      )
        return { record, provider };
    } catch (err) {
      signal?.throwIfAborted();
      if (timeout.aborted || err?.name === "TimeoutError") timedOut = true;
      if (!["404", "410"].includes(err.message)) unavailable = true;
    }
  }
  if (requireSummary && timedOut) throw Error("timeout");
  throw Error(unavailable ? "network" : "notFound");
}
