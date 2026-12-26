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
