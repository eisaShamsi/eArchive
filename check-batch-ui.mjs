import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { labels } from "./ui-locales/batch.js";
const root = (process.env.APP_URL || "http://127.0.0.1:4660").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 375, height: 812 },
});
page.setDefaultTimeout(45000);
await page.routeWebSocket(/.*/, () => {});
const dialog = page.locator("dialog.libDialog[open]");
const file = dialog.locator(".batchFile");
const cards = dialog.locator(".batchRow");
const errors = [],
  calls = [];
page.on("pageerror", (e) => errors.push(e.message));
const click = (cls) => dialog.locator("." + cls).click();
const width = async () =>
  assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
try {
  await page.setContent(
    '<meta charset="utf-8"><style>body{font:18px DejaVu Sans}</style><p>PRIVATE-HEADER 10.1111/secret</p><div dir="rtl" style="break-before:page">قائمة المراجع</div><p>[1] Jones, A. (2020). Cities. DOI 10.1234/sample</p><p>[2] Smith, B. (2021). Old towns</p><p style="break-before:page">and ports. Printed Press.</p><p>[3] West, C. (2020). Eastern History.</p><p>Appendix A</p><p>PRIVATE-APPENDIX</p>',
  );
  const pdf = await page.pdf();
  await page.setContent(
    '<meta charset="utf-8"><p>References</p><p>Sard al-Dhat</p><p>ISBN: 9789948168515</p><p>DOI: 10.1038/nature12373</p><p>PMID: 31452104</p>',
  );
  const guide = await page.pdf();
  await page.context().route(/^https?:/, async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (req.method() !== "GET" || /private|secret/i.test(u.href))
      errors.push("Unexpected request " + u.origin);
    if (u.origin === new URL(root).origin) return route.continue();
    if (
      ["raw.githubusercontent.com", "api.frankfurter.dev"].includes(u.hostname)
    )
      return route.abort();
    calls.push(u.href);
    if (u.hostname === "api.crossref.org" && u.href.endsWith("sample")) {
      assert.equal(req.headers().referer, undefined);
      return route.fulfill({
        json: {
          message: {
            DOI: "10.1234/sample",
            title: ["Retrieved title"],
            type: "journal-article",
            author: [{ family: "Jones", given: "A" }],
          },
        },
      });
    }
    return route.fulfill({ status: 404, body: "{}" });
  });
  await page.goto(root + "/#library", { waitUntil: "domcontentloaded" });
  await page.click(".libCreate");
  await dialog.locator('[name="name"]').fill("مشروع المراجع");
  await dialog.locator("button[type=submit]").click();
  await page.click(".libBatch");
  await width();
  await file.setInputFiles({
    name: "PRIVATE-FILE.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await dialog.locator('[name="from"]').fill("100");
  await click("batchPreview");
  await dialog.locator(".libError:not(:empty)").waitFor();
  await dialog.locator('[name="from"]').fill("");
  await click("batchPreview");
  await cards
    .first()
    .or(dialog.locator(".libError:not(:empty)"))
    .first()
    .waitFor();
  await width();
  assert.equal(await cards.count(), 3, await dialog.innerText());
  assert.match(await cards.nth(1).innerText(), /Old towns and ports/);
  assert.doesNotMatch(await dialog.innerText(), /PRIVATE/);
  assert.equal(await dialog.locator(".batchSave").isDisabled(), true);
  assert.deepEqual(calls, []);
  await click("batchAll");
  await cards.last().locator(".batchChoice").uncheck();
  await click("batchLookup");
  await cards.first().getByText("Retrieved title", { exact: true }).waitFor();
  assert.equal(calls.length, 1);
  await cards.nth(1).locator("summary").click();
  await cards.nth(1).locator('[name="title"]').fill("مدن تاريخية");
  await click("batchSave");
  await dialog.waitFor({ state: "hidden" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page
    .locator(".libCard h4")
    .filter({ hasText: "مدن تاريخية" })
    .waitFor();
  assert.equal(await page.locator(".libCard").count(), 2);
  await page.click(".libBatch");
  await file.setInputFiles({
    name: "PRIVATE-IDS.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      'id\n"10.1234/sample"\n9789948168515\nINVALID\n9789948168515',
    ),
  });
  await click("batchPreview");
  await cards.first().waitFor();
  assert.equal(await cards.count(), 4);
  assert.equal(await dialog.locator(".batchChoice:disabled").count(), 3);
  await click("batchLookup");
  await cards
    .nth(1)
    .getByText(/eArchive/)
    .waitFor();
  assert.equal(calls.length, 1);
  await click("batchSave");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await page.locator(".libCard").count(), 3);
  await page.click(".libBatch");
  await file.setInputFiles({
    name: "PRIVATE-GUIDE.pdf",
    mimeType: "application/pdf",
    buffer: guide,
  });
  await click("batchPreview");
  await cards.first().waitFor();
  assert.equal(await cards.count(), 3);
  assert.match(await cards.first().innerText(), /Sard al-Dhat/);
  await cards.nth(1).locator(".batchChoice").check();
  assert.match(await dialog.locator(".batchLookup").innerText(), /\(1\)/);
  await cards.nth(2).locator(".batchChoice").check();
  assert.match(await dialog.locator(".batchLookup").innerText(), /\(2\)/);
  assert.equal(calls.length, 1);
  await click("batchReset");
  await file.setInputFiles([]);
  await dialog
    .locator(".batchInput")
    .fill(Array.from({ length: 55 }, (_, i) => "10.1234/TEST" + i).join("\n"));
  await click("batchPreview");
  await cards.first().waitFor();
  assert.match(await dialog.locator(".batchLookup").innerText(), /50/);
  await click("batchNext");
  await click("batchPrev");
  // Stop on the first progress update, even when the Playwright process
  // and Chromium compete for CPU for longer than the next lookup interval.
  await page.evaluate(() => {
    const status = document.querySelector(".batchStatus");
    const watcher = new MutationObserver(() => {
      if (status.textContent.includes("1 / 50")) {
        watcher.disconnect();
        document.querySelector(".batchStop").click();
      }
    });
    watcher.observe(status, { childList: true });
  });
  await click("batchLookup");
  await dialog.getByText(labels.stopped[0], { exact: true }).waitFor();
  assert.ok(calls.length > 1 && calls.every((c) => /sample|test0/i.test(c)));
  assert.ok(await dialog.locator(".batchSave").isDisabled());
  assert.deepEqual(errors, []);
  console.log(
    "Batch mobile UI, offline PDF, CSV, consent, cancellation and persistence passed",
  );
} catch (e) {
  console.error(
    errors,
    calls,
    await dialog
      .first()
      .innerText({ timeout: 500 })
      .catch(() => "No dialog"),
  );
  throw e;
} finally {
  await browser.close();
}
