import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { featuredBooks } from "./featured-books.js";
import { libraryRIS } from "./library-records.js";
import { messages } from "./ui-locales/library.js";

const root = (process.env.APP_URL || "http://127.0.0.1:4190").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 375, height: 852 },
});
page.setDefaultTimeout(35000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (req) => {
  if (
    req.url().includes("import-test.invalid") ||
    req.postData()?.includes("PRIVATE-RIS")
  )
    errors.push("Unexpected remote access");
});
const d = page.locator("dialog.libDialog[open]");
const submit = d.locator('[type="submit"]');
const boxes = d.locator(".libChecks > label input");
const upload = (text) =>
  d.locator('[type="file"]').setInputFiles({
    name: "مراجعي.ris",
    mimeType: "application/x-research-info-systems",
    buffer: Buffer.from(text),
  });
const name = async (selector, value) => {
  await page.click(selector);
  await d.locator('[name="name"]').fill(value);
  await submit.click();
  await d.waitFor({ state: "hidden" });
};
const ris = process.env.RIS_SAMPLE
  ? await readFile(process.env.RIS_SAMPLE, "utf8")
  : libraryRIS(featuredBooks.filter((b) => [1068, 62042949].includes(b.id)));
const bad = "TY  - GEN\nTI  - Missing link\nER  -\n";
const article =
  "TY  - JOUR\nTI  - Research in archives\nAU  - Doe, Jane\nJO  - Archive studies\nPY  - 2009\nVL  - 11\nIS  - 2\nSP  - 34\nEP  - 58\nUR  - https://import-test.invalid/42\nN1  - PRIVATE-RIS\nER  -\n";
try {
  await page.goto(root + "/#library", { waitUntil: "domcontentloaded" });
  await name(".libCreate", "تاريخ الأدب");
  await name(".libAddFolder", "السيرة الذاتية");
  await page.click(".libImport");
  assert.ok(await submit.isDisabled());
  await upload("not RIS");
  await d.locator(".libError:not(:empty)").waitFor();
  await upload(ris + article + article + bad);
  await boxes.nth(2).waitFor();
  assert.match(await d.locator('[role="status"]').innerText(), /3.*1.*1/);
  assert.ok(await d.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  assert.equal(await page.locator(".libCard").count(), 0);
  await d.locator("legend input").uncheck();
  assert.ok(await submit.isDisabled());
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  if (process.env.RIS_SCREEN)
    await d.screenshot({ path: process.env.RIS_SCREEN });
  await submit.click();
  await page.locator(".libCard").nth(1).waitFor();
  assert.equal(await page.locator(".libCard").count(), 2);
  assert.ok((await page.locator(".libStatus").innerText()).includes("2"));
  assert.match(
    await page.locator(".libChoice[aria-pressed=true]").last().innerText(),
    /السيرة/,
  );
  await page.click(".libImport");
  await upload(ris);
  await d
    .locator('[role="status"]')
    .filter({ hasText: /0.*2.*0/ })
    .waitFor();
  assert.ok(await submit.isDisabled());
  await upload(article);
  await boxes.first().waitFor();
  await submit.click();
  await page.locator(".libCard").nth(2).waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".libCard").nth(2).waitFor();
  for (const [i, lang] of ["ar", "en", "fr", "es", "zh"].entries()) {
    await page.selectOption("#uiLanguage", lang);
    await page
      .locator(".libImport")
      .filter({ hasText: messages.importRIS[i] })
      .waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  }
  await page.selectOption("#uiLanguage", "ar");
  await page
    .locator(".libImport")
    .filter({ hasText: messages.importRIS[0] })
    .waitFor();
  await page.click(".citeAll");
  const cite = page.locator("dialog.citeDialog[open]");
  await cite.locator('[data-tab="bibliography"]').click();
  await cite.locator(".citeLine").nth(2).waitFor();
  assert.equal(await cite.locator(".citeLine").count(), 3);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    cite.locator(".citeJson").click(),
  ]);
  const exported = await readFile(await file.path(), "utf8");
  assert.doesNotMatch(exported, /PRIVATE-RIS/);
  const rows = JSON.parse(exported);
  assert.deepEqual(
    new Set(rows.map((row) => row.title)),
    new Set(["سرد الذات", "الأيام", "Research in archives"]),
  );
  assert.equal(
    rows.find((row) => row.type === "article-journal").page,
    "34–58",
  );
  assert.deepEqual(errors, []);
  console.log(
    "RIS preview, selective folder import, duplicate prevention, five locales, privacy, citations and CSL download passed.",
  );
} finally {
  await browser.close();
}
