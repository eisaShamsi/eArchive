import { archiveLink, textSource } from "./reader-links.js";

const key = (value) =>
  String(value ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function address(raw) {
  if (!raw) return;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return;
    const host = url.hostname.replace(/^www\./, "");
    const original = url.href;
    const path = decodeURIComponent(url.pathname);
    const item =
      archiveLink(raw)?.id ||
      (host === "archive.org" && path.match(/^\/download\/([\w.-]+)\//)?.[1]);
    const agda = host === "agda.ae" && textSource(raw)?.id;
    const qdl =
      host === "qdl.qa" &&
      path.match(/\/archive\/81055\/(vdc_[\w.]+)\/?$/i)?.[1];
    for (const k of [...url.searchParams.keys()])
      if (/^(utm_.*|fbclid|gclid)$/i.test(k)) url.searchParams.delete(k);
    url.searchParams.sort();
    const doi = /^(?:dx\.)?doi\.org$/.test(host) && path.slice(1).toLowerCase();
    const id = item
      ? "ia:" + item
      : agda
        ? "tna:" + agda
        : qdl
          ? "qdl:" + qdl
          : doi
            ? "doi:" + doi
            : "url:" + host + url.pathname.replace(/\/$/, "") + url.search;
    // One catalogue, including its subdomains, counts once. DOI is a
    // resolver, not a publisher. Do not treat its label as an extra source.
    const origin = doi
      ? "doi.org"
      : host === "qdl.qa" || host.endsWith(".bl.uk")
        ? "bl.uk"
        : host.match(
            /(?:^|\.)(archive\.org|google\.[a-z.]+|loc\.gov|agda\.ae|openlibrary\.org|wikidata\.org)$/,
          )?.[1] || host;
    return { url: original, id, origin };
  } catch {
    return;
  }
}
function identifiers(row, links) {
  const keys = links.map((l) => l.id);
  const doi = String(row.doi || "")
    .trim()
    .toLowerCase()
    .replace(/^(doi:\s*|https?:\/\/(dx\.)?doi\.org\/)/, "");
  if (/^10\.\d{4,9}\/[^\s?#]+$/.test(doi)) keys.push("doi:" + doi);
  const isbn = String(row.code || "").replace(/[ -]/g, "");
  if (/^(?:\d{9}[0-9X]|97[89]\d{10})$/.test(isbn)) keys.push("isbn:" + isbn);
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
  return keys;
}
function findEvidence(row, names) {
  // Metadata can locate a source but cannot supply a quotation from it.
  const fields = [
    [row.excerpt, "تطابق في المقتطف", 3],
    ...(row.passages || [])
      .filter((p) => p.excerpt)
      .map((p) => [p.excerpt, "تطابق في المقتطف", 3, p.url]),
    ...(row.passages || [])
      .filter((p) => p.labels?.length)
      .map((p) => [p.labels[0], "تطابق في فهرس الصفحة", 2, p.url]),
    [row.title, "تطابق في العنوان", 2],
    [row.alternate, "تطابق في العنوان", 2],
    [row.summary, "تطابق في وصف السجل", 1],
    ...[
      row.author,
      row.publisher,
      row.category,
      row.reference,
      row.doi,
      row.code,
    ].map((v) => [v, "تطابق في بيانات المرجع", 1]),
  ];
  for (const [raw, label, weight, url] of fields) {
    if (!raw) continue;
    const text = String(raw);
    const field = key(text);
    const term = names.find((t) =>
      /\p{Script=Han}/u.test(t.key)
        ? field.includes(t.key)
        : (" " + field + " ").includes(" " + t.key + " "),
    );
    if (term)
      return {
        term: term.text,
        alternate: term.alternate,
        label,
        weight,
        text,
        url: address(url)?.url,
      };
  }
}
export function evidenceFor(rows, terms) {
  const names = [...new Set(terms.filter(Boolean))]
    .map((text, i) => ({ key: key(text), text, alternate: i > 0 }))
    .filter((t) => t.key.length >= 2);
  if (!names.length)
    return { items: [], duplicates: 0, sources: 0, excerpts: 0, level: 0 };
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
    const links = [
      row.url,
      ...(row.refs || []).map((r) => r[1]),
    ]
      .map(address)
      .filter(Boolean);
    if (!links.length) continue;
    const ids = identifiers(row, links);
    const title = key(row.title);
    const author = key(row.author);
    const similar = [];
    if (
      title.length >= 18 &&
      author &&
      !ids.some((id) => id.startsWith("shelf:") || id.startsWith("tna:"))
    )
      similar.push("work:" + title + "|" + author);
    if (
      title.length >= 40 &&
      !ids.some((id) => id.startsWith("shelf:") || id.startsWith("tna:"))
    )
      similar.push("title:" + title);
    if (hit.weight === 3 && key(hit.text).length >= 100)
      similar.push("quote:" + key(hit.text));
    const index = hits.length;
    parent.push(index);
    for (const id of [...ids, ...similar]) {
      if (byId.has(id)) parent[root(index)] = root(byId.get(id));
      byId.set(id, index);
    }
    hits.push({
      ...hit,
      url: hit.url || links[0].url,
      id: ids[0],
      ids,
      origin: links[0].origin,
      source: row.source || row.refs?.[0]?.[0] || links[0].origin,
      title: row.title || links[0].origin,
      year: row.year,
      author: row.author,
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
      if (!/^\d{4}$/.test(item.year)) continue;
      for (const id of item.ids) {
        if (years.has(id) && years.get(id) !== String(item.year))
          mismatch = true;
        years.set(id, String(item.year));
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
