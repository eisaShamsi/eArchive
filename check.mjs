import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage();
p.on("pageerror", console.error);
const appUrl = process.env.APP_URL ?? "http://localhost:3000";
// This suite checks the built-in catalogue. Live providers may replace its
// cards mid-click and are exercised separately in the online search tests.
if (!process.env.LIVE && !process.env.OFFLINE_TEST) {
  const origin = new URL(appUrl).origin;
  await p.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
}
await p.goto(appUrl);
await p.waitForSelector("article", { timeout: 5000 });
for (const width of [1440, 390, 320]) {
  await p.setViewportSize({ width, height: 960 });
  await p.evaluate(() => document.fonts.ready);
  assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
}
await p.fill("#hero input", "٩٧٨١٩٦١٦٢٨٢٩٨");
await p.press("#hero input", "Enter");
assert.equal(await p.locator("article").count(), 1);
await p.click(".item");
const prices = await p.locator("dialog a b").allTextContents();
assert.ok(prices.length >= 2 && prices.every((t) => t.startsWith("\u20C3 ")));
assert.ok(
  prices.every(
    (t, i) =>
      !i || parseFloat(t.slice(2)) >= parseFloat(prices[i - 1].slice(2)),
  ),
);
assert.match(await p.locator("dialog").innerText(), /\u20C1/);
await p.click("dialog .save");
await p.reload();
await p.click("#saved");
assert.equal(await p.locator("article").count(), 1);
await p.click("#cats");
await p.click('[data-page="روايات"]');
assert.equal(await p.locator("article").count(), 3);
await p.click("#about");
assert.match(
  await p.locator("dialog .about h3.aboutBrand").textContent(),
  /أرشيف عيسى[\s\S]*eArchive/,
);
assert.equal(await p.locator("dialog .uae").count(), 1);
await p.keyboard.press("Escape");
await p.click("#settings");
await p.click("#aboutPrefs");
assert.match(
  await p.locator("dialog").innerText(),
  /عيسى بن راشد الحصان الشامسي/,
);
await p.click("#close");
await p.click("#back");
await p.waitForSelector("main");
if (process.env.OFFLINE_TEST) {
  await p.waitForFunction(
    () => navigator.serviceWorker.controller !== null,
    null,
    { timeout: 10000 },
  );
  await p.context().setOffline(true);
  await p.reload();
  await p.click("#saved");
  assert.equal(await p.locator("article").count(), 1);
  await p.fill("#hero input", "حنان لاشين");
  await p.press("#hero input", "Enter");
  await p.waitForSelector("article img");
  assert.ok(
    await p.locator("article img").evaluate(async (img) => {
      await img.decode();
      return img.naturalWidth;
    }),
  );
  await p.fill("#hero input", "عُمان عبر التّاريخ");
  await p.press("#hero input", "Enter");
  assert.equal(
    await p.locator("article strong").first().textContent(),
    "عمان عبر التاريخ",
  );
  await p.goto(new URL("reading.html", p.url()).href);
  assert.equal(await p.locator("h1").innerText(), "سجل القراءة");
}
await browser.close();
