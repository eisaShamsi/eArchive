import { archiveLink, textSource } from "./reader-links.js";
import { fold } from "./search-intent.js";
import { preciseMention } from "./comparison-subject.js";

const digits = (s) =>
  s
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const key = (value) =>
  digits(String(value ?? ""))
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function doiKey(value) {
  if (typeof value !== "string") return;
  let id = value.trim().replace(/^doi:\s*/i, "");
  if (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(id)) {
    try {
      id = decodeURIComponent(new URL(id).pathname.slice(1));
    } catch {
      return;
    }
  }
  if (/^10\.\d{4,9}\/[^\s?#\p{Cc}]+$/u.test(id))
    return "doi:" + id.toLowerCase();
}

// Compare only check-digit-verified book numbers. An arbitrary product code
// with a similar length must not link unrelated publications across catalogues.
function isbnKey(value) {
  let number = digits(String(value ?? ""))
    .trim()
    .replace(/^isbn(?:[- ]?(?:10|13))?[:\s]+/i, "")
    .replace(/[\s\p{Pd}]/gu, "")
    .toUpperCase();
  if (/^\d{9}[\dX]$/.test(number)) {
    if (/^(\d)\1+$/.test(number)) return;
    const sum = [...number].reduce(
      (n, c, i) => n + (10 - i) * (c === "X" ? 10 : Number(c)),
      0,
    );
    if (sum % 11) return;
    number = "978" + number.slice(0, 9);
  } else if (!/^(?:978\d|979[1-9])\d{9}$/.test(number)) return;
  const prefix = number.slice(0, 12);
  const sum = [...prefix].reduce(
    (n, c, i) => n + Number(c) * (i % 2 ? 3 : 1),
    0,
  );
  const canonical = prefix + ((10 - (sum % 10)) % 10);
  if (number.length === 12 || number === canonical) return "isbn:" + canonical;
}

const googleBooks = /^(?:books|play)\.google\.(?:com|(?:co\.|com\.)?[a-z]{2})$/;

function catalogueKey(url, host, path) {
  if (host === "archive.org") {
    const item =
      archiveLink(url.href)?.id || path.match(/^\/download\/([\w.-]+)\//)?.[1];
    if (item) return "ia:" + item;
  }
  if (host === "agda.ae") {
    url.hostname = host;
    const piece = textSource(url.href)?.id;
    if (piece) return "tna:" + piece;
  }
  if (host === "qdl.qa") {
    const item = path.match(/\/archive\/81055\/(vdc_[\w.]+)\/?$/i)?.[1];
    if (item) return "qdl:" + item.toLowerCase();
  }
  if (/^(?:dx\.)?doi\.org$/.test(host)) return doiKey(url.href);
  if (host === "openlibrary.org") {
    const id = path.match(/^\/(?:works|books)\/(OL\d+[WM])(?:\/|$)/)?.[1];
    if (id) return "ol:" + id;
    return isbnKey(path.match(/^\/isbn\/([^/]+)/)?.[1]);
  }
  if (googleBooks.test(host) && /^\/(?:store\/)?books(?:\/|$)/.test(path)) {
    const id =
      url.searchParams.get("id") ||
      path.match(/^\/books\/edition\/[^/]+\/([\w-]+)\/?$/)?.[1];
    if (id && /^[\w-]+$/.test(id)) return "gbooks:" + id;
  }
  if (host === "cudl.lib.cam.ac.uk") {
    const item = path.match(/^\/view\/([^/]+)(?:\/\d+)?\/?$/)?.[1];
    if (item) return "cudl:" + item;
  }
  if (
    ["europepmc.org", "pmc.ncbi.nlm.nih.gov", "ncbi.nlm.nih.gov"].includes(host)
  ) {
    const item = path.match(/^\/(?:pmc\/)?articles\/(PMC\d+)(?:\/|$)/i)?.[1];
    if (item) return "pmc:" + item.toUpperCase();
  }
}

function address(raw) {
  if (!raw) return;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return;
    const host = url.hostname.replace(/^www\./, "");
    const original = url.href;
    const path = decodeURIComponent(url.pathname);
    for (const k of [...url.searchParams.keys()])
      if (/^(utm_.*|fbclid|gclid)$/i.test(k)) url.searchParams.delete(k);
    url.searchParams.sort();
    const id =
      catalogueKey(url, host, path) ||
      "url:" + host + url.pathname.replace(/\/$/, "") + url.search;
    // The Bombay collection uses text fragments in a shared publications
    // list. The list URL itself does not identify any one of the books.
    const shared =
      (host === "mahaarchives.org" &&
        /\/online-services\/publications\/?$/.test(path)) ||
      (path === "/" && !url.search) ||
      (/\/(?:browse|search|catalog(?:ue)?)\/?$/i.test(path) &&
        ![...url.searchParams.keys()].some((k) =>
          /^(?:id|record|isbn)$/i.test(k),
        ));
    // One catalogue, including its subdomains, counts once. DOI is a
    // resolver, not a publisher. Do not treat its label as an extra source.
    // An archived capture retains the original site's publishing channel.
    // The date of the capture remains part of the individual reference.
    const capture =
      host === "web.archive.org" &&
      path.match(
        /^\/web\/\d{4,14}(?:[a-z]+_)?\/https?:\/\/([a-z0-9.-]+)(?:[:/]|$)/i,
      );
    const origin = capture
      ? capture[1].toLowerCase().replace(/^www\./, "")
      : id.startsWith("doi:")
        ? "doi.org"
        : host === "qdl.qa" || host.endsWith(".bl.uk")
          ? "bl.uk"
          : googleBooks.test(host)
            ? "google.com"
            : host.match(
                /(?:^|\.)(archive\.org|loc\.gov|agda\.ae|openlibrary\.org|wikidata\.org|ncbi\.nlm\.nih\.gov)$/,
              )?.[1] || host;
    return { url: original, id, origin, shared };
  } catch {
    return;
  }
}
function identifiers(row, links) {
  const keys = links.filter((l) => !l.shared).map((l) => l.id);
  const doi = doiKey(row.doi) || doiKey(row.DOI);
  if (doi) keys.push(doi);
  const isbn = isbnKey(row.code) || isbnKey(row.isbn);
  if (isbn) keys.push(isbn);
  for (const value of [row.reference, row.author, row.category]) {
    const ref = String(value || "")
      .trim()
      .toUpperCase();
    if (/^IOR\/[A-Z0-9/().-]+(?:,?\s+F{1,2}\.?\s*[\dA-Z-]+)?$/.test(ref))
      keys.push("shelf:" + ref.replace(/[,\s.]/g, ""));
    const uk = ref.match(
      /^(?:TNA[-/ ])?([A-Z]{2,5})[-/ ](\d+)[-/](\d+[A-Z]?)$/,
    );
    if (uk) keys.push("tna:TNA-" + uk.slice(1).join("-"));
  }
  if (!keys.length)
    keys.push(
      "listing:" +
        JSON.stringify([
          links[0].id,
          key(row.title),
          key(row.author),
          key(row.year),
          key(row.reference),
        ]),
    );
  return [...new Set(keys)];
}
function* evidenceFields(row) {
  // Metadata can locate a source but cannot supply a quotation from it.
  const passages = row.passages || [];
  for (const p of passages)
    if (p.excerpt)
      yield [p.excerpt, "تطابق في المقتطف", 3, p.url, false, p.page];
  if (row.excerpt && !passages.some((p) => p.excerpt === row.excerpt))
    yield [row.excerpt, "تطابق في المقتطف", 3];
  // A label can mean that the words occur *somewhere* on the same page.
  // Never turn it into an excerpt, a partial phrase or a statement of fact.
  for (const p of passages) {
    const terms = new Set([p.term, ...(p.labels || [])]);
    for (const match of p.wordMatches || []) terms.add(match.term);
    for (const term of terms)
      if (typeof term === "string" && term)
        yield [term, "تطابق في فهرس الصفحة", 2, p.url, true];
  }
  if (typeof row.pageEvidence === "string")
    yield [row.pageEvidence, "تطابق في فهرس الصفحة", 2, row.url, true];
  yield* [
    [row.title, "تطابق في العنوان", 2],
    [row.alternate, "تطابق في العنوان", 2],
    // reading.js builds its page summary from the very same index label.
    [!row.pageEvidence && row.summary, "تطابق في وصف السجل", 1],
    ...[
      row.author,
      row.publisher,
      row.category,
      row.reference,
      row.doi,
      row.code,
    ].map((v) => [v, "تطابق في بيانات المرجع", 1]),
  ];
}
function findEvidence(row, names) {
  let first;
  // Scan every available matching excerpt in the volume. A later page can
  // qualify a statement even when the displayed page sounds unambiguous.
  for (const [raw, label, weight, url, indexOnly, page] of evidenceFields(
    row,
  )) {
    if (first && weight !== 3) break;
    if (!raw) continue;
    const text = String(raw);
    const field = indexOnly ? fold(digits(text)) : key(text);
    const matches = names.filter((t) =>
      indexOnly
        ? t.indexKey === field
        : /\p{Script=Han}/u.test(t.key)
          ? field.includes(t.key)
          : (" " + field + " ").includes(" " + t.key + " ") &&
            (t.key !== "عمان" ||
              !/[ُّ]/u.test(t.text) ||
              preciseMention(t.text, text)),
    );
    const term = matches[0];
    if (term) {
      const hit = {
        term: term.text,
        ...(weight === 3 &&
          matches.length > 1 && { matchedTerms: matches.map((t) => t.text) }),
        alternate: term.alternate,
        label,
        weight,
        text,
        url: address(url)?.url,
        ...(indexOnly && { indexOnly: true }),
        ...(Number.isSafeInteger(page) && page >= 0 && { page }),
      };
      if (weight !== 3) return hit;
      if (!first) first = hit;
      else (first.otherExcerpts ??= []).push(hit);
    }
  }
  return first;
}
// Keep the original field boundaries for pair review. An index hit is never
// a quotation, even when both terms matched the same page of the scan.
function contextFields(row, url) {
  const fields = [];
  if (row.unattributed) return fields;
  for (const p of row.passages || []) {
    const link = p.url ? address(p.url)?.url : url;
    if (!link) continue;
    const page =
      Number.isSafeInteger(p.page) && p.page >= 0 ? p.page : undefined;
    if (p.excerpt)
      fields.push({
        kind: "excerpt",
        text: String(p.excerpt),
        page,
        url: link,
      });
    if (page != null) {
      const labels = [
        ...new Set(
          [
            p.term,
            ...(p.labels || []),
            ...(p.wordMatches || []).map((m) => m.term),
          ].filter(Boolean),
        ),
      ];
      if (labels.length > 1)
        fields.push({ kind: "index", labels, page, url: link });
    }
  }
  if (row.excerpt && !row.passages?.some((p) => p.excerpt === row.excerpt))
    fields.push({ kind: "excerpt", text: String(row.excerpt), url });
  for (const title of [row.title, row.alternate])
    if (title) fields.push({ kind: "title", text: String(title), url });
  if (row.summary && !row.pageEvidence)
    fields.push({ kind: "summary", text: String(row.summary), url });
  return fields;
}

export function evidenceFor(rows, terms, paired = false) {
  const names = [...new Set(terms.filter(Boolean))]
    .map((text, i) => ({
      key: key(text),
      indexKey: fold(digits(String(text))),
      text,
      alternate: i > 0,
    }))
    .filter((t) => t.key.length >= 2);
  if (!names.length)
    return { items: [], duplicates: 0, sources: 0, excerpts: 0, level: 0 };
  let unlinked = 0;
  const hits = [];
  const parent = [];
  const byId = new Map();
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (const row of rows) {
    const hit = findEvidence(row, names);
    if (!hit) continue;
    const links = [[row.source, row.url], ...(row.refs || [])]
      .map(([name, raw]) => {
        const link = address(raw);
        if (link) return { ...link, name };
      })
      .filter(Boolean);
    if (!links.length && hit.url) links.push(address(hit.url));
    if (!links.length) {
      unlinked++;
      continue;
    }
    const primary = links.find((l) => !l.shared) || links[0];
    const ids = identifiers(row, links);
    const title = key(row.title);
    const author = key(row.author);
    const similar = [];
    // A work can have several editions. A publication year discrepancy
    // across editions is expected, unlike a discrepancy for the same ISBN.
    if (/^\/works\/OL\d+W$/.test(row.work))
      similar.push("ol:" + row.work.split("/").pop());
    // A shared quotation links sources in sourceLineage but cannot identify
    // a work. In particular, two records can disagree on subsequent pages.
    // Only use the title heuristic if the additional excerpts agree too.
    if (
      (title.length >= 40 || (title.length >= 18 && author)) &&
      !ids.some((id) => /^(?:shelf|tna|qdl|doi|isbn|listing):/.test(id))
    )
      similar.push(
        "work:" +
          JSON.stringify([
            title,
            author,
            key(row.year),
            hit.otherExcerpts?.map((p) => p.text.trim()),
          ]),
      );
    const index = hits.length;
    parent.push(index);
    for (const id of [...ids, ...similar]) {
      if (byId.has(id)) parent[root(index)] = root(byId.get(id));
      byId.set(id, index);
    }
    hits.push({
      ...hit,
      ...(paired && { context: contextFields(row, primary.url) }),
      expanded: row.fromPageCheck === true,
      url: hit.url || primary.url,
      id: ids[0],
      ids,
      origin: primary.origin,
      source:
        primary.name ||
        links.find((l) => l.id === primary.id && l.name)?.name ||
        row.source ||
        primary.origin,
      title: row.title || primary.origin,
      year: row.year || row.dateRange,
      author: row.author,
      publisher: row.publisher,
      repository: row.repository,
      language: row.language,
      format: row.format,
      reference: row.reference,
    });
  }
  const groups = new Map();
  hits.forEach((h, i) => {
    const k = root(i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(h);
  });
  const items = [];
  for (const group of groups.values()) {
    const years = new Map();
    let mismatch = false;
    for (const item of group) {
      const year = key(item.year);
      if (!/^[1-9]\d{3}$/.test(year)) continue;
      for (const id of item.ids) {
        if (years.has(id) && years.get(id) !== year) mismatch = true;
        years.set(id, year);
      }
    }
    const best = group.sort((a, b) => b.weight - a.weight)[0];
    items.push({ ...best, mismatch, copies: group.slice(1) });
  }
  // Put different repositories side by side before listing further matches.
  const origins = new Map();
  for (const h of items.sort((a, b) => b.weight - a.weight)) {
    h.order = origins.get(h.origin) || 0;
    origins.set(h.origin, h.order + 1);
  }
  items.sort((a, b) => a.order - b.order);
  const sources = origins.size;
  return {
    items,
    sources,
    unlinked,
    unattributed: rows.filter((row) => row.unattributed).length,
    level: Math.min(4, sources),
    duplicates: hits.length - items.length,
    excerpts: items.filter((h) => h.weight === 3).length,
  };
}

export function reviewSummary(items, choices) {
  const yes = new Set(),
    no = new Set();
  for (const item of items) {
    const choice = choices.get(item.id);
    if (choice === "supports") yes.add(item.origin);
    if (choice === "disputes") no.add(item.origin);
  }
  return { yes: yes.size, no: no.size, conflict: yes.size > 0 && no.size > 0 };
}
