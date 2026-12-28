import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { evidenceFor } from "./cross-evidence.js";
import { searchPages } from "./gulf-pages.js";
import { normalize } from "./sources.js";
import { researchRows } from "./research.js";

const title = "وثائق الشارقة";
const make = (url, props = {}) => ({ title, url, ...props });
const check = (...rows) => evidenceFor(rows, ["الشارقة"]);
const one = (...rows) => {
  const stats = check(...rows);
  assert.equal(stats.items.length, 1);
  assert.equal(stats.duplicates, rows.length - 1);
  assert.equal(stats.sources, 1);
  return stats.items[0];
};
const a = "https://example.org/edition/1";
const b = "https://example.net/record/7";
const c = "https://example.edu/citation/9";
// ISBN-10 with a numeric or X check digit and the matching ISBN-13.
const book = normalize(make(a, { code: "0-306-40615-2", year: "1950" }));
assert.ok(one(book, make(b, { code: "9780306406157", year: "١٩٥٣" })).mismatch);
assert.ok(
  !one(
    make(a, { isbn: "ISBN-10: 0-8044-2957-x", year: "١٩٣٠" }),
    make(b, { code: "٩٧٨–٠٨٠٤٤٢٩٥٧٣", year: "1930" }),
    make("https://openlibrary.org/isbn/080442957X"),
  ).mismatch,
);
for (const code of [
  "9780306406158",
  "0306406151",
  "0000000000",
  "0000000000000",
]) {
  assert.equal(check(make(a, { code }), make(b, { code })).items.length, 2);
}
// The Crossref adapter emits a DOI URL, OpenAlex attaches the DOI to a
// repository link, and other feeds may use a DOI-prefixed field.
const [paper] = researchRows("crossref", {
  message: { items: [{ title: [title], DOI: "10.1016/0024-6301(81)90126-6" }] },
});
one(
  normalize(paper),
  make(b, {
    doi: "https://dx.doi.org/10.1016%2F0024-6301%2881%2990126-6?utm_source=example",
  }),
  make(c, { DOI: "doi: 10.1016/0024-6301(81)90126-6" }),
);
const common =
  "دراسة طويلة حول وثائق الشارقة وتطور الموانئ والتجارة البحرية في الخليج";
assert.equal(
  check(
    make(a, { title: common, doi: "10.1234/trade.1" }),
    make(b, { title: common, doi: "10.1234/trade.2" }),
  ).items.length,
  2,
);
assert.equal(
  check(make(a, { doi: "Not a DOI" }), make(b, { doi: "Not a DOI" })).items
    .length,
  2,
);
// Alternate viewers, article hosts, and different scans of one manuscript.
one(
  make("https://books.google.ae/books?id=xyz&pg=PA45"),
  make("https://books.google.com/books/edition/_/xyz?hl=en"),
  make("https://play.google.com/store/books/details?id=xyz"),
);
one(
  make("https://cudl.lib.cam.ac.uk/view/MS-OR-001/3"),
  make("https://cudl.lib.cam.ac.uk/view/MS-OR-001/15"),
);
one(
  make("https://europepmc.org/articles/PMC12345"),
  make("https://pmc.ncbi.nlm.nih.gov/articles/PMC12345/"),
);
assert.ok(
  !one(
    make("https://openlibrary.org/works/OL1W/a", { year: 1902 }),
    make("https://openlibrary.org/books/OL2M", {
      work: "/works/OL1W",
      year: 1919,
    }),
  ).mismatch,
);
// Several entries in Bombay point to the same publications index. Even the
// text fragment can be shared by distinct volumes in the list.
const list =
  "https://mahaarchives.org/en/online-services/publications/#:~:text=Gulf";
const bombay = check(
  make(list),
  make(list, { title: title + " الجزء الثاني" }),
);
assert.equal(bombay.items.length, 2);
assert.equal(bombay.sources, 1);
const viaSearch = check(
  ...[a, b].map((url) => ({
    title,
    refs: [
      ["Index", "https://example.com/search?q=Gulf"],
      ["Original", url],
    ],
  })),
);
assert.equal(viaSearch.items.length, 2);
assert.equal(viaSearch.sources, 2);
assert.equal(viaSearch.items[0].url, a);
assert.equal(viaSearch.items[0].source, "Original");

// The Gulf index folds ة into ه. Use a real hit that has positions only.
const data = JSON.parse(
  gunzipSync(readFileSync("public/indices/gulf-positions.bin")),
);
const files = searchPages(["agda"], ["الشارقة"], {}, data, true).items;
const original = files.find((r) => r.author === "FO 464/36");
const indexed = one(original);
assert.ok(indexed.indexOnly);
assert.equal(indexed.text, "الشارقه");
assert.equal(new URL(indexed.url).searchParams.get("page"), "6");
assert.equal(check(original).excerpts, 0);
one(original, make("https://www.agda.ae/en/archives/TNA/FO/464/36?page=3"));
for (const hint of [
  { labels: ["الخليج", "الشارقه"] },
  { term: "الخليج", wordMatches: [{ term: "الشارقه", start: 2, end: 2 }] },
  { term: "الشارقه" },
]) {
  const record = { url: a, passages: [{ url: b, ...hint }] };
  assert.equal(one(record).url, b);
  assert.ok(one(record).indexOnly);
  assert.equal(check(record).excerpts, 0);
  record.passages.push({ url: c, excerpt: "تاريخ الشارقة" });
  assert.equal(one(record).url, c);
  assert.equal(check(record).excerpts, 1);
}
assert.ok(one({ url: a, pageEvidence: "الشارقه" }).indexOnly);
assert.equal(
  check(
    { url: a, fullTextQuery: "الشارقة" },
    { url: b, passages: [{ labels: ["تاريخ الشارقة"] }] },
    {
      url: c,
      pageEvidence: "تاريخ الشارقة",
      summary: "وردت كلمات «تاريخ الشارقة»",
    },
  ).items.length,
  0,
);
console.log(
  "Cross-check identity, bibliographic codes, publication lists and page evidence passed.",
);
