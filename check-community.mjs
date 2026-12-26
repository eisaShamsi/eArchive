import assert from "node:assert/strict";
import { communitySearch, outlets, pressMatches } from "./community.js";
import catalogue from "./community.json" with { type: "json" };
import { supports } from "./research.js";
import { search } from "./sources.js";
import { planFor } from "./targets.js";

const find = (q, filters = {}) =>
  pressMatches(catalogue.items, q, { scope: "community", ...filters });
assert.equal(find("أخبار المجتمع").length, catalogue.items.length);
assert.equal(
  new Set(catalogue.items.map((a) => a.url)).size,
  catalogue.items.length,
);
for (const a of catalogue.items) {
  assert.ok(outlets[a.source]);
  assert.match(a.url, /^https:\/\//);
  assert.ok(
    planFor({ countries: [outlets[a.source].country] })
      .get("community")
      .has(a.source),
  );
}
assert.ok(
  find("أفراح", { countries: ["AE"] }).some((b) => b.url.endsWith("/1574363")),
);
assert.ok(find("تخرّج الشارقة", { countries: ["AE"] }).length);
assert.equal(find("أخبار المجتمع في الظفرة", { countries: ["PT"] }).length, 0);
assert.equal(
  find("أفراح", { archives: ["diario-de-lisboa"], from: "1950" }).length,
  0,
);
assert.ok(
  find("زواج", { countries: ["AR"], scope: "magazine" }).some((b) =>
    b.url.includes("page/n41/"),
  ),
);
assert.equal(find("زواج", { countries: ["AR"], scope: "newspaper" }).length, 0);
assert.ok(find("مدارس", { countries: ["SO"], language: "ita" }).length);
assert.equal(find("مدارس", { countries: ["SO"], language: "ara" }).length, 0);
assert.equal(find("زفاف مسقط وهمي").length, 0);
assert.ok(supports("fulltext", "newspaper"));
assert.ok(supports("fulltext", "magazine"));
assert.ok(!supports("libraryIndex", "community"));
global.fetch = async () => {
  throw Error("offline");
};
const rows = await communitySearch("أخبار المجتمع", {
  scope: "community",
  page: 1,
});
const next = await communitySearch("أخبار المجتمع", {
  scope: "community",
  page: 2,
});
assert.ok(
  rows.more &&
    next.rows.length &&
    !rows.rows.some((a) => next.rows.some((b) => a.url === b.url)),
);
const scoped = await search(
  { kind: "community" },
  "أخبار المجتمع",
  undefined,
  "",
  {
    page: 1,
    scope: "community",
    allowed: new Set(["press-zahratalkhaleej-ae"]),
  },
);
assert.ok(
  scoped.items.length &&
    scoped.items.every(
      (b) =>
        b.format === "magazine" &&
        b.refs[0][1].includes(".zahratalkhaleej.ae/"),
    ),
);
console.log(
  "Verified",
  catalogue.items.length,
  "headlines and clippings across",
  Object.keys(outlets).length,
  "outlets",
);

const { coverage } = await import("./press-coverage.js");
const summary = coverage(catalogue.items);
assert.equal(summary.total, 195);
assert.equal(summary.covered + summary.missing.length, 195);
assert.equal(coverage([]).covered, 0);
assert.equal(
  coverage([catalogue.items[0], catalogue.items[0]]).countries.get(
    outlets[catalogue.items[0].source].country,
  ).count,
  1,
);
for (const [country, stats] of summary.countries) {
  const results = find("أخبار المجتمع", { countries: [country] });
  assert.equal(results.length, stats.count);
  assert.ok(results.every((row) => !row.summary.includes("undefined")));
}
assert.ok(
  find("تخرج", { countries: ["KI"] }).some((a) =>
    a.url.endsWith("uekera-20240913/page/n5/mode/1up"),
  ),
);
assert.ok(
  find("نعي", { countries: ["NL"], from: "1811", to: "1811" }).some((a) =>
    a.url.includes("010244497"),
  ),
);
assert.ok(
  planFor({ countries: ["IR"] })
    .get("fulltext")
    .has("press-archive-ir"),
);
console.log(
  "Country coverage and historical page links verified",
  summary.covered,
  summary.missing,
);

// Test an offline search through the same packaged postings used by the site.
const { readFile } = await import("node:fs/promises");
const { fold } = await import("./search-intent.js");
const { expanded } = await import("./catalogues.js");
const { pressInventory } = await import("./press-coverage.js");
const { textParts } = await import("./local-ocr.js");
const inventory = pressInventory({}, textParts([]));
assert.ok(inventory.get("NR").texts >= 103);
const duplicate = {
  volumes: [null, ["press-nauru-gov-nr", "example", "Title", "2020", 1]],
};
assert.deepEqual(pressInventory({}, [duplicate, duplicate]).get("NR"), {
  records: 1,
  texts: 1,
});
assert.ok(supports("fulltext", "community"));
let reads = 0;
global.fetch = async (url) => {
  reads++;
  if (url.endsWith("/text.json")) throw Error("offline");
  assert.match(url, /^\.\/indices\/part-local-\d+\/\d+\.bin$/);
  return new Response(await readFile("public/" + url.slice(2)));
};
const pages = async (text, countries, archives) =>
  (
    await expanded(
      { kind: "fulltext" },
      text,
      new AbortController().signal,
      { scope: "community", countries, archives },
      fold,
      new Map(),
    )
  ).rows;
assert.deepEqual(await pages("أخبار المجتمع", ["NR"]), []);
assert.equal(reads, 0);
const bulletin = await pages("أخبار المجتمع Japan donates fire trucks", ["NR"]);
assert.ok(
  bulletin.some((r) =>
    r.url.endsWith("/nauru_bulletin__01_28jan2020__205_.pdf#page=1"),
  ),
);
assert.ok(bulletin.every((r) => r.category.includes("نشرة محلية")));
assert.deepEqual(
  await pages("Japan donates fire trucks", ["EG"], ["press-nauru-gov-nr"]),
  [],
);
assert.deepEqual(await pages("bombay", [], ["bombay"]), []);
const historic = await pages(
  "Book Fair in Beit Sahour",
  ["PS"],
  ["jerusalem-dawn"],
);
assert.ok(
  historic.some((r) =>
    r.url.endsWith("jerusalem-palestinian-weekly.1984-07-13/page/n2/mode/1up"),
  ),
);
console.log(
  "Verified community OCR on publisher PDFs and historical newspapers",
);
const report = await expanded(
  { kind: "fulltext" },
  "Funafuti Annual Report 2016",
  new AbortController().signal,
  { scope: "report", countries: ["TV"] },
  fold,
  new Map(),
);
assert.ok(
  report.rows.some(
    (r) => r.format === "report" && r.url.endsWith("260417.pdf#page=2"),
  ),
);
assert.deepEqual(await pages("Funafuti Annual Report 2016", ["TV"]), []);
