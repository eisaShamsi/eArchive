import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { groups, directory } from "./markets.js";
import { link } from "./sources.js";
const query = "سيد الخواتم";
for (const engine of directory)
  assert.ok(decodeURIComponent(link(engine, query)).includes(query));
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const feed = process.env.USED_FEED
  ? JSON.parse(readFileSync(process.env.USED_FEED))
  : [
      {
        title: query,
        source: "Bookends",
        grade: "جيدة",
        condition: "used",
        price: 23,
        currency: "AED",
        url: "https://example.org/a",
      },
      {
        title: "Sapiens",
        source: "World of Books",
        grade: "جيدة جدًا",
        condition: "used",
        price: 9,
        currency: "GBP",
        url: "https://example.org/b",
      },
    ];
try {
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 820 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(30000);
  await page.route(/^https:/, (route) =>
    route.request().url().endsWith("/used.json")
      ? route.fulfill({
          json: feed,
          headers: { "Access-Control-Allow-Origin": "*" },
        })
      : route.abort(),
  );
  await page.goto(process.env.APP_URL || "http://localhost:3000");
  await page.selectOption("#scope", "book");
  await page.click("#used");
  await page.waitForSelector(".usedTag");
  if (!process.env.USED_FEED) {
    assert.equal(await page.inputValue("#hero input"), "");
    assert.equal(await page.locator("#grid .usedTag").count(), 2);
  }
  await page.selectOption("#sellerFilter", "World of Books");
  if (!process.env.USED_FEED)
    assert.equal(await page.locator("#grid .usedTag").count(), 1);
  assert.match(await page.locator("article").first().innerText(), /\u20C3/);
  await page.selectOption("#sellerFilter", "");
  await page.fill("#hero input", query);
  await page.press("#hero input", "Enter");
  await page.waitForSelector(".usedTag");
  assert.equal(
    await page.locator("#online .markets a").count(),
    directory.length,
  );
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 360);
  await page.waitForSelector(".retry:enabled", { timeout: 45000 });
  await page.locator(".item").first().click();
  assert.match(await page.locator("dialog").innerText(), /\u20C3/);
  assert.equal(
    (await page.locator('dialog a[href*="amazon."]').count()) >=
      groups["أمازون"].length,
    true,
  );
  assert.equal(
    await page.locator('dialog a[href*="LH_ItemCondition"]').count(),
    groups.eBay.length,
  );
  await page.click("dialog .save");
  await page.reload();
  await page.click("#saved");
  assert.match(await page.locator("#grid").innerText(), /مستعمل/);
  await page.click("#settings");
  await page.selectOption("#preset", "0");
  await page.click("#editor button:first-child");
  assert.match(await page.locator("#engines").innerText(), /Bookends/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
