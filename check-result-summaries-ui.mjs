import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const root = (process.env.APP_URL || "http://127.0.0.1:4690").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: 360, height: 840 },
  serviceWorkers: "block",
});
page.setDefaultTimeout(45000);
const errors = [],
  translations = [];
page.on("pageerror", (e) => errors.push(e.message));
const summary =
  "This paper compares the drawings and photographs of two historic ports.";
const fixtures = [
  {
    title: ["Harbour plans"],
    issued: { "date-parts": [[1912]] },
    author: [{ family: "Ng", given: "Li" }],
  },
  { title: ["Harbour plans and charts"], abstract: summary },
  { title: ["Harbour plans, appendix " + "x".repeat(180)] },
].map((work, i) => ({
  ...work,
  DOI: "10.1123/port" + i,
  type: "journal-article",
}));
await page.addInitScript(() => {
  localStorage.setItem(
    "ear-settings",
    JSON.stringify({
      revision: 16,
      theme: "classic",
      font: "default",
      onlineSummaries: true,
      engines: [{ name: "Crossref", kind: "crossref", enabled: true }],
    }),
  );
});
await page.route("**/*", (r) => {
  const url = new URL(r.request().url());
  if (url.origin === new URL(root).origin) return r.continue();
  if (url.hostname === "api.crossref.org")
    return r.fulfill({
      json: { message: { "total-results": fixtures.length, items: fixtures } },
      headers: { "access-control-allow-origin": "*" },
    });
  if (url.hostname === "translate.googleapis.com")
    translations.push(url.searchParams.get("q"));
  return r.abort();
});

const covers = async (selector, lang) => {
  const results = page.locator(selector);
  await results.first().waitFor();
  const count = await results.count();
  const preview = results.locator(".resultSummary");
  assert.equal(await preview.count(), count);
  assert.equal(await preview.locator("button,a").count(), 0);
  assert(
    await preview.evaluateAll(
      (boxes, code) =>
        boxes.every(
          (box) =>
            box.lang === code &&
            box.dir === (code === "ar" ? "rtl" : "ltr") &&
            box.querySelector(".summaryOrigin")?.textContent.trim() &&
            box.querySelector(".summaryText")?.textContent.trim() &&
            box.clientWidth > 0 &&
            box.scrollWidth <= box.clientWidth + 1,
        ),
      lang,
    ),
    selector + " · " + lang,
  );
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
};
const language = async (code) => {
  await page.selectOption("#uiLanguage", code);
  await page.waitForSelector(".resultSummary[lang=" + code + "]");
};
try {
  await page.goto(root + "/?q=Harbour%20plans");
  const cards = page.locator("#grid article");
  await cards.nth(2).waitFor();
  await page.waitForSelector(".retry:enabled");
  await covers("#grid .item", "ar");
  const sparse = cards
    .filter({ has: page.locator('a[href*="10.1123/port0"]') })
    .first();
  const text = sparse.locator(".summaryText");
  const ar = await text.innerText();
  assert.match(ar, /[\u0600-\u06ff]/u);
  await language("en");
  await covers("#grid .item", "en");
  assert.notEqual(await text.innerText(), ar);
  assert.match(
    await cards
      .filter({ hasText: "and charts" })
      .first()
      .locator(".summaryText")
      .innerText(),
    /drawings/,
  );
  await sparse.locator(".item").click();
  await page.waitForSelector("#recordSummary .summaryText");
  assert.match(await page.innerText("#recordSummary"), /1912/);
  assert(
    await page
      .locator("dialog[open]")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await page.click("dialog[open] .save");
  await page.click("#close");
  await page.click("#saved");
  await page.waitForSelector("#grid article .resultSummary");
  await covers("#grid .item", "en");
  await language("ar");
  await covers("#grid .item", "ar");
  await page.goto(
    root + "/research.html#q=" + encodeURIComponent("خور المدفق"),
  );
  await page.waitForSelector("#results .card .match");
  await covers("#results .card", "ar");
  const gulf = page
    .locator("#results .card")
    .filter({ hasText: "File 0255 Boundaries" })
    .first();
  await gulf.waitFor();
  assert.match(
    await gulf.locator(".summaryText").innerText(),
    /مراسلات أغسطس 1937/,
  );
  const firstHit = page.locator("#results .card > .match p").first();
  assert.ok(await firstHit.isVisible());
  const evidence = await firstHit.innerText();
  await language("en");
  await covers("#results .card", "en");
  assert.ok(await firstHit.isVisible());
  assert.equal(await firstHit.innerText(), evidence);
  assert.match(await gulf.locator(".summaryText").innerText(), /August 1937/);
  assert.ok(await page.locator(".seePositions").first().isVisible());
  assert.deepEqual(
    translations,
    [],
    "No translation request from previews or metadata",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Summaries on search, detail, saved records and full-text results passed with Arabic, English and no preview network requests.",
  );
} catch (e) {
  console.error(errors, (await page.locator("body").innerText()).slice(-600));
  throw e;
} finally {
  await browser.close();
}
