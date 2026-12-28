import assert from "node:assert/strict";
import { evidenceFor, reviewSummary } from "./cross-evidence.js";
const term = "القواسم";
const make = (url, extra = {}) => ({ title: "تاريخ القَواسِم", url, ...extra });
const rows = [
  make("https://archive.org/details/test/page/n1"),
  make("https://archive.org/download/test/a.pdf#page=23"),
  make("https://agda.ae/ar/archives/TNA/FO/371/114648?page=1"),
  make("https://agda.ae/en/archives/TNA/FO/371/114648?page=3"),
  make("https://www.qdl.qa/en/archive/81055/vdc_100023876399.0x000009", {
    reference: "IOR/L/PS/20/C91/3, f 5",
  }),
  make("https://searcharchives.bl.uk/catalog/041-002757118", {
    author: "IOR/L/PS/20/C91/3, f 5",
  }),
  make("https://www.qdl.qa/en/archive/81055/vdc_100023876399.0x00000a", {
    reference: "IOR/L/PS/20/C91/3, f 6A",
  }),
  make("javascript:alert(1)"),
  make("https://user:abc@example.com"),
  make("https://another.org", {
    title: "القرن التاسع عشر",
    excerpt: "ذكر القواسم في الصفحة",
  }),
  make("https://not-a-match.org", { title: "السفن والموانئ" }),
];
const result = evidenceFor(rows, [term]);
assert.equal(result.items.length, 5);
assert.equal(result.sources, 4);
assert.equal(result.duplicates, 3);
assert.equal(result.excerpts, 1);
assert.equal(result.items[0].origin, "another.org");
const labels = new Map(result.items.map((i) => [i.id, "supports"]));
assert.deepEqual(reviewSummary(result.items, labels), {
  yes: 4,
  no: 0,
  conflict: false,
});
labels.set(result.items[0].id, "disputes");
assert.deepEqual(reviewSummary(result.items, labels), {
  yes: 3,
  no: 1,
  conflict: true,
});
const editions = evidenceFor(
  [
    make("https://doi.org/10.1234/record", { year: 1950 }),
    make("https://study.org/1", { doi: "10.1234/Record", year: 1952 }),
  ],
  [term],
);
assert.equal(editions.sources, 1);
assert.ok(editions.items[0].mismatch);
assert.equal(evidenceFor(rows, ["القاسم"]).sources, 0);
assert.equal(evidenceFor(rows, ["رأس الخيمة"]).sources, 0);
assert.equal(
  evidenceFor(
    [
      {
        title: "A book",
        url: "https://example.org/a",
        passages: [
          { excerpt: "a sample" },
          { labels: ["Al Bu Shamis"], url: "https://example.org/a#p2" },
        ],
      },
    ],
    ["آل بوشامس", "Al Bu Shamis"],
  ).items[0].url,
  "https://example.org/a#p2",
);
const mirror = [
  make("https://a.test/a", {
    title: "تقرير مطول ومشترك عن القواسم والملاحة والتجارة في الخليج العربي",
  }),
  make("https://b.test/b", {
    title: "تقرير مطول ومشترك عن القواسم والملاحة والتجارة في الخليج العربي",
  }),
];
assert.equal(evidenceFor(mirror, [term]).sources, 1);
console.log(
  "Cross-check passed: identifiers, aliases, duplicates, source counts, conflicts, excerpts and unsafe links.",
);
