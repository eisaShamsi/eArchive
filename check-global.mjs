import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { pace } from "./pace.js";
import { countrySources, globalRecord } from "./global.js";
import { planFor } from "./targets.js";
const rows = JSON.parse(
  gunzipSync(readFileSync("public/indices/globalDocs.bin")),
);
const un = new Set(
  rows.filter(([id]) => id.startsWith("un")).map(([id]) => id.slice(2)),
);
assert.equal(un.size, 195);
for (const code of un)
  assert.ok(
    planFor({ countries: [code] })
      .get("globalDocs")
      .has("un" + code),
  );
for (const row of rows) {
  assert.ok(countrySources.has(row[0]));
  assert.match(
    globalRecord(row).url,
    /^https:\/\/(gadebate\.un\.org|www\.constituteproject\.org|whc\.unesco\.org|history\.state\.gov|documents\.worldbank\.org)\//,
  );
}
const r = { incremental: true, count: 164000, total: 2431178, kind: "partial" };
assert.match(pace(r, 1798147409).speed, /164,000/);
assert.match(pace(r, 1798147409).eta, /نحو/);
assert.match(pace(r, 1798247409).eta, /قديم/);
assert.equal(pace({ kind: "link" }).eta, "—");
assert.equal(pace({ kind: "done", count: 100, seconds: 2 }).speed, "50 سجل/ث");
assert.equal(
  pace({ ...r, count: 184000, samples: [[1798233809, 184000]] }, 1798233809)
    .speed,
  "20,000 سجل/يوم",
);
const hourly = Array.from({ length: 25 }, (_, i) => [
  1798247409 + i * 3600,
  164000 + Math.min(i, 20) * 50000,
]);
assert.equal(
  pace({ ...r, count: 1164000, samples: hourly }, hourly.at(-1)[0]).speed,
  "1,000,000 سجل/يوم",
);
const url = process.env.APP_URL || "http://localhost:4190";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({ serviceWorkers: "block" });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  if (!process.env.LIVE) await p.route(/^https:/, (r) => r.abort());
  await p.goto(url + "#indexing");
  await p.waitForSelector("#indexing tbody tr");
  await p.waitForSelector("#reloadIndex:enabled");
  await p.fill("#indexQuery", "المكتبة البريطانية");
  console.log((await p.innerText("#indexing tbody")).slice(0, 270));
  for (const width of [360, 1024, 1101, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
  }
  for (const [ids, query, pattern] of [
    [
      "unVA,unPS",
      "الأمم المتحدة",
      /gadebate.un.org\/en\/\d+\/(holy-see|palestine-state)$/,
    ],
    ["whAE", "العين", /whc\.unesco\.org\/ar\/list\/\d+\//],
    ["frUS", "FRUS", /history\.state\.gov\/historicaldocuments\/frus/],
    ["ccOM", "دستور", /constituteproject.org\/constitution\/Oman/],
    ["wbAE", "Prosperity", /documents.worldbank.org\/curated/],
  ]) {
    await p.goto(
      url +
        "?scope=records&archives=" +
        ids +
        "&q=" +
        encodeURIComponent(query),
    );
    await p.waitForSelector(".recordLink");
    await p.waitForSelector(".retry:enabled");
    const hrefs = await p
      .locator(".recordLink")
      .evaluateAll((links) => links.map((l) => l.href));
    console.log(
      ids,
      hrefs.length,
      hrefs[0],
      await p.locator("#targetFilters output").allTextContents(),
    );
    assert.ok(hrefs.length);
    for (const href of hrefs) assert.match(href, pattern);
    if (ids.includes(","))
      assert.equal(await p.locator("#sourceFilter option").count(), 3);
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
