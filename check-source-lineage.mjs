import assert from "node:assert/strict";
import { sourceLineage } from "./source-lineage.js";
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
