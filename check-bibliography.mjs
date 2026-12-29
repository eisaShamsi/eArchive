import assert from "node:assert/strict";
import { highlights, featuredBooks } from "./featured-books.js";
import { bibliography, toRIS } from "./bibliography.js";
import { referencesFor } from "./planning-references.js";
import { normalize } from "./sources.js";

const works = referencesFor("التخطيط الاستراتيجي الوطني");
assert.equal(works.length, 10);
const normalized = works.map((w) => normalize({ ...w, publisher: w.source }));
const records = bibliography([...normalized, ...works]);
assert.equal(records.length, works.length);
assert.deepEqual(bibliography(records), records);
assert.equal(toRIS(works), toRIS(records));
const ris = toRIS(works);
assert.equal(ris.match(/^ER  -$/gm).length, works.length);
assert.match(ris, /^TI  - أسس ومبادئ التخطيط القومي$/m);
assert.match(ris, /^DO  - 10\.1016\/0024-6301\(81\)90126-6$/m);
assert.match(ris, /^AU  - يوسف الإبراهيم$/m);

const book = {
  title: "البحر",
  format: "book",
  url: "https://example.org/Book?id=A",
  year: 1987,
};
const other = { ...book, url: "https://example.org/Book?id=B", year: 2001 };
assert.deepEqual(
  bibliography([
    book,
    { ...book, url: "http://EXAMPLE.ORG/Book/?utm_medium=ref&id=A#intro" },
    other,
  ]).map((r) => r.year),
  ["1987", "2001"],
);
const paper = {
  ...book,
  format: "journal",
  url: "https://doi.org/10.1234/xyz",
};
assert.equal(
  bibliography([
    paper,
    { ...paper, url: "http://dx.doi.org/10.1234/XYZ?utm_source=mail" },
    { ...book, doi: "10.1234/Xyz" },
  ]).length,
  1,
);
assert.equal(bibliography([book, other]).length, 2);
const sale = ["البائع", 12, "https://shop.example/sale/3", "AED"];
const merged = {
  title: "مرجع",
  format: "reference",
  offers: [sale],
  refs: [
    [sale[0], sale[2]],
    ["المكتبة", book.url],
  ],
};
assert.equal(bibliography([merged])[0].url, book.url);
for (const patch of [
  { title: " " },
  { format: "records" },
  { format: "audio" },
  { format: "__proto__" },
  { title: "صورة 12 · عنوان" },
  { title: "عنوان · صورة ٢" },
  { pageEvidence: "الكويت" },
  { page: 0 },
  { passage: "matched fragment" },
  { matchedPage: 9 },
  { passages: [{ page: 1 }] },
  { category: "صفحة من تقرير", format: "report" },
  { condition: "used" },
  { url: sale[2], offers: [sale] },
  ...[
    "",
    "data:text/html,test",
    "javascript:void(0)",
    "https://u:p@foo.test/",
    "https://archive.org/details/abc/page/n4/mode/1up",
    "https://x.org/1.jpg",
    "https://x.org/doc.pdf#page=3",
    "https://www.amazon.ae/dp/abc",
    "https://bookends.ae/products/test",
    "https://example.org/\nTY  - GEN",
    "https://a.org/%0d%0aTY",
    "https://a.org/test?id=%E2%80%A8ER",
  ].map((url) => ({ url })),
])
  assert.deepEqual(
    bibliography([{ ...book, ...patch }]),
    [],
    JSON.stringify(patch),
  );
for (const format of [
  "book",
  "ebook",
  "journal",
  "research",
  "report",
  "thesis",
  "manual",
  "reference",
])
  assert.equal(bibliography([{ ...book, format }]).length, 1);
const partial = toRIS([
  { ...book, author: "مجهول", publisher: "", year: "19??" },
]);
assert.doesNotMatch(partial, /^(AU|PB|PY)  -/m);
const unsafe = toRIS([
  {
    ...book,
    title: "الدول\r\nER  -\nTY  - JOUR",
    author: "يوسف\x00\u2028AU  - دخيل",
    publisher: "دار\u0085TY  - GEN",
    source: "مكتبة\u2029DO  - fake",
  },
]);
assert.equal(unsafe.match(/^TY  -/gm).length, 1);
assert.equal(unsafe.match(/^AU  -/gm).length, 1);
assert.equal(unsafe.match(/^ER  -/gm).length, 1);
assert.doesNotMatch(unsafe, /^DO  -/m);
assert.doesNotMatch(unsafe.replaceAll("\r\n", ""), /[\p{Cc}\p{Zl}\p{Zp}]/u);
assert.equal(toRIS([]), "");
const shelfRIS = toRIS(highlights);
assert.equal(bibliography([...featuredBooks, ...highlights]).length, 29);
assert.equal(shelfRIS.match(/^TY  - BOOK$/gm).length, 5);
assert.match(shelfRIS, /^AU  - آل مكتوم, محمد بن راشد$/m);
assert.match(shelfRIS, /^SN  - 9789948168515$/m);
assert.match(shelfRIS, /^A4  - سلامة, أمين$/m);
assert.equal(shelfRIS.match(/^PB  - مؤسسة هنداوي$/gm).length, 3);
assert.doesNotMatch(shelfRIS, /AED|\.pdf|undefined/);
assert.equal(toRIS(bibliography(highlights)), shelfRIS);
console.log("Bibliography and RIS checks passed");
