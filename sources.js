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
  {
    name: "مكتبة جرير",
    kind: "link",
    url: "https://www.jarir.com/catalogsearch/result/?q={q}",
    enabled: true,
  },
  {
    name: "أمازون السعودية",
    kind: "link",
    url: "https://www.amazon.sa/s?k={q}",
    enabled: true,
  },
  {
    name: "WorldCat",
    kind: "link",
    url: "https://search.worldcat.org/search?q={q}",
    enabled: true,
  },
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
export function normalize(x) {
  const title = clean(x.title),
    author = clean(x.author),
    code = clean(x.code).replace(/[^0-9X]/g, "");
  const url = safe(x.url);
  if (!title || !url) return null;
  const format = x.format === "ebook" ? "ebook" : "book";
  const used = x.condition === "used" && format === "book";
  const id =
    (used ? "web-used-" : "web-") +
    encodeURIComponent(
      format +
        "-" +
        (code ||
          (format === "ebook" && slug(author) && slug(title)
            ? slug(title) + "-" + slug(author)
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
  return {
    id,
    title,
    author,
    code,
    format,
    condition: used ? "used" : "",
    category:
      clean(x.category) || (format === "ebook" ? "كتاب إلكتروني" : "كتاب"),
    type: "الكتب",
    publisher: clean(x.publisher),
    language: clean(x.language),
    year: clean(String(x.year || "")).slice(0, 4),
    cover: safe(x.cover),
    offers,
    refs: [[clean(x.source), url]],
  };
}
export async function search(engine, query, signal, key) {
  const q = encodeURIComponent(query);
  const text = query.replace(/[\"\u0000-\u001f]/g, " ").trim();
  const term = /^\d{10,13}$/.test(text)
    ? 'isbn:"' + text + '"'
    : '(title:"' + text + '" OR creator:"' + text + '")';
  const urls = {
    archive:
      "https://archive.org/advancedsearch.php?output=json&rows=16&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=publisher&q=" +
      encodeURIComponent("mediatype:texts AND " + term),
    library:
      "https://openlibrary.org/search.json?limit=16&fields=key,title,author_name,cover_i,first_publish_year&q=" +
      q,
    google:
      "https://www.googleapis.com/books/v1/volumes?maxResults=16&q=" +
      q +
      (key ? "&key=" + encodeURIComponent(key) : ""),
    apple:
      "https://itunes.apple.com/search?entity=ebook&country=us&limit=16&term=" +
      q,
  };
  const url = engine.kind === "json" ? link(engine, query) : urls[engine.kind];
  if (!url) throw Error();
  const r = await fetch(url, {
    signal,
    credentials: "omit",
    referrerPolicy: key ? "origin" : "no-referrer",
    cache: "no-store",
  });
  if (!r.ok) throw Error(String(r.status));
  const data = await r.json();
  let rows;
  if (engine.kind === "archive") {
    const value = (x) => (Array.isArray(x) ? x.join("، ") : x);
    rows = data.response.docs.map((d) => ({
      title: value(d.title)?.replaceAll("_", " "),
      author: value(d.creator),
      year: d.year,
      publisher: value(d.publisher),
      url: "https://archive.org/details/" + encodeURIComponent(d.identifier),
      cover:
        "https://archive.org/services/img/" + encodeURIComponent(d.identifier),
    }));
  } else if (engine.kind === "library")
    rows = data.docs.map((d) => ({
      title: d.title,
      author: d.author_name?.join("، "),
      year: d.first_publish_year,
      url: "https://openlibrary.org" + d.key,
      cover: d.cover_i
        ? "https://covers.openlibrary.org/b/id/" + d.cover_i + "-M.jpg"
        : "",
    }));
  else if (engine.kind === "apple")
    rows = data.results.map((d) => ({
      title: d.trackName,
      author: d.artistName,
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
        code: v.industryIdentifiers?.find((i) => i.type === "ISBN_13")
          ?.identifier,
        cover: v.imageLinks?.thumbnail?.replace(/^http:/, "https:"),
        url: (s?.buyLink || v.infoLink)?.replace(/^http:/, "https:"),
        price: s?.saleability === "FREE" ? 0 : s?.retailPrice?.amount,
        currency: s?.retailPrice?.currencyCode || "USD",
        format: s?.isEbook ? "ebook" : "book",
      };
    });
  else rows = data.results;
  return rows
    .slice(0, 20)
    .map((x) => normalize({ ...x, source: engine.name }))
    .filter(Boolean);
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
    if (!match) {
      books.push({ ...row, refs: [...row.refs], offers: [...row.offers] });
      continue;
    }
    for (const key of ["refs", "offers"])
      for (const entry of row[key])
        if (
          !match[key].some((x) =>
            key === "refs" ? x[0] === entry[0] : x[2] === entry[2],
          )
        )
          match[key].push(entry);
  }
  return books;
}
