import assert from "node:assert/strict";
import { libraryRIS, cleanRecord } from "./library-records.js";
import { featuredBooks, highlights } from "./featured-books.js";
import { toRIS } from "./bibliography.js";
import shopBooks from "./catalog.json" with { type: "json" };

const clean = (input) => {
  const record = cleanRecord(input);
  assert.ok(record?.key, input.title);
  assert.deepEqual(cleanRecord(JSON.parse(JSON.stringify(record))), record);
  return record;
};
const all = featuredBooks.map(clean);
assert.equal(new Set(all.map((r) => r.key)).size, 29);
assert.equal(libraryRIS(highlights), toRIS(highlights));
assert.equal(libraryRIS([...highlights, ...all]).match(/^TY  -/gm).length, 29);
assert.deepEqual(clean(highlights[2]).refs, highlights[2].refs);
assert.equal(clean(highlights[2]).brief[4], highlights[2].brief[4]);
assert(clean(highlights[2]).aliases.includes("Taha Hussein"));
assert.equal(clean(shopBooks[0]).id, 0);
for (const entry of shopBooks.map(clean)) {
  assert(!("offers" in entry));
  assert(!entry.url);
}
const item = {
  title: "المدخل",
  author: "الباحث",
  url: "https://example.org/course",
  year: 2000,
};
const paper = clean(item);
const pdf = ["PDF · ar", "https://example.org/file.pdf"];
const syllabus = clean({
  ...item,
  source: "Institution",
  refs: [["Catalogue", item.url], pdf],
});
assert.deepEqual(syllabus.refs, [["Catalogue", item.url], pdf]);
assert.equal(
  clean({
    ...item,
    refs: Array.from({ length: 30 }, (_, i) => ["Page", item.url + "/" + i]),
  }).refs.length,
  24,
);
const readingList = libraryRIS([
  syllabus,
  { ...item, title: "Second work", publisher: "Press" },
]);
assert.equal(readingList.match(/^TY  - /gm).length, 2);
assert.match(readingList, /^PB  - Press$/m);
assert.equal(
  paper.key,
  clean({ ...item, key: "ABC", url: item.url + "?utm_medium=page" }).key,
);
assert.equal(
  paper.key,
  clean({ ...item, refs: [["source", item.url]], url: null }).key,
);
for (const field of [
  "title",
  "edition",
  "year",
  "author",
  "page",
  "locator",
  "reference",
  "folio",
  "url",
])
  assert.notEqual(
    paper.key,
    clean({ ...item, [field]: field === "url" ? item.url + "/2025" : "2025" })
      .key,
  );
assert.equal(clean({ ...item, isbn: "978-9948-16-851-5" }).key, all[0].key);
assert.equal(clean({ ...item, code: "6281072179427" }).isbn, "");
const doi = clean({ title: "Original", doi: "10.12345/abc.D" });
assert.equal(
  doi.key,
  clean({ title: "Translation", url: "https://doi.org/10.12345/ABC.d" }).key,
);
const journal = clean({
  ...item,
  format: "serial",
  issn: ["1234-567X", "1234-567X", "bad"],
});
assert.match(libraryRIS([journal]), /^TY  - JFULL\r\n/);
assert.match(libraryRIS([journal]), /^SN  - 1234-567X$/m);
const hit = {
  volume: {
    id: "F17",
    title: "المخطوط",
    type: "manuscript",
    repository: "الدار",
  },
  page: 5,
  folio: "3r",
  url: item.url,
  excerpt: "private",
  query: "private",
  groups: ["private"],
};
const page = clean(hit);
assert.equal(page.reference, "F17");
assert(!JSON.stringify(page).includes("private"));
const ris = libraryRIS([page, hit, { ...hit, page: 6 }]);
assert.equal(ris.match(/^TY  - MANSCPT$/gm).length, 2);
assert.match(ris, /^N1  - Folio 3r .* 6$/m);
assert.match(ris, /^AN  - F17$/m);
for (const raw of [
  null,
  17,
  false,
  {},
  [],
  { title: "No source" },
  { title: " ", url: item.url },
])
  assert.equal(cleanRecord(raw), null);
for (const url of [
  "http://example.org",
  "data:text/html,abc",
  "javascript:alert(1)",
  "https://user@a.example",
  "https://a.example/\nER  -",
  "https://a.example/%0aER",
  "https://a.example/%XX",
])
  assert.equal(cleanRecord({ ...item, url }), null);
const injected = "foo\u0000\r\nTY  - INJECTED\u2028ER  -\u2029";
const hostile = clean({
  ...item,
  key: "fake",
  author: injected,
  publisher: injected,
  locator: injected,
  refs: [["malicious", "javascript:alert(1)"]],
  citation: { url: item.url, author: injected },
  publicSummary: true,
});
assert(!hostile.publicSummary);
assert.equal(hostile.refs.length, 1);
assert.notEqual(hostile.key, "fake");
const safeRIS = libraryRIS([hostile]);
assert.equal(safeRIS.match(/^TY  -/gm).length, 1);
assert.equal(safeRIS.match(/^ER  -/gm).length, 1);
assert.doesNotMatch(safeRIS.replaceAll("\r\n", ""), /[\p{Cc}\p{Zl}\p{Zp}]/u);
assert.equal(libraryRIS([]), "");
console.log(
  "Library metadata, aliases, identifier and page identity, backup round trips and RIS safety passed.",
);
