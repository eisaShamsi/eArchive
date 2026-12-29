import assert from "node:assert/strict";
import { toCslItem } from "./citation-data.js";
import { cleanRecord } from "./library-records.js";
import { featuredBooks, highlights } from "./featured-books.js";
import { referencesFor } from "./planning-references.js";
import { searchPages } from "./gulf-pages.js";

const convert = (raw, id = "item") => {
  const record = cleanRecord(raw);
  assert.ok(record);
  const before = JSON.stringify(record);
  const item = toCslItem(record, id);
  assert.equal(item.id, id);
  assert.equal(JSON.stringify(record), before);
  assert.deepEqual(item, JSON.parse(JSON.stringify(item)));
  return item;
};

for (const book of featuredBooks) {
  const item = convert(book, String(book.id));
  assert.equal(item.type, "book");
  assert.equal(item.title, book.title);
  assert.equal(item.URL, book.citation.url);
  assert.equal(item.language, book.language === "العربية" ? "ar" : "en");
}
const [qasimi, vision, hussein, dickens] = highlights.map((b) => convert(b));
assert.deepEqual(qasimi.author, [
  { family: "القاسمي", given: "سلطان بن محمد" },
]);
assert.equal(qasimi.ISBN, "9789948168515");
assert.equal(qasimi.publisher, "منشورات القاسمي");
assert.deepEqual(vision.author, [
  { family: "آل مكتوم", given: "محمد بن راشد" },
]);
assert(!vision.issued);
assert.deepEqual(hussein.issued, { "date-parts": [[2013]] });
assert.deepEqual(dickens.translator, [{ family: "سلامة", given: "أمين" }]);

const base = {
  title: "A study",
  url: "https://example.org/item",
  format: "book",
};
const multi = convert({
  ...base,
  author: "García, Inés | 张三 | World Bank | Smith, Jane A.",
  year: "٢٠٢٤-٠٢-٢٩",
  edition: "3",
});
assert.deepEqual(multi.author, [
  { family: "García", given: "Inés" },
  { literal: "张三" },
  { literal: "World Bank" },
  { family: "Smith", given: "Jane A." },
]);
assert.deepEqual(multi.issued, { "date-parts": [[2024, 2, 29]] });
assert.equal(multi.edition, "3");
for (const author of [
  "John Doe, Jane Roe",
  "World Bank, Washington",
  "طه حسين",
  "أحمد، خالد",
  "von Klemens, Hans L., Jr.",
]) {
  assert.deepEqual(convert({ ...base, author }).author, [{ literal: author }]);
}
assert(!convert({ ...base, author: "مجهول", year: "دون تاريخ" }).author);
assert(!convert({ ...base, year: "دون تاريخ" }).issued);
assert.deepEqual(convert({ ...base, year: "c 1934" }).issued, {
  literal: "c 1934",
});
assert.deepEqual(convert({ ...base, year: "2019-02-29" }).issued, {
  literal: "2019-02-29",
});

const works = referencesFor("التخطيط الاستراتيجي الوطني").map((x) =>
  convert(x),
);
assert.equal(works[0].type, "article-journal");
assert.equal(works[0].DOI, "10.1016/0024-6301(81)90126-6");
assert.equal(works[0]["container-title"], "Long Range Planning");
assert.equal(works[0].volume, "14");
assert.equal(works[0].issue, "4");
assert.equal(works[0].page, "76–89");
assert.equal(
  works[7]["container-title"],
  "مجلة دراسات الخليج والجزيرة العربية",
);
assert.equal(works[7].page, "141–177");
assert.equal(works[8].volume, "120");
assert(!works[8].issue);
const serial = convert({
  ...base,
  format: "serial",
  issn: ["2812-5509", "1234-567X"],
});
assert.equal(serial.type, "periodical");
assert.equal(serial.ISSN, "2812-5509, 1234-567X");

const records = searchPages(
  ["agda", "qdl"],
  ["Khor al Madfaq", "Khaur al Madfaq"],
  {},
).items;
const boundaries = records.find((r) => r.author === "IOR/R/15/4/3");
const file = convert(boundaries);
assert.equal(file.archive_location, "IOR/R/15/4/3");
assert.equal(file.archive, boundaries.publisher);
assert(!file.author && !file.publisher && !file.page);
assert.deepEqual(file.issued, { literal: "3 Jul 1934-29 Nov 1949" });
const page = boundaries.passages.find((p) => p.page === 130);
const fromReader = {
  volume: {
    title: boundaries.title,
    id: boundaries.author,
    repository: boundaries.publisher,
    type: "records",
    year: boundaries.dateRange,
  },
  page: page.page,
  folio: page.folio,
  url: page.url,
};
const hit = convert(fromReader, "hit-1");
assert.equal(hit.archive_location, file.archive_location);
assert.equal(hit.archive, file.archive);
assert.deepEqual(hit.issued, file.issued);
assert.deepEqual(hit.custom.eArchive, { page: "130", folio: "65r" });
assert.equal(hit.URL, page.url);
assert(!hit.page && !hit.author && !hit.note);
assert.notDeepEqual(
  hit.custom,
  convert({ ...fromReader, page: 131 }, "hit-2").custom,
);
const course = convert({ ...base, locator: "MIT · Fall 2020 · Week 3" });
assert.equal(course.custom.eArchive.locator, "MIT · Fall 2020 · Week 3");
assert(!course.page && !course.issued);
const hostile = {
  ...cleanRecord({
    ...base,
    title: "<b>Public</b> <img src=x>",
    author: "<i>Researcher</i>",
  }),
  note: "private",
  tags: ["private"],
  summary: "private",
  priority: "private",
  query: "private",
};
const safe = toCslItem(hostile, "public-id");
assert.equal(safe.title, "Public");
assert.doesNotMatch(JSON.stringify(safe), /private|[<>]/);
assert.throws(() => toCslItem(null, "entry"), TypeError);
console.log(
  "CSL mapping passed for curated books, journal articles, course lists, archival files, scan and folio locators and private fields.",
);
