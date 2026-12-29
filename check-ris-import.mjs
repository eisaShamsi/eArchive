import assert from "node:assert/strict";
import { parseRIS, MAX_RIS_BYTES, MAX_RIS_RECORDS } from "./ris-import.js";
import { cleanRecord, libraryRIS } from "./library-records.js";
import { featuredBooks } from "./featured-books.js";
import { toCslItem } from "./citation-data.js";
import { citationRows } from "./citation-rows.js";

// The app exports verified Arabic names in family-first form.
const books = featuredBooks.map(cleanRecord);
const exported = libraryRIS(books);
assert.deepEqual(parseRIS("\uFEFF" + exported).records, books);
assert.deepEqual(
  parseRIS(
    exported,
    books.map((b) => b.key),
  ),
  {
    records: [],
    invalid: 0,
    duplicates: books.length,
  },
);

const article = `TY  - JOUR
T1  - دليل البحث
      في الأرشيف
A1  - حسين, طه
A1  - Doe, Jane
DO  - http://dx.doi.org/10.1234/Case
Y1  - ٢٠٢٠/07/12/
JO  - Journal of Research
VL  - 17
IS  - 2
SP  - 37
EP  - 49
SN  - ISSN: 1234-567X
AB  - Abstract
  continued
N1  - private note
KW  - private tag
ID  - private identifier
L1  - https://example.org/private.pdf
ER  -
`;
const result = parseRIS(
  article.replaceAll("\n", "\r") +
    article.replace("10.1234/Case", "10.1234/case").replace("دليل", "مرجع"),
);
assert.equal(result.duplicates, 1);
assert.equal(result.invalid, 0);
assert.equal(result.records.length, 1);
const [item] = result.records;
assert.doesNotMatch(JSON.stringify(item), /private/);
assert.equal(item.summary, "Abstract continued");
assert.deepEqual(cleanRecord(item), item);
const citation = toCslItem(item, "item");
assert.equal(citation.title, "دليل البحث في الأرشيف");
assert.equal(citation.type, "article-journal");
assert.equal(citation["container-title"], "Journal of Research");
assert.equal(citation.volume, "17");
assert.equal(citation.issue, "2");
assert.equal(citation.page, "37–49");
assert.ok(!citation.custom);
assert.equal(citation.URL, "https://doi.org/10.1234/Case");
assert.equal(citation.ISSN, "1234-567X");
assert.deepEqual(citation.issued, { "date-parts": [[2020]] });
assert.deepEqual(citation.author, [
  { family: "حسين", given: "طه" },
  { family: "Doe", given: "Jane" },
]);

const archive = {
  format: "manuscript",
  title: "سجلات",
  reference: "F/3",
  folio: "61r",
  url: "https://example.org/scan",
};
const pages = [1, 2].map((page) => cleanRecord({ ...archive, page }));
assert.deepEqual(parseRIS(libraryRIS(pages)).records, pages);
const annotated = libraryRIS(pages).replaceAll("N1  - ", "N1  - private · ");
assert.deepEqual(parseRIS(annotated).records, pages);
const book = "TY  - BOOK\nTI  - A title\nSN  - ISBN-13: 978-9948-16-851-5\n";
const shortISBN =
  book.replace("ISBN-13: 978-9948-16-851-5", "9948168518") + "ER  -\n";
assert.equal(parseRIS(shortISBN + book + "ER  -\n").duplicates, 1);
assert.equal(
  parseRIS(shortISBN, parseRIS(book + "ER  -\n").records).duplicates,
  1,
);
const edition = book + "ET  - 2\nER  -\n";
const mixed = parseRIS(book + edition + book + "ER  -\n" + book);
assert.equal(mixed.invalid, 2); // interrupted and unterminated records
assert.equal(mixed.records.length, 2);
assert.equal(mixed.records[0].edition, "2");
assert.equal(mixed.records[0].isbn, "9789948168515");

const invalid = [
  "TI  - No identifier",
  "UR  - https://example.org/no-title",
  "TI  - Invalid ISBN\nSN  - 9789948168510",
  "TI  - Invalid DOI\nDO  - 10.1/x",
  ...[
    "javascript:alert(1)",
    "https://user@example.org",
    "https://example.org/%0AER",
  ].map((url) => "TI  - Unsafe\nUR  - " + url),
];
const rejected = parseRIS(
  invalid.map((row) => "TY  - GEN\n" + row + "\nER  -\n").join(""),
);
const chapters = ["الفصل الأول", "الفصل الثاني"].map(
  (title, i) =>
    "TY  - CHAP\nTI  - " +
    title +
    "\nT2  - عنوان الكتاب\nSN  - 9789948168515\nSP  - " +
    (i + 1) * 5 +
    "\nER  -\n",
);
const collection = parseRIS(book + "ER  -\n" + chapters.join("") + chapters[1]);
assert.equal(collection.duplicates, 1);
assert.equal(collection.records.length, 3);
assert.deepEqual(
  parseRIS(libraryRIS(collection.records)).records,
  collection.records,
);
const rows = citationRows(collection.records);
assert.equal(new Set(rows.map((r) => r.work)).size, 3);
assert.equal(rows[1].item["container-title"], "عنوان الكتاب");
assert.equal(rows[1].item.page, "5");
const noPages = parseRIS(article.replace("SP  - 37\nEP  - 49\n", "")).records;
const paper = toCslItem(parseRIS(libraryRIS(noPages)).records[0], "paper");
assert.equal(paper["container-title"], "Journal of Research");
assert.equal(paper.volume, "17");
assert.equal(paper.issue, "2");
assert.equal(paper.page, undefined);
assert.deepEqual(rejected, {
  records: [],
  invalid: invalid.length,
  duplicates: 0,
});
for (const bad of [null, "", "not RIS", "\0" + article, "\ufffd" + article])
  assert.throws(() => parseRIS(bad), /invalid/);
assert.throws(() => parseRIS(edition.repeat(MAX_RIS_RECORDS + 1)), /limit/);
assert.throws(() => parseRIS("ع".repeat(MAX_RIS_BYTES / 2 + 1)), /limit/);
console.log(
  "RIS import passed for curated editions, articles, archive locators, duplicate keys, privacy and malformed files.",
);
