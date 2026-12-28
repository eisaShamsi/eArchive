import assert from "node:assert/strict";
import { sourceLineage } from "./source-lineage.js";
import {
  historicalComparison,
  supportingGroups,
} from "./historical-comparison.js";
import { evidenceFor } from "./cross-evidence.js";
import { searchPages } from "./gulf-pages.js";
import records from "./genealogy/qdl.json" with { type: "json" };

const lineage = (...items) => sourceLineage(items).groups;
const chart = (id, reference) => ({
  id,
  reference,
  author: "Lorimer",
  year: 1915,
});
const a = chart("a", "IOR/L/PS/20/C91/3, f 4");
const b = chart("b", "IOR/L/PS/20/C91/3, f. 9");
const c = chart("c", "IOR/L/PS/20/C91/4, f 1");
assert.deepEqual(lineage(a, b, c), [
  { ids: ["a", "b"], reason: "reference", reference: "IOR/L/PS/20/C91/3" },
]);
assert.equal(lineage(a, a, c).length, 0);
const matches = records.filter((r) => r.description.includes("القواسم"));
const charts = evidenceFor(
  matches.map((r) => ({ ...r, summary: r.description })),
  ["القواسم"],
);
assert.ok(
  lineage(...charts.items).some(
    (g) => g.reference === "IOR/L/PS/20/C91/3" && g.ids.length === 2,
  ),
);

const make = (id, text, extra = {}) => ({
  id,
  text,
  weight: 3,
  term: "الشارقة",
  url: "https://example.org/" + id,
  ...extra,
});
const original = make("doc", "الشارقة", { ids: ["doi:10.1234/case"] });
const [{ citedBy, ...linked }] = lineage(
  make("copy", "Source: https://doi.org/10.1234/CASE."),
  original,
);
assert.deepEqual(linked, {
  ids: ["copy", "doc"],
  reason: "citation",
  reference: "doi:10.1234/case",
});
assert.equal(citedBy.url, "https://example.org/copy");
assert.equal(lineage(make("copy", "10.1234/case"), original).length, 0);
assert.equal(
  lineage(make("copy", "نقلاً عن IOR/L/PS/20/C91/3."), a)[0].reason,
  "citation",
);
// The common cited source need not itself have appeared as a result.
// Keep links to the actual passages, including pages in alternate copies.
const arabic = make("ar", "الشارقة", {
  otherExcerpts: [make("ar-page", "نقلًا عن: DOI: ١٠.١٢٣٤/Case.", { page: 18 })],
});
const spanish = make("es", "Notas", {
  copies: [make("es-copy", "Según https://doi.org/10.1234/case", { page: 96 })],
});
const [fromCopy] = lineage(
  spanish,
  make("work", "الشارقة", { copies: [original] }),
);
assert.equal(fromCopy.reason, "citation");
assert.deepEqual(fromCopy.ids, ["es", "work"]);
assert.equal(fromCopy.citedBy.id, "es");
assert.equal(fromCopy.citedBy.page, 96);
assert.equal(fromCopy.citedBy.url, "https://example.org/es-copy");
const [fromShelf] = lineage(
  make("work", "الشارقة", { copies: [a] }),
  make("second", "الشارقة", { copies: [b] }),
  c,
);
assert.deepEqual(fromShelf, {
  ids: ["work", "second"],
  reason: "reference",
  reference: "IOR/L/PS/20/C91/3",
});
const [secondary] = lineage(arabic, spanish);
assert.equal(secondary.reason, "citation");
assert.equal(secondary.reference, "doi:10.1234/case");
assert.deepEqual(
  secondary.sample.map(({ id, page, url, text }) => [id, page, url, text]),
  [
    ["ar", 18, "https://example.org/ar-page", arabic.otherExcerpts[0].text],
    ["es", 96, "https://example.org/es-copy", spanish.copies[0].text],
  ],
);
const [multi] = lineage(arabic, spanish, make("zh", "来源：10.1234/CASE。"));
assert.equal(multi.connections.length, 2);
assert.ok(
  multi.connections.every(
    (e) => e.reason === "citation" && e.sample.length === 2,
  ),
);
const [bureau] = lineage(
  make("fr", "Selon TNA-FO-371-109817."),
  make("ru", "Источник: FO 371/109817"),
  make("other", "According to FO 371/109818"),
);
assert.deepEqual(bureau.ids, ["fr", "ru"]);
assert.equal(bureau.reference, "FO/371/109817");
const [shelf] = lineage(
  make("de", "Quelle: IOR/L/PS/20/C91/3, f. 8"),
  make("fa", "منبع: IOR/L/PS/۲۰/C۹۱/۳"),
  make("other", "Source: IOR/L/PS/20/C91/3/1"),
);
assert.deepEqual(shelf.ids, ["de", "fa"]);
for (const other of [
  "10.1234/case",
  "Bibliography: DOI: 10.1234/case",
  "Source: 10.1234/case.1",
  "Not quoted from 10.1234/case",
  "According to 10.1234/case/part",
  "Source: 10.1234/case+other",
])
  assert.equal(lineage(arabic, make("other", other)).length, 0, other);
assert.equal(
  lineage(
    make("a", "Source: National Archives"),
    make("b", "المصدر: National Archives"),
  ).length,
  0,
);
assert.equal(
  lineage(make("a", "Source: 10.1234/case. Quoted from 10.1234/case.")).length,
  0,
);
assert.equal(
  lineage(arabic, make("x", "Source: 10.1234/case.", { weight: 1 })).length,
  0,
);
assert.equal(
  lineage(arabic, make("x", "Source: 10.1234/case.", { indexOnly: true }))
    .length,
  0,
);

const passage =
  "The harbour master reported the arrival of seventeen vessels from Bombay during August and recorded their cargo of pearls for export to London";
// Keep independent review choices even when a source repeats the same
// long quotation. Give the common passage only one credit.
function quotedRecords(left, right) {
  return evidenceFor(
    [left, right].map((data, i) => ({
      title:
        "Annual report on the history of commerce in the harbour of Bombay",
      url: "https://repository" + i + ".test/book",
      excerpt: passage,
      ...data,
    })),
    ["Bombay"],
  );
}
for (const pair of [
  [{ doi: "10.1234/d.1" }, { doi: "10.1234/d.2" }],
  [{ isbn: "9780306406157" }, { isbn: "9780140328721" }],
  [{ reference: "IOR/L/PS/20/C91/3" }, { reference: "IOR/L/PS/20/C91/4" }],
  [{ title: "Trade" }, { title: "Gazetteer" }],
  ["Bombay received the shipment.", "Bombay did not receive the shipment."].map(
    (excerpt) => ({
      passages: [{ excerpt: passage }, { excerpt }],
    }),
  ),
]) {
  const { items, duplicates } = quotedRecords(...pair);
  assert.equal(duplicates, 0);
  assert.equal(new Set(items.map((i) => i.id)).size, 2);
  const history = historicalComparison(items);
  assert.equal(history.groups[0].reason, "text");
  assert.deepEqual(supportingGroups(items, history), {
    count: 1,
    providers: 1,
  });
}
assert.equal(quotedRecords({}, {}).duplicates, 1);
assert.equal(
  quotedRecords({ doi: "10.1234/d.1" }, { doi: "10.1234/d.1" }).duplicates,
  1,
);

const ocr = passage
  .replace("seventeen", "seventen")
  .replace("recorded", "recorced");
const [near] = lineage(make("p", passage), make("q", ocr, { page: 21 }));
assert.equal(near.reason, "similar");
assert.equal(near.sample[1].page, 21);
assert.equal(near.sample[1].text, ocr);
assert.equal(lineage(make("p", passage), make("q", passage))[0].reason, "text");
for (const unrelated of [
  ocr.replace("seventen", "fourteen"),
  ocr.replace("London", "Londn"),
  ocr.replace("pearls", "diamonds"),
  ocr.replace("Bombay", "not Bombay"),
  ocr.replace("recorced", "1914"),
  "All rights reserved. " + ocr,
])
  assert.equal(
    lineage(make("p", passage), make("q", unrelated)).length,
    0,
    unrelated,
  );
assert.equal(
  lineage(make("p", passage), make("q", ocr, { term: ocr })).length,
  0,
);
const dated = passage.replace("seventeen", "1847");
assert.equal(
  lineage(make("p", dated), make("q", ocr.replace("seventen", "1848"))).length,
  0,
);

const phrase =
  "تقرير مفصل عن حركة السفن في ميناء الشارقة خلال الشهر الأخير من موسم الغوص القديم";
assert.equal(
  lineage(make("1", phrase), make("2", phrase, { indexOnly: true })).length,
  0,
);
assert.equal(
  lineage(make("1", phrase), make("2", phrase, { weight: 1 })).length,
  0,
);
assert.equal(
  lineage(
    make("1", phrase, { term: phrase }),
    make("2", phrase, { term: phrase }),
  ).length,
  0,
);
assert.equal(
  lineage(make("1", phrase), make("2", "جميع الحقوق محفوظة " + phrase)).length,
  0,
);
assert.equal(
  lineage(make("1", phrase), make("2", "حركة السفن في ميناء الشارقة")).length,
  0,
);
const east = "泉州港历代海上贸易繁盛文书记录船舶进出港口及珍贵货物的交易情况";
assert.equal(
  lineage(
    make("1", east, { term: "泉州" }),
    make("2", "考证" + east, { term: "泉州" }),
  )[0].reason,
  "text",
);
const shared = lineage(
  make("1", phrase),
  make("2", "الشارقة", {
    otherExcerpts: [
      {
        text: "سأل عن " + phrase,
        term: "الشارقة",
        weight: 3,
        url: "https://example.org/2?p=17",
      },
    ],
  }),
);
assert.equal(shared[0].sample[1].url, "https://example.org/2?p=17");
assert.equal(shared[0].sample[1].text, "سأل عن " + phrase);

// Multiple files repeat two different excerpts, with FO 464/48 containing
// both on separate pages. Other files just mention the same place.
const names = [
  "Khaur al Madfaq",
  "Khor al Madfaq",
  "Khor Madfaq",
  "Khor Midfaq",
];
const pages = searchPages(["qdl", "agda"], names, {}).items;
const results = evidenceFor(
  pages.map((p) => ({ ...p, year: p.dateRange })),
  names,
);
const { groups, chronology } = sourceLineage(results.items);
const byId = new Map(results.items.map((i) => [i.id, i]));
const family = groups.find((g) => g.ids.includes("tna:TNA-FO-464-48"));
assert.equal(family.reason, "text");
assert.equal(family.ids.length, 6);
assert.equal(family.connections.length, 5);
assert.deepEqual(
  new Set(family.connections.flatMap(({ a, b }) => [a, b])),
  new Set(family.ids),
);
const relatedCopy = lineage(
  make("A", "short", { copies: [make("copy", phrase)] }),
  make("B", phrase),
);
assert.deepEqual(relatedCopy[0].ids, ["A", "B"]);
assert.equal(relatedCopy[0].sample[0].url, "https://example.org/copy");
assert.ok(
  family.sample.every(
    (s) => family.ids.includes(s.id) && s.url.startsWith("https://"),
  ),
);
assert.ok(family.ids.some((id) => byId.get(id).author === "IOR/R/15/4/3"));
assert.ok(family.ids.some((id) => byId.get(id).author === "FO 371/109817"));
assert.ok(!family.ids.includes("tna:TNA-FO-371-114648"));
assert.deepEqual(
  chronology.slice(0, 2).map(({ from, to }) => [from, to]),
  [
    [1820, 1953],
    [1934, 1949],
  ],
);
assert.equal(chronology.length, 8);

const sorted = sourceLineage([
  ...[
    "c 1953",
    "circa 1900",
    "1981?",
    "1500 هـ",
    "1420 AH",
    "1234 BCE",
    "1954–1901",
    "1960/65",
    "1900, 2001",
    "Unknown",
    undefined,
  ].map((year, i) => ({ id: "skip" + i, year, title: "1947" })),
  { id: "ambiguous", year: 1900, mismatch: true },
  { id: "later", year: "۱۹۸۹" },
  { id: "first", year: "١٨٩٥ م" },
  { id: "range", year: "1935–1980" },
  { id: "second", year: "1935-03-02" },
]).chronology;
assert.deepEqual(sorted, [
  { id: "first", from: 1895, to: 1895 },
  { id: "second", from: 1935, to: 1935 },
  { id: "range", from: 1935, to: 1980 },
  { id: "later", from: 1989, to: 1989 },
]);
console.log(
  "Shared excerpts, citations, file siblings and record date ranges passed.",
);
