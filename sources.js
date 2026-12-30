import {
  catalogueText,
  firstDescription,
  summaryFields,
  subjectTerms,
} from "./catalogue-summary.js";
import { familyCatalogue, familyMatcher, familyKind } from "./genealogy.js";
import { catalogueRequest } from "./catalogue-request.js";
import { serviceAd } from "./service-ads.js";
import { classifyFile } from "./file-media.js";
import { specialties } from "./specialties.js";
import {
  mediaEngines,
  mediaSearch,
  mediaScopes,
  archiveFormat,
  translation,
} from "./media.js";
import { federation, federatedSearch } from "./federation.js";
import { qdlSearch } from "./qdl.js";
import { shops, shopSearch } from "./shops.js";
import { endpoint, researchRows, scopes } from "./research.js";
export const archive = {
  name: "أرشيف الإنترنت",
  kind: "archive",
  enabled: true,
};
export const defaults = [
  archive,
  { name: "المكتبة المفتوحة", kind: "library", enabled: true },
  { name: "Apple Books", kind: "apple", enabled: true },
  { name: "Google Books", kind: "google", enabled: true },
  { name: "Crossref", kind: "crossref", enabled: true },
  { name: "DataCite", kind: "datacite", enabled: true },
  { name: "ROR", kind: "ror", enabled: true },
  ...Object.entries(mediaEngines).map(([kind, name]) => ({
    kind,
    name,
    enabled: true,
  })),
  ...Object.entries(shops).map(([kind, [name]]) => ({
    name,
    kind,
    enabled: true,
  })),
  { name: "مكتبة قطر الرقمية", kind: "qdl", enabled: true },
  ...Object.entries(federation).map(([kind, name]) => ({
    kind,
    name,
    enabled: true,
  })),
];
export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function safe(s) {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch {
    return "";
  }
}
export function link(engine, q) {
  return safe(engine.url.replaceAll("{q}", encodeURIComponent(q)));
}
const clean = (s) => (typeof s === "string" ? s.trim().slice(0, 240) : "");
const slug = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
// Only catalogue descriptions from built-in public providers qualify for
// online translation. Never trust an opt-in field supplied by a custom API.
const publicDescriptions = new Set([
  "archive",
  "google",
  "library",
  "apple",
  "finna",
  "partners",
  "europePMC",
  "crossref",
  "datacite",
  "nasa",
  "openalex",
  "agda",
  "gulfText",
  "cambridge",
  "oxford",
  "nara",
  "globalDocs",
]);
export function normalize(x, provider) {
  const title = clean(x.title),
    author = clean(x.author),
    code = clean(x.code).replace(/[^0-9X]/g, "");
  const url = safe(x.url);
  if (!title || !url) return null;
  // Retain the original record ID for bookmarks saved before file detection.
  const format =
    x.format === "image" ||
    (["audio", "video"].includes(x.format) &&
      x.id === "web-" + encodeURIComponent("records-" + url))
      ? "records"
      : Object.hasOwn(scopes, x.format) || x.format === "research"
        ? x.format
        : "book";
  const used = x.condition === "used" && format === "book";
  const id =
    (used ? "web-used-" : "web-") +
    encodeURIComponent(
      format +
        "-" +
        ((format === "translations" ? url : code) ||
          (format === "ebook" && slug(author) && slug(title)
            ? slug(title) + "-" + slug(author)
            : format === "records" &&
                /^https:\/\/agda\.ae\/(?:ar|en)\/archives\/TNA\/[A-Z0-9]+\/\d+\/\d+[A-Z]?(?:[?#]|$)/.test(
                  url,
                )
              ? url.split(/[?#]/)[0]
              : url)),
    );
  const offers = [];
  if (Number.isFinite(x.price) && x.price >= 0 && /^[A-Z]{3}$/.test(x.currency))
    offers.push([
      clean(x.source),
      x.price,
      url,
      x.currency,
      Number.isFinite(Date.parse(x.checked))
        ? new Date(x.checked).toISOString()
        : new Date().toISOString(),
      Boolean(x.failed),
      used ? clean(x.grade) : "",
    ]);
  const direct = firstDescription(x.summary);
  const abstract = direct ? "" : firstDescription(x.abstract);
  const summary = direct || abstract || firstDescription(x.description);
  const summaryKind = direct
    ? x.summaryKind
    : abstract
      ? "abstract"
      : "description";
  const fields = summaryFields(
    { summaryKind, subjects: x.subjects ?? x.subject },
    summary,
  );
  const publicText =
    publicDescriptions.has(provider) &&
    summary &&
    !["notice", "metadata", "extract"].includes(fields.summaryKind);
  return classifyFile({
    id,
    title,
    author,
    code,
    format,
    ...(format === "genealogy" || x.familyKind === "mention"
      ? { familyKind: familyKind(x) }
      : {}),
    condition: used ? "used" : "",
    category:
      (x.format === "image" ? "صورة" : clean(x.category)) ||
      (format === "ebook"
        ? "كتاب إلكتروني"
        : format === "book"
          ? "كتاب"
          : "سجل أرشيفي"),
    type:
      format === "research"
        ? "أبحاث ومواد علمية"
        : format === "book" || format === "ebook"
          ? "الكتب"
          : scopes[format],
    work: /^\/works\/OL\d+W$/.test(x.work) ? x.work : "",
    publisher: clean(x.publisher),
    ...(x.doi ? { doi: clean(x.doi) } : {}),
    ...(/^[1-9]\d{0,8}$/.test(String(x.pmid || "")) && {
      pmid: String(x.pmid),
    }),
    dateRange: clean(x.dateRange),
    ...(publicText ? { publicSummary: true } : {}),
    summary,
    ...fields,
    excerpt: catalogueText(x.excerpt, 240),
    alternate: clean(x.alternate),
    repository: clean(x.repository),
    ...(x.reference ? { reference: clean(x.reference) } : {}),
    matchedPage:
      Number.isSafeInteger(x.matchedPage) && x.matchedPage > 0
        ? x.matchedPage
        : 0,
    language: clean(x.language),
    year: clean(String(x.year || "")).slice(0, 4),
    cover: safe(x.cover),
    offers,
    refs: [[clean(x.source), url]],
  });
}
export async function search(engine, query, signal, key, options) {
  const { page, scope, work, country } = options;
  if (engine.kind === "genealogyIndex") {
    const { rows, more, cursor } = await familyCatalogue(
      engine.providers,
      query,
      options,
      engine.cursor,
    );
    signal.throwIfAborted();
    return { items: rows.map(normalize).filter(Boolean), more, cursor };
  }
  if (Object.hasOwn(mediaEngines, engine.kind)) {
    const { rows, more } = await mediaSearch(
      engine.kind,
      query,
      signal,
      options,
    );
    return {
      more,
      items: rows
        .map((x) => normalize({ ...x, source: engine.name }, engine.kind))
        .filter(Boolean),
    };
  }
  if (Object.hasOwn(federation, engine.kind)) {
    const { rows, cursor, more, note, partial } = await federatedSearch(
      engine,
      query,
      signal,
      options,
    );
    return {
      cursor,
      more,
      note,
      partial,
      items: rows
        .map((x) => {
          const row = normalize(
            {
              ...x,
              dateRange: [
                "agda",
                "gulfText",
                "british",
                "blIndex",
                "oxford",
              ].includes(engine.kind)
                ? x.publisher
                : x.dateRange,
              format:
                x.format ||
                (engine.kind === "libraryIndex" && scope === "book"
                  ? "book"
                  : scope === "manuscript"
                    ? "manuscript"
                    : "records"),
              source:
                engine.kind === "gulfText" ? x.source : x.source || engine.name,
            },
            engine.kind,
          );
          if (!row) return null;
          if (["guides", "fulltext", "lawText"].includes(engine.kind)) {
            const fullTextQuery = x.fullTextQuery || query;
            return {
              ...row,
              fullTextQuery,
              ...(x.scanVolume && { scanVolume: x.scanVolume }),
              ...(x.pageContext && { pageContext: x.pageContext }),
              proof:
                (engine.kind === "lawText"
                  ? "كلمات في الفقرة"
                  : "كلمات في الصفحة أو الوثيقة") +
                " · " +
                fullTextQuery,
            };
          }
          return ["europePMC", "blIndex"].includes(engine.kind) ||
            (row.matchedPage && !query.trim().includes(" "))
            ? { ...row, fullTextQuery: query }
            : row;
        })
        .filter(Boolean),
    };
  }
  if (engine.kind === "qdl") {
    const { rows, more } = await qdlSearch(query, page, scope, signal);
    return {
      more,
      items: rows
        .map((row) => normalize({ ...row, source: engine.name }))
        .filter(Boolean),
    };
  }
  if (Object.hasOwn(shops, engine.kind)) {
    const { rows, next } = await shopSearch(
      engine.kind,
      query,
      signal,
      engine.cursor,
      options.code,
    );
    return {
      items: rows
        .map((row) => normalize({ ...row, source: engine.name }))
        .filter(Boolean),
      more: !!next,
      cursor: next,
    };
  }
  const text = query.replace(/[\"\u0000-\u001f]/g, " ").trim();
  const archiveTerm = (text) =>
    /^\d{10,13}$/.test(text)
      ? 'isbn:"' + text + '"'
      : '(title:"' +
        text +
        '" OR creator:"' +
        text +
        '" OR description:"' +
        text +
        '" OR identifier:"' +
        text +
        '" OR subject:"' +
        text +
        '")';
  const en =
    engine.kind === "archive" &&
    (Object.hasOwn(mediaScopes, scope) || Object.hasOwn(specialties, scope)) &&
    translation(text);
  const term = en
    ? "(" + archiveTerm(text) + " OR " + archiveTerm(en) + ")"
    : archiveTerm(text);
  const url =
    engine.kind === "json"
      ? link(engine, query)
      : endpoint(engine.kind, text, term, options, key);
  if (!url) throw Error();
  const data = await catalogueRequest(engine.kind, url, {
    signal,
    credentials: "omit",
    referrerPolicy: key ? "origin" : "no-referrer",
    cache: "no-store",
  });
  let rows;
  if (engine.kind === "archive") {
    const value = (x) => (Array.isArray(x) ? x.join("، ") : x);
    rows = data.response.docs
      .filter((d) => !serviceAd(value(d.title)))
      .map((d) => ({
        title: value(d.title)?.replaceAll("_", " "),
        author: value(d.creator),
        summary: value(d.description),
        subjects: d.subject,
        language: value(d.language),
        format: archiveFormat(d, scope),
        category:
          value(d.subject) ||
          specialties[scope] ||
          mediaScopes[scope] ||
          (d.mediatype === "image" ? "صورة" : "مادة رقمية"),
        year: d.year,
        publisher: value(d.publisher),
        url: "https://archive.org/details/" + encodeURIComponent(d.identifier),
        cover:
          "https://archive.org/services/img/" +
          encodeURIComponent(d.identifier),
      }));
  } else if (engine.kind === "library" && work)
    rows = data.entries.map((d) => ({
      title: d.title,
      summary: d.description,
      excerpt: firstDescription(d.first_sentence),
      subjects: d.subjects,
      format: "translations",
      category: "طبعة",
      publisher: d.publishers?.join("، "),
      year: d.publish_date?.match(/\d{4}/)?.[0],
      language: d.languages?.map((l) => l.key.split("/").pop()).join(", "),
      code: d.isbn_13?.[0],
      url: "https://openlibrary.org" + d.key,
      cover:
        d.covers?.[0] > 0
          ? "https://covers.openlibrary.org/b/id/" + d.covers[0] + "-M.jpg"
          : "",
    }));
  else if (engine.kind === "library")
    rows = data.docs.map((d) => {
      const edition =
        options.language &&
        d.editions?.docs?.find((e) => e.language?.includes(options.language));
      return {
        title: edition?.title || d.title,
        category: edition ? d.title : "كتاب",
        work: d.key,
        subjects: d.subject,
        // A work's opening sentence can differ from a particular translation.
        excerpt: firstDescription((edition || d).first_sentence),
        language: (edition?.language || d.language)?.join(", "),
        author: d.author_name?.join("، "),
        year: edition
          ? (edition.publish_year ??
            (scope !== "translations" ? d.first_publish_year : ""))
          : d.first_publish_year,
        url: "https://openlibrary.org" + (edition?.key || d.key),
        cover:
          edition?.cover_i || d.cover_i
            ? "https://covers.openlibrary.org/b/id/" +
              (edition?.cover_i || d.cover_i) +
              "-M.jpg"
            : "",
      };
    });
  else if (engine.kind === "apple")
    rows = data.results.map((d) => ({
      title: d.trackName,
      author: d.artistName,
      summary: d.description,
      subjects: d.genres,
      price: d.price,
      currency: d.currency,
      year: d.releaseDate,
      url: d.trackViewUrl,
      cover: d.artworkUrl100?.replace("100x100", "300x300"),
      format: "ebook",
    }));
  else if (engine.kind === "google")
    rows = (data.items || []).map((d) => {
      const v = d.volumeInfo,
        s = d.saleInfo;
      return {
        title: v.title,
        author: v.authors?.join("، "),
        year: v.publishedDate,
        language: v.language,
        publisher: v.publisher,
        summary: v.description,
        subjects: v.categories,
        excerpt: d.searchInfo?.textSnippet,
        code: v.industryIdentifiers?.find((i) => i.type === "ISBN_13")
          ?.identifier,
        cover: v.imageLinks?.thumbnail?.replace(/^http:/, "https:"),
        url: (s?.buyLink || v.infoLink)?.replace(/^http:/, "https:"),
        price: s?.saleability === "FREE" ? 0 : s?.retailPrice?.amount,
        currency: s?.retailPrice?.currencyCode || "USD",
        format: s?.isEbook ? "ebook" : "book",
      };
    });
  else rows = researchRows(engine.kind, data) ?? data.results;
  const total =
    data.response?.numFound ??
    data.numFound ??
    data.size ??
    data.totalItems ??
    data.message?.["total-results"] ??
    data.meta?.total ??
    data.number_of_results;
  const more =
    rows.length > 0 &&
    page * 20 < total &&
    !["apple", "json"].includes(engine.kind);
  if (scope === "genealogy" && engine.kind === "archive") {
    const score = familyMatcher(query, options);
    rows = rows.filter((row) => score(row) >= 0);
  }
  const source =
    engine.kind === "apple"
      ? engine.name + " · " + country.toUpperCase()
      : engine.name;
  return {
    more,
    items: rows
      .map((x) => normalize({ ...x, source }, engine.kind))
      .filter(Boolean)
      .filter(
        (x) => engine.kind !== "json" || scope === "all" || scope === x.format,
      ),
  };
}
// A single display card may group providers with different dates or snippets.
// Keep each observation paired with its source while the card is live. The
// refs array survives card spreads and does not add fields to saved searches.
const origins = new WeakMap();
export function crossCheckRows(
  cards,
  { source = "", accept = () => true, protectMerged = false } = {},
) {
  const rows = [];
  for (const card of cards) {
    const live = origins.get(card.refs);
    // A restored composite may only have the name of the first provider.
    // Its merged excerpt cannot be safely attributed to that catalogue.
    const originals =
      live ||
      (protectMerged && card.refs?.length > 1
        ? [
            {
              ...card,
              refs: card.refs.slice(0, 1),
              excerpt: "",
              passages: [],
              summary: "",
              pageEvidence: "",
              unattributed: true,
            },
          ]
        : [card]);
    for (const row of originals) {
      if (!accept(row)) continue;
      if (!source) {
        rows.push(row);
        continue;
      }
      // A saved card may only have the merged metadata. Its secondary
      // catalogue links cannot establish who supplied the displayed text.
      if (row.refs?.[0]?.[0] !== source) continue;
      rows.push(
        row.refs.length > 1
          ? { ...row, refs: row.refs.filter(([name]) => name === source) }
          : row,
      );
    }
  }
  return rows;
}
// Keep the selected text, attribution type and permission for translation
// together. A matched page's boilerplate must not displace a real abstract.
function contentRank(row) {
  if (!row.summary) return 0;
  if (row.brief?.[0] === row.summary) return 5;
  switch (row.summaryKind) {
    case "abstract":
      return 4;
    case "notice":
      return 1;
    case "metadata":
      return 1;
    case "extract":
      return 2;
    default:
      return 3;
  }
}
export function mergeSummary(target, source) {
  const rank = contentRank(source);
  const current = contentRank(target);
  if (
    rank > current ||
    (rank && rank === current && source.matchedPage && rank < 5)
  ) {
    target.summary = source.summary;
    if (source.summaryKind) target.summaryKind = source.summaryKind;
    else delete target.summaryKind;
    if (source.publicSummary === true) target.publicSummary = true;
    else delete target.publicSummary;
    if (rank === 5) target.brief = source.brief;
  }
  if (Array.isArray(source.subjects) && source.subjects.length) {
    target.subjects = subjectTerms([
      ...(target.subjects || []),
      ...source.subjects,
    ]);
  }
}
export function merge(rows) {
  const books = [];
  rows = [...rows].sort(
    (a, b) => Number(Boolean(b.code)) - Number(Boolean(a.code)),
  );
  for (const row of rows) {
    const match = books.find(
      (b) =>
        b.id === row.id ||
        (b.format === "ebook" &&
          row.format === "ebook" &&
          b.author &&
          slug(b.author) === slug(row.author) &&
          slug(b.title) === slug(row.title) &&
          (!b.code || !row.code)),
    );
    const original = origins.get(row.refs) || [row];
    if (!match) {
      const refs = [...row.refs];
      origins.set(refs, original.slice());
      books.push({ ...row, refs, offers: [...row.offers] });
      continue;
    }
    origins.get(match.refs).push(...original);
    if (row.work) match.work = row.work;
    if (row.alternate) match.alternate = row.alternate;
    if (row.matchedPage && !match.passages) match.matchedPage = row.matchedPage;
    if (row.passages?.length && !match.passages) {
      for (const key of [
        "passages",
        "matchedPage",
        "fullTextQuery",
        "excerpt",
        "proof",
      ])
        match[key] = row[key];
    }
    if (row.fullTextQuery && !match.fullTextQuery) {
      match.fullTextQuery = row.fullTextQuery;
      if (row.proof) match.proof = row.proof;
    }
    mergeSummary(match, row);
    for (const key of ["refs", "offers"])
      for (const entry of row[key])
        if (
          !match[key].some((x) =>
            key === "refs"
              ? x[1] === entry[1] && x[0] === entry[0]
              : x[2] === entry[2],
          )
        )
          match[key].push(entry);
  }
  return books;
}
