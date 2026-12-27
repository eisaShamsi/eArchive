import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 780 },
  });
  p.setDefaultTimeout(16000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const live = process.env.LIVE;
  if (!live)
    await p.route(/^https:/, (route) => {
      const u = new URL(route.request().url());
      if (u.hostname !== "www.qdl.qa") return route.abort();
      if (u.searchParams.get("f[0]") !== "source_content_type:Manuscript")
        return route.abort();
      return route.fulfill({
        contentType: "text/html",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: '<ol id="search-results-list"><li class="search-result"><h3><a href="/en/archive/qnlhc/10667">Canon of Medicine</a></h3></li><li class="search-result"><h3><a href="https://example.org/not-qdl">untrusted</a></h3></li></ol>',
      });
    });
  const base = process.env.APP_URL || "http://localhost:4190";
  await p.goto(base + "#archives");
  await p.waitForSelector(".archiveCard");
  await p.waitForFunction(
    () => document.querySelector("#archiveCountry").options.length > 190,
  );
  assert.equal(await p.locator(".archiveCard").count(), 36);
  assert.equal(
    await p.locator(".archiveCard a").first().getAttribute("href"),
    "https://agda.ae/",
  );
  assert.equal(
    await p
      .locator(".archiveCard")
      .first()
      .locator("a")
      .last()
      .getAttribute("href"),
    "https://agda.ae/ar/archives",
  );
  await p.locator(".pinArchive").first().click();
  await p.waitForSelector("#editor");
  assert.equal(
    await p.inputValue("[name=url]"),
    "https://agda.ae/ar/archives?search={q}",
  );
  await p.click("#cancel");
  await p.click("#preferences .directoryLink[href='#archives']");
  await p.selectOption("#archiveCountry", "OM");
  assert.match(await p.locator("#archiveList").innerText(), /هيئة الوثائق/);
  await p.selectOption("#archiveCountry", "");
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 360);
  await p.fill("#archiveFilter", "بومباي");
  // Bombay also matches scholarly journals. Check the official archive and
  // make sure unrelated institutions have been filtered out.
  const bombay = p
    .locator(".archiveCard")
    .filter({ hasText: "Maharashtra State Archives" });
  assert.equal(await bombay.count(), 1);
  assert.equal(
    await bombay.getByText("فتح الموقع").getAttribute("href"),
    "https://mahaarchives.org/en/online-services/access-to-records/",
  );
  const names = await p.locator(".archiveCard h3").allTextContents();
  assert.ok(names.includes("مجلة فرع بومباي للجمعية الآسيوية الملكية"));
  assert.ok(!names.some((n) => n.includes("AGDA")));
  await p.fill("#archiveFilter", "المكتبة البريطانية");
  await p.fill("#archiveTerm", "عمان & Muscat");
  assert.equal(
    new URL(
      await p
        .locator('.archiveCard a[href*="q="]')
        .first()
        .getAttribute("href"),
    ).searchParams.get("q"),
    "عمان & Muscat",
  );
  await p.click("#newArchive");
  await p.fill("[name=label]", "اختبار");
  await p.fill("[name=url]", "https://example.org/");
  await p.click("#editor button:first-child");
  await p.click("#preferences .directoryLink[href='#archives']");
  await p.selectOption("#archiveMode", "custom");
  assert.equal(
    await p.locator(".archiveCard a").getAttribute("href"),
    "https://example.org/",
  );
  await p.click("#archives [data-page]");
  await p.selectOption("#scope", "manuscript");
  await p.fill("#hero input", "medicine");
  await p.press("#hero input", "Enter");
  await p.waitForSelector(".retry:enabled", { timeout: 60000 });
  console.log(
    "QDL",
    await p.locator("article").filter({ hasText: "مكتبة قطر الرقمية" }).count(),
    await p.locator("#online .row").innerText(),
  );
  await p
    .locator("article")
    .filter({ hasText: "مكتبة قطر الرقمية" })
    .first()
    .locator(".item")
    .click();
  assert.match(
    await p.locator("dialog a").first().getAttribute("href"),
    /^https:\/\/www.qdl.qa\/en\//,
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
