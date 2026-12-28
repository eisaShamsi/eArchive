import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const root = (process.env.APP_URL || "http://127.0.0.1:4432").replace(
  /\/$/,
  "",
);
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({
    viewport: { width: 1240, height: 880 },
    serviceWorkers: "block",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(60000);
  // Exercise only the shipped catalogue. Live provider results change daily.
  await p.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(root + "/")
      ? r.continue()
      : r.abort(),
  );
  await p.goto(root + "/search.html?q=" + encodeURIComponent("مشجرة القواسم"), {
    waitUntil: "domcontentloaded",
  });
  const cc = p.locator("#resultCrossCheck");
  await cc.locator("summary").first().click();
  await cc.getByText("مصدران", { exact: true }).waitFor();
  assert.equal(await p.inputValue("#scope"), "genealogy");
  assert.equal(await p.inputValue("#familyType"), "chart");
  await cc.locator("select").nth(0).selectOption("supports");
  await cc.locator("select").nth(1).selectOption("disputes");
  await cc.getByText("توجد شواهد متعارضة", { exact: true }).waitFor();
  await cc.locator("input").fill("الشارقة");
  await cc.locator("input").press("Enter");
  await cc.getByText("مصدر واحد", { exact: true }).waitFor();
  assert.equal(await cc.locator("select").first().inputValue(), "");
  await p.setViewportSize({ width: 390, height: 845 });
  await p.selectOption("#uiLanguage", "en");
  await cc.getByText("Cross-check", { exact: true }).waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.selectOption("#uiLanguage", "ar");
  await p.fill("#familyPlace", "الشارقة");
  await p.click("#searchForm button");
  await p.locator('#grid a.recordLink[href*="qdl.qa"]').first().waitFor();
  assert.equal(
    await p.locator('#grid a.recordLink[href*="archive.org"]').count(),
    0,
  );
  await p.goto(root + "/research.html", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#uiLanguage");
  await p.fill("#query", "خور المدفق");
  await p.click("#question button");
  const pilot = p.locator("#pilotCrossCheck");
  await pilot.locator("summary").first().click();
  await pilot.locator(".evidenceCards a").first().waitFor();
  assert.ok((await pilot.locator("select").count()) > 0);
  assert.deepEqual(errors, []);
  console.log(
    "Chart filters, assessment, disputes, mobile layout, English and pilot comparison passed.",
  );
} finally {
  await b.close();
}
