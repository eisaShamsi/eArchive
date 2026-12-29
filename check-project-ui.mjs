import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
const root = (process.env.APP_URL || "http://127.0.0.1:4660").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 1280, height: 980 },
});
p.setDefaultTimeout(60000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const d = p.locator("dialog.libDialog[open]");
const reader = p.locator(".annReader[open]");
const file = (el, buffer, name = "local.pdf") =>
  el.setInputFiles({ name, buffer, mimeType: "application/pdf" });
const close = async () => {
  await p.keyboard.press("Escape");
  await d.waitFor({ state: "hidden" });
};
const download = async (sel) => {
  const [out] = await Promise.all([p.waitForEvent("download"), p.click(sel)]);
  return readFile(await out.path());
};
const cards = p.locator(".libCard");
const blobs = () =>
  p.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("eArchive-research-library");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const keys = await new Promise((res, rej) => {
      const r = db.transaction("library").objectStore("library").getAllKeys();
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    db.close();
    return keys.filter((k) => k.startsWith("pdf:")).length;
  });
try {
  await p.setContent(
    "<meta charset=utf-8><title>Research notes</title><p>Coastal archives</p><p>By Research Group</p><p>Year: 2026</p>",
  );
  const pdf = await p.pdf();
  await p.route(/^https?:/, (r) => {
    if (r.request().method() !== "GET")
      errors.push("Unexpected outbound request");
    return new URL(r.request().url()).origin === new URL(root).origin
      ? r.continue()
      : r.abort();
  });
  await p.goto(root + "/#library", { waitUntil: "domcontentloaded" });
  await p.click(".libCreate");
  await d.locator("[name=name]").fill("مراجعي");
  await d.locator("[type=submit]").click();
  await p.click(".libPdf");
  await file(d.locator("input[type=file]"), pdf);
  await d.locator(".refKeep").waitFor();
  assert.ok(!(await d.locator(".refKeep").isChecked()));
  await d.locator(".refKeep").check();
  await d.locator("[name=title]").fill("Coastal archives");
  await d.locator("[name=author]").fill("Research Group");
  await d.locator("[name=year]").fill("2026");
  await d.locator("[name=format]").selectOption("book");
  await d.locator(".refSave").click();
  await cards.first().waitFor();
  assert.equal(await blobs(), 1);
  await p.click(".libAttachments");
  assert.ok(pdf.equals(await download(".attDownload")));
  await d.locator(".attOpen").click();
  await reader.locator(".pdfPaper").waitFor();
  await reader.locator(".annViewport").focus();
  await p.keyboard.press("Control+a");
  await reader.locator(".annHighlight").click();
  await reader.locator(".annComment").fill("تعليق خاص بالمخطوطات");
  await reader.locator(".annSave").click();
  await reader.locator(".annMark").first().waitFor();
  await reader.locator(".annEdit").click();
  await reader.locator(".annComment").fill("تعليق موثق");
  await reader.locator(".annSave").click();
  await reader.locator(".annMemo").filter({ hasText: "تعليق موثق" }).waitFor();
  await reader.locator(".annClose").click();
  await close();
  await p.reload({ waitUntil: "domcontentloaded" });
  const search = p.locator(".libFilters [name=search]");
  await search.fill("موثق");
  await cards.first().waitFor();
  await search.fill("");
  await p.click(".libImport");
  const ris =
    "TY  - BOOK\nTI  - Coastal archives\nAU  - Research Group\nPY  - 2026\nPB  - Example Press\nUR  - https://example.org/w\nER  -\n";
  await d
    .locator("input[type=file]")
    .setInputFiles({
      name: "records.ris",
      mimeType: "application/x-research-info-systems",
      buffer: Buffer.from(ris),
    });
  await d.locator(".libChecks > label").first().waitFor();
  await d.locator("button[type=submit]").click();
  await cards.nth(1).waitFor();
  await cards.first().locator(".libAttachments").click();
  await file(d.locator("input[type=file]"), pdf);
  await d.locator(".attAdd").click();
  await d.locator(".attOpen").waitFor();
  await close();
  assert.equal(await blobs(), 1);
  await p.click(".libDuplicates");
  await d.locator(".mergePreview").waitFor();
  assert.ok(await d.locator(".mergeSubmit").isDisabled());
  await d.locator(".mergeOption").nth(1).click();
  await d.locator(".mergeCheck").check();
  await d.locator(".mergeSubmit").click();
  await d.waitFor({ state: "hidden" });
  assert.equal(await cards.count(), 1);
  assert.match(await cards.innerText(), /Example Press/);
  const backup = await download(".libBackup");
  assert.match(backup.toString(), /تعليق موثق/);
  assert.doesNotMatch(backup.toString(), /%PDF-|data:application/);
  assert.doesNotMatch(
    (await download(".libExport")).toString(),
    /تعليق موثق|local\.pdf/,
  );
  await p.click(".libRestore");
  await d
    .locator("input[type=file]")
    .setInputFiles({
      name: "copy.json",
      mimeType: "application/json",
      buffer: backup,
    });
  await d.locator("button[type=submit]").click();
  await d.waitFor({ state: "hidden" });
  await p.setViewportSize({ width: 375, height: 820 });
  await p.click(".libAttachments");
  await d.locator(".attItem").waitFor();
  assert.equal(await d.locator(".attOpen").count(), 0);
  assert.ok(await d.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await file(d.locator(".attFile"), pdf);
  await d.locator(".attAdd").click();
  await d.locator(".attOpen").click();
  await reader.locator(".annMark").first().waitFor();
  assert.equal(await reader.locator(".annMemo").innerText(), "تعليق موثق");
  await reader.locator(".annClose").click();
  await d.locator(".attRemove").click();
  await d.locator(".attConfirmDelete").click();
  await d.locator(".attItem").waitFor({ state: "hidden" });
  await close();
  assert.equal(await blobs(), 1);
  await p.locator(".libTitleBar .libDelete").first().click();
  await d.locator("button[type=submit]").click();
  await d.waitFor({ state: "hidden" });
  await p.locator(".libCard .libDelete").first().click();
  await d.locator("button[type=submit]").click();
  await d.waitFor({ state: "hidden" });
  assert.equal(await blobs(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Local PDFs, annotations, attachment sharing, search, duplicate review, restore, export privacy and final deletion passed.",
  );
} finally {
  await browser.close();
}
