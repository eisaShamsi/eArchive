import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { labels } from "./ui-locales/import.js";

const root = (process.env.APP_URL || "http://127.0.0.1:4650").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
});
page.setDefaultTimeout(35000);
const dialog = page.locator("dialog.libDialog[open]");
const field = (key) => dialog.locator('[name="' + key + '"]');
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const upload = async (buffer) =>
  dialog.locator("input[type=file]").setInputFiles({
    name: "PRIVATE-FILENAME.pdf",
    mimeType: "application/pdf",
    buffer,
  });
const save = async () => {
  await dialog.locator(".refSave").click();
  await dialog.waitFor({ state: "hidden" });
};
try {
  await page.setContent(
    '<meta charset="utf-8"><style>body{font:20px DejaVu Sans}</style><div dir="rtl"><p>تاريخ المدن العربية</p><p>تأليف عيسى الشامسي</p><p>سنة النشر ٢٠٠٣</p><p>الناشر دار الكتب</p></div><p>DOI: 10.1234/Example</p><p>PMID: 31452104</p><div dir="rtl" style="break-before:page">المراجع</div><p>ISBN 9789948168515</p><p>PRIVATE-BODY</p>',
  );
  const pdf = await page.pdf();
  await page.setContent("<html><body></body></html>");
  const blank = await page.pdf();
  // A cited ISBN already in the local catalogue needs no network provider.
  // Abort unrelated price feeds fetched by the home page on every reload.
  const feeds = new Set([
    "https://raw.githubusercontent.com/eisaShamsi/eArchive/prices/prices.json",
    "https://raw.githubusercontent.com/eisaShamsi/eArchive/prices/used.json",
    "https://api.frankfurter.dev/v2/rates?base=AED",
  ]);
  await page.context().route(/^https?:/, (route) => {
    const req = route.request();
    if (req.method() === "GET" && feeds.has(req.url())) return route.abort();
    if (
      new URL(req.url()).origin !== new URL(root).origin ||
      req.method() !== "GET" ||
      /private-|10\.1234/i.test(req.url())
    ) {
      errors.push("Unexpected outbound request on PDF import");
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(root + "/#library", { waitUntil: "domcontentloaded" });
  await page.click(".libCreate");
  await field("name").fill("مشروع الوثائق");
  await dialog.locator("button[type=submit]").click();
  await page.click(".libPdf");
  await upload(Buffer.from("Not a PDF"));
  await dialog.locator(".libError:not(:empty)").waitFor();
  assert.equal(await dialog.locator(".refReview").count(), 0);
  await upload(blank);
  await dialog
    .locator(".refOrigin .libHint")
    .filter({ hasText: labels.noText[0] })
    .waitFor();
  assert.equal(await field("title").inputValue(), "");
  assert.equal(
    await field("title").evaluate((el) => el.validity.valueMissing),
    true,
  );
  await upload(pdf);
  await dialog.locator(".refCited").waitFor();
  assert.equal(await field("title").inputValue(), "تاريخ المدن العربية");
  assert.equal(await field("author").inputValue(), "عيسى الشامسي");
  assert.equal(await field("publisher").inputValue(), "دار الكتب");
  assert.equal(await field("year").inputValue(), "2003");
  assert.match(await field("fileIds").innerText(), /10\.1234\/example/);
  assert.doesNotMatch(await field("fileIds").innerText(), /9789948168515/);
  assert.ok(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  assert.equal(await page.locator(".libCard").count(), 0);
  // Save the corrected, local record without an identifier, then re-import
  // the same bytes to ensure the local file key catches the duplicate.
  assert.equal(await field("fileIds").inputValue(), "");
  assert.equal(
    await dialog.locator(".refExtra .lookup").first().isDisabled(),
    true,
  );
  await field("fileIds").selectOption("0");
  assert.equal(await field("format").inputValue(), "research");
  await field("fileIds").selectOption("");
  const corrected = "تاريخ المدن العربية في الخليج";
  await field("title").fill(corrected);
  await save();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".libCard h4").filter({ hasText: corrected }).waitFor();
  await page.click(".libPdf");
  await upload(pdf);
  await dialog.locator(".refReview button.refSave:disabled").waitFor();
  await field("title").fill("Local draft");
  await dialog.locator(".refCited summary").click();
  assert.match(
    await dialog.locator(".refCited option").innerText(),
    /9789948168515.*2$/,
  );
  await dialog.locator(".refCited .lookup").click();
  await dialog
    .locator(".refIds")
    .filter({ hasText: "9789948168515" })
    .waitFor();
  assert.equal(await field("title").inputValue(), "سرد الذات");
  await dialog.locator(".refOrigin button").click();
  assert.equal(await field("title").inputValue(), "Local draft");
  await dialog.locator(".refCited .lookup").click();
  await dialog
    .locator(".refIds")
    .filter({ hasText: "9789948168515" })
    .waitFor();
  await save();
  assert.equal(await page.locator(".libCard").count(), 2);
  await page.click(".citeAll");
  const cite = page.locator(".citeDialog[open]");
  await cite.locator('[data-tab="bibliography"]').click();
  await cite.locator(".citeLine").nth(1).waitFor();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    cite.locator(".citeJson").click(),
  ]);
  const data = await readFile(await download.path(), "utf8");
  assert.doesNotMatch(data, /PRIVATE-|fileKey|10\.1234\/example/i);
  assert.deepEqual(
    new Set(JSON.parse(data).map((row) => row.title)),
    new Set([corrected, "سرد الذات"]),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PDF UI passed Arabic reading, review, independent cited ISBN lookup, duplicate prevention, privacy and bibliography export.",
  );
} finally {
  await browser.close();
}
