import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage();
p.on("pageerror", console.error);
await p.goto("http://localhost:3000");
await p.waitForSelector("article", { timeout: 5000 });
for (const width of [1440, 390, 320]) {
  await p.setViewportSize({ width, height: 960 });
  await p.evaluate(() => document.fonts.ready);
  assert.equal(await p.evaluate(() => document.body.scrollWidth), width);
}
await p.fill("input", "٩٧٨١٩٦١٦٢٨٢٩٨");
await p.press("input", "Enter");
assert.equal(await p.locator("article").count(), 1);
await p.click(".item");
assert.deepEqual(await p.locator("dialog a b").allTextContents(), [
  "48.09 ر.س",
  "51.52 ر.س",
  "79 ر.س",
]);
await p.click("dialog .save");
await p.reload();
await p.click("#saved");
assert.equal(await p.locator("article").count(), 1);
await p.click("#cats");
await p.click('[data-page="روايات"]');
assert.equal(await p.locator("article").count(), 3);
await browser.close();
