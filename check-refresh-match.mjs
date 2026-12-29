import assert from "node:assert/strict";
import { citationRows } from "./citation-rows.js";
import { identifyRows, matchRows, validateIdentity } from "./refresh-match.js";
import { cleanRecord, libraryRIS } from "./library-records.js";
import { parseRIS } from "./ris-import.js";
import { featuredBooks } from "./featured-books.js";
import { fileProjects } from "./word-adapter.js";
import { reduceLibrary } from "./library-store.js";

const book = {
  title: "سرد الذات",
  author: "سلطان بن محمد القاسمي",
  format: "book",
  language: "العربية",
  isbn: "9789948168515",
  year: "2009",
};
const journal = {
  title: "Historical ports",
  author: "Smith, Jane",
  year: "2014",
  format: "journal",
  doi: "10.1234/ABC",
  pmid: "31452104",
  firstPage: "49",
  lastPage: "63",
  containerTitle: "Annual Review",
  publicationVolume: "7",
  issueNumber: "2",
};
const chapter = {
  ...book,
  title: "Childhood",
  format: "chapter",
  firstPage: "36",
  lastPage: "54",
  containerTitle: "Memoirs",
};
const primary = {
  title: "حدود الخليج",
  format: "manuscript",
  url: "https://example.org/scan",
  source: "Archive",
  reference: "F/43",
  page: "128",
  folio: "64r",
};
const otherPage = { ...primary, page: "129", folio: "64v" };
const local = { title: "Unpublished", fileKey: "b".repeat(64), format: "book" };
const site = {
  title: "Ports",
  format: "webpage",
  url: "https://example.org/?b=2&a=1&utm_term=private",
  author: "A",
};
const fp = async (...records) => {
  // Keep repeated candidates when simulating duplicates from distinct sources.
  const rows = records.flatMap((record) => citationRows([record]));
  assert.equal(rows.length, records.length);
  return identifyRows(rows);
};
const ok = (index) => ({ status: "matched", index });
const match = async (raw, ...others) =>
  matchRows(await fp(raw), await fp(...others))[0];
const ids = await fp(book, journal, chapter, primary, otherPage, local, site);
assert.ok(ids.every(validateIdentity));
assert.doesNotMatch(
  JSON.stringify(ids),
  /31452104|Childhood|9789948168515|حدود|F\/43|example\.org|private|Historical|Unpublished|bbbbbbbbbbbbbbbb/,
);
assert.deepEqual(
  matchRows(JSON.parse(JSON.stringify(ids)), [...ids].reverse()),
  [6, 5, 4, 3, 2, 1, 0].map(ok),
);
const invalid = [
  undefined,
  null,
  NaN,
  true,
  "",
  [],
  {},
  Object.create(ids[0]),
  { ...ids[0], scope: "" },
  { ...ids[0], url: 123 },
  { ...ids[0], isbn: "f".repeat(65) },
  { ...ids[0], doi: "F".repeat(64) },
  { ...ids[0], raw: "unexpected" },
];
for (const bad of invalid) {
  assert.equal(validateIdentity(bad), false);
  assert.throws(() => matchRows([bad], ids), /invalid/);
}

// A missing or split strong identifier must not silently select a different work.
assert.deepEqual(
  await match(journal, {
    ...journal,
    title: "New title",
    author: "",
    year: "2015",
    doi: "10.1234/abc",
  }),
  ok(0),
);
assert.deepEqual(await match(journal, { ...journal, pmid: "" }), ok(0));
assert.deepEqual(await match(journal, { ...journal, doi: "" }), ok(0));
assert.deepEqual(
  await match(book, {
    ...book,
    title: "Corrected",
    year: "2020",
    isbn: "9948168518",
    language: "ar",
  }),
  ok(0),
);
assert.equal(
  (await match(journal, { ...journal, pmid: "31452105" })).status,
  "conflict",
);
assert.equal(
  (await match(journal, { ...journal, doi: "10.1234/def" })).status,
  "conflict",
);
assert.equal(
  (await match(journal, { ...journal, doi: "" }, { ...journal, pmid: "" }))
    .status,
  "ambiguous",
);
assert.equal((await match(book, book, book)).status, "ambiguous");
assert.deepEqual(
  matchRows(
    await fp({ ...journal, doi: "" }, { ...journal, pmid: "" }),
    await fp(journal),
  ),
  [{ status: "ambiguous" }, { status: "ambiguous" }],
);
assert.equal((await match(book, site)).status, "missing");
for (const [entry, changes] of [
  [book, { language: "en" }],
  [book, { edition: "2" }],
  [book, { translator: "Smith" }],
  [book, { locator: "Class 2" }],
  [chapter, { title: "Other chapter" }],
  [chapter, { author: "Other author" }],
  [chapter, { firstPage: "10" }],
  [journal, { publicationVolume: "8" }],
  [journal, { issueNumber: "1" }],
  [journal, { lastPage: "64" }],
  [primary, { reference: "F/45" }],
  [primary, { reference: "f/43" }],
  [primary, { folio: "64v" }],
  [primary, { page: "130" }],
  [primary, { source: "Other Archive" }],
  [site, { author: "B" }],
  [site, { title: "Different course" }],
])
  assert.equal(
    (await match(entry, { ...entry, ...changes })).status,
    "conflict",
  );
assert.deepEqual(
  await match(chapter, book, chapter, { ...chapter, title: "Other" }),
  ok(1),
);
assert.deepEqual(
  await match(primary, otherPage, {
    ...primary,
    url: "https://example.org/new",
  }),
  ok(1),
);
assert.equal(
  (await match(site, { ...site, url: "https://example.org/other" })).status,
  "missing",
);
assert.deepEqual(
  await match(site, { ...site, url: "https://example.org/?a=1&b=2" }),
  ok(0),
);
assert.equal(
  (await match(local, { ...local, fileKey: "c".repeat(64) })).status,
  "missing",
);
assert.equal(
  (
    await match(
      { ...local, url: site.url },
      { ...local, url: site.url, fileKey: "c".repeat(64) },
    )
  ).status,
  "conflict",
);
assert.equal(
  (
    await match(
      { ...book, url: site.url },
      { ...book, url: site.url, isbn: "" },
    )
  ).status,
  "missing",
);
const printed = { title: "Local title", rawReference: "ميثاق 1940" };
assert.deepEqual(await match(printed, printed), ok(0));
assert.equal(
  (await match(printed, { ...printed, rawReference: "ميثاق 1941" })).status,
  "missing",
);
assert.deepEqual(
  await match(site, { ...site, title: "Shared catalogue page" }, site),
  ok(1),
);
const plain = await identifyRows([
  { work: "ref-1", item: { type: "book", title: "Ports", id: "ref-1" } },
]);
assert.deepEqual(matchRows(plain, plain), [{ status: "missing" }]);

// Exported eArchive RIS and library JSON must agree regardless of row order.
const original = [
  journal,
  chapter,
  primary,
  otherPage,
  site,
  ...featuredBooks,
].map(cleanRecord);
const exported = libraryRIS(original);
const expected = await identifyRows(citationRows(original));
const reloaded = await identifyRows(citationRows(parseRIS(exported).records));
assert.deepEqual(
  matchRows(expected, reloaded),
  expected.map((_, i) => ok(i)),
);
const project = reduceLibrary(undefined, {
  type: "createProject",
  name: "Private",
}).state;
const { state } = reduceLibrary(project, {
  type: "importRecords",
  projectId: project.projects[0].id,
  records: [...original].reverse(),
});
const {
  projects: [json],
} = await fileProjects(new File([JSON.stringify(state)], "library.json"));
const {
  projects: [ris],
} = await fileProjects(new File([exported], "library.ris"));
assert.deepEqual(
  matchRows(await identifyRows(ris.rows), await identifyRows(json.rows)),
  expected.map((_, i) => ok(expected.length - 1 - i)),
);
console.log(
  "Word source matching passed for edited metadata, multiple languages, chapters, scans, conflicts, ambiguous evidence and JSON/RIS exports.",
);
