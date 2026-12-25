import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 850 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  if (!process.env.LIVE) await p.route(/^https:/, (r) => r.abort());
  await p.goto(process.env.APP_URL || "http://localhost:4190");
  await p.waitForSelector("#discover button");
  await p.evaluate(async () => {
    await document.fonts.ready;
    await document.querySelector(".hero img").decode();
    const img = new Image();
    img.src = getComputedStyle(
      document.querySelector(".domains span"),
    ).backgroundImage.slice(5, -2);
    await img.decode();
  });
  assert.equal(await p.locator(".domains button").count(), 6);
  await p.click("#showDomains");
  for (const kind of [
    "manuscript",
    "records",
    "report",
    "translations",
    "book",
    "all",
  ]) {
    await p.click('[data-domain="' + kind + '"]');
    assert.equal(await p.inputValue("#scope"), kind);
    assert.ok(
      await p
        .locator("#hero input")
        .evaluate((x) => document.activeElement === x),
    );
  }
  await p.selectOption("#scope", "manuscript");
  assert.equal(
    await p.getAttribute("[data-domain=manuscript]", "aria-pressed"),
    "true",
  );
  await p.click('nav a[href="#archives"]');
  await p.waitForSelector("#archives");
  await p.click('nav a[href="#indexing"]');
  await p.waitForSelector("#indexing");
  await p.click('nav [data-page="الرئيسية"]');
  await p.waitForSelector("#journeys");
  await p.click("#journeys a:first-child");
  await p.waitForSelector(".recordLink");
  const href = await p.locator(".recordLink").first().getAttribute("href");
  assert.match(href, /gadebate.un.org.*united-arab-emirates/);
  assert.equal(await p.locator("#discover").isVisible(), false);
  assert.deepEqual(errors, []);
  console.log("Search scopes, navigation, illustrations, UAE records", href);
} finally {
  await browser.close();
}
