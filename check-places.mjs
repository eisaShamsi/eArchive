import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { placeFor } from "./places.js";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { pageMatches, searchPages } from "./gulf-pages.js";
import { discover } from "./discovery.js";
import { intentRank, searchIntent } from "./search-intent.js";
import records from "./gulf-pages.json" with { type: "json" };

const data = JSON.parse(
  gunzipSync(readFileSync("public/indices/gulf-positions.bin")),
);
assert.ok(data.pages.length >= 1563);
const miniature = {
  pages: [
    ["A", 1, 0],
    ["A", 2, 3],
  ],
  postings: { east: [0], west: [1], coast: [3] },
};
assert.equal(
  pageMatches(miniature, [["east", "west"]])
    .get("A")
    .get(1),
  "east west",
);
for (const phrase of [
  ["west", "coast"],
  ["west", "east"],
  ["east", "coast"],
  ["constructor"],
])
  assert.equal(pageMatches(miniature, [phrase]).size, 0);
const scouts = searchPages(["agda"], ["Trucial Oman Scouts"], {}, data);
assert.deepEqual(scouts.items.map((b) => b.author).sort(), [
  "FCO 8/1609",
  "FO 1016/918",
  "FO 371/140133",
]);
const query = "خور المدفق";
const known = await discover(query, "", new AbortController().signal);
assert.equal(known.place, "291587");
assert.ok(known.aliases.includes("Khaur al Madfaq"));
for (const name of [
  query,
  "خَـوْر المدفّق",
  "Khor al-Midfaq",
  "Khor Al Madfaq",
  "Khaur al Madfaq",
  "Khawr al Madfaq",
]) {
  const local = await placeFor(name);
  assert.equal(local.place, known.place);
  const { items } = searchPages(
    ["agda", "qdl"],
    [name, ...local.aliases],
    {},
    data,
  );
  assert.equal(new Set(items.map((b) => b.author)).size, 10);
  assert.equal(items.flatMap((b) => b.passages).length, 16);
}
assert.ok((await placeFor("خور دبي")).aliases.includes("Dubai Creek"));
assert.equal(await placeFor("قلعة بهلا"), undefined);
const intent = { ...searchIntent(query), place: known.place };
for (const title of [
  "شاطئ المدفق",
  "جسر المدفق قرب خور خوير",
  "خور آخر عند منطقة المدفق",
  "خور المدفقين",
])
  assert.equal(intentRank({ title }, intent), Infinity);
const names = [query, ...known.aliases];
const pick = (a, b = {}) => searchPages(a, names, b).items;
assert.equal(pick(["agda"]).length, 7);
assert.equal(pick(["qdl"]).length, 3);
assert.equal(pick(["agda", "qdl"], { language: "ara" }).length, 0);
assert.equal(pick(["agda", "qdl"], { from: "1955", to: "1955" }).length, 1);
assert.equal(pick([]).length, 0);
assert.equal(
  searchPages(["agda", "qdl"], ["Khor unrelated Madfaq"], {}).items.length,
  0,
);
const urls = new Set();
for (const file of records)
  for (const page of file.pages) {
    const u = new URL(page.url);
    assert.equal(
      u.origin,
      file.source === "agda" ? "https://agda.ae" : "https://www.qdl.qa",
    );
    assert.ok(!urls.has(page.url));
    urls.add(page.url);
    if (file.source === "agda")
      assert.equal(+u.searchParams.get("page"), page.page);
    assert.ok(page.text || page.quote || (file.source === "agda" && data.pages.some(([ref,n]) => ref === file.reference && n === page.page)));
  }
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const base = process.env.APP_URL || "http://localhost:3000";
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:/, (r) => r.abort());
  await page.goto(base);
  await page.fill("#hero input", query);
  await page.press("#hero input", "Enter");
  await page.waitForSelector(".retry:enabled");
  const cards = page.locator("#grid article:has(.resultQuote)");
  assert.equal(await cards.count(), 10);
  assert.ok(
    (await page.locator("#meaning").innerText()).includes("Khaur al Madfaq"),
  );
  assert.match(await page.locator(".hitSummary").innerText(), /16.*10/);
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 375);
  await cards.filter({ hasText: "371/114648" }).locator(".item").click();
  const links = page.locator(".pageHits li a");
  assert.equal(await links.count(), 4);
  assert.match(await links.nth(1).getAttribute("href"), /page=84/);
  assert.match(
    await page.locator(".pageHits").innerText(),
    /western side of the Khor al Madfaq/,
  );
  await links.nth(1).locator("..").locator("button").click();
  await page.waitForSelector("#pvNote p bdi");
  assert.equal(await page.locator("mark").count(), 0);
  assert.match(await page.innerText("#pvNote"), /الكلم/);
  await page.click("#pvClose");
  await page.click("#close");
  await cards.filter({ hasText: "IOR/R/15/4/3" }).locator(".item").click();
  await page.locator('.pageHits li:has(a[href*="0x00008b"]) button').click();
  await page.waitForSelector("#pvInk:not([hidden]) .pvCurrent");
  assert.equal(await page.locator(".pvMark").count(), 2);
  await page.click("#pvClose");
  await page.click("#close");
  await page.click("#editMeaning");
  assert.ok((await page.inputValue("#synonyms")).includes("Khor Midfaq"));
  for (const [params, n] of [
    ["within=body&archives=qdl", 3],
    ["archives=agda&from=1955&to=1955", 1],
    ["within=title&archives=agda", 0],
    ["scope=book", 0],
    ["scope=records&countries=AE", 7],
  ]) {
    await page.goto(
      base + "/search.html?q=" + encodeURIComponent(query) + "&" + params,
    );
    await page.waitForSelector(".retry:enabled");
    assert.equal(await cards.count(), n, params);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Geographic aliases, archival pages, mobile results, scoping and evidence links passed",
  );
} finally {
  await browser.close();
}
