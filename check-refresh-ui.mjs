import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { openPackage } from "./refresh-package.js";
import { refreshLabels } from "./ui-locales/refresh.js";
import { languages } from "./citation-sheet.js";

const root = (process.env.APP_URL || "http://127.0.0.1:4670").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 320, height: 790 },
});
page.setDefaultTimeout(90000);
await page.routeWebSocket(/.*/, () => {});
const errors = [],
  downloads = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("download", (d) => downloads.push(d.suggestedFilename()));
page.on("request", (r) => {
  if (
    r.method() !== "GET" ||
    (/^https?:/.test(r.url()) && !r.url().startsWith(root + "/"))
  )
    errors.push("Unexpected request " + r.url());
});
const article = (title, year, language = "en") =>
  [
    "TY  - JOUR",
    "TI  - " + title,
    "AU  - Smith, Jane",
    "PY  - " + year,
    "LA  - " + language,
    "DO  - 10.1234/" + "maritime".repeat(7),
    "N1  - Private note",
    "ER  -",
    "",
  ].join("\n");
const first = article("Ports and ships", 2020);
const corrected = article("Coastal archives", 2022);
const book =
  "TY  - BOOK\nTI  - سرد الذات\nAU  - القاسمي, سلطان بن محمد\nPY  - 2009\nSN  - 9789948168515\nER  -\n";
const load = async (ris) => {
  await page.setInputFiles("#file", {
    name: "project.ris",
    mimeType: "text/plain",
    buffer: Buffer.from(ris),
  });
  await page.locator("#refreshTools").waitFor();
  await page.locator("#open:enabled").waitFor();
  assert.equal(await page.inputValue("#manuscript"), "");
  assert(await page.isDisabled("#reviewDoc"));
  await cleared();
};
const cleared = async () => {
  assert.equal(await page.textContent("#reviewStatus"), "");
  assert.equal(await page.locator("#reviewList article").count(), 0);
  assert(await page.isHidden("#saveDoc"));
};
const upload = async (buffer) => {
  await page.setInputFiles("#manuscript", {
    name: "my-work.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer,
  });
  await cleared();
  assert(await page.isEnabled("#reviewDoc"));
};
const download = async (selector) => {
  const [d] = await Promise.all([
    page.waitForEvent("download"),
    page.click(selector),
  ]);
  assert.match(d.suggestedFilename(), /\.docx$/);
  return readFile(await d.path());
};
const review = async () => {
  await page.click("#reviewDoc");
  await page.locator("#reviewDoc:enabled").waitFor();
  return page.innerText("#reviewStatus");
};
const layout = async (lang) => {
  assert.equal(await page.getAttribute("html", "lang"), lang);
  assert.equal(
    await page.getAttribute("html", "dir"),
    lang === "ar" ? "rtl" : "ltr",
  );
  const width = await page.evaluate(async () => {
    await document.fonts.ready;
    return document.documentElement.scrollWidth;
  });
  assert(width <= 320, lang + " overflows a 320px screen: " + width);
};
const ar = (key) => refreshLabels[key][languages.indexOf("ar")];
try {
  await page.goto(root + "/word.html?lang=ar", {
    waitUntil: "domcontentloaded",
  });
  await page.locator("#refresh h2").waitFor();
  assert(await page.isHidden("#refreshTools"));
  await load(first + book);
  await page.click("#all");
  await page.click("details#linkedExport > summary");
  for (const lang of ["en", "fr", "es", "zh", "ar"]) {
    await page.selectOption("#language", lang);
    const buttons = await page
      .locator("[data-refresh]")
      .evaluateAll((nodes) =>
        nodes.map((n) => [n.dataset.refresh, n.textContent]),
      );
    for (const [id, label] of buttons) {
      assert.ok(label.trim());
      assert.equal(label, refreshLabels[id][languages.indexOf(lang)]);
    }
    await layout(lang);
  }
  await page.fill("#location", "٢٥");
  const linked = await download("#makeLinked");
  const original = await openPackage(new File([linked], "linked.docx"));
  assert.equal(original.manifest.style, "apa");
  assert.equal(original.manifest.marks[0].value, "٢٥");
  assert.equal(original.manifest.lang, "ar");
  assert.equal(original.manifest.keys.length, 2);

  // Source rows are now reversed and the article has updated metadata.
  await load(book + corrected);
  await upload(linked);
  assert((await review()).includes(ar("changes")));
  assert(await page.isVisible("#saveDoc"));
  await page.selectOption("#updateStyle", "ieee");
  await cleared();
  const status = await review();
  assert.match(status, /APA 7.*IEEE/);
  assert(status.includes(ar("changes")));
  const title = page
    .locator("#reviewList article")
    .filter({ hasText: ar("titleField") });
  assert.deepEqual(await title.locator("small").allTextContents(), [
    ar("before"),
    ar("after"),
  ]);
  assert.deepEqual(await title.locator("p").allTextContents(), [
    "Ports and ships",
    "Coastal archives",
  ]);
  await layout("ar");
  assert.equal(downloads.length, 1);
  const updated = await download("#saveDoc");
  assert(!linked.equals(updated));
  await page.locator("#saveDoc").waitFor({ state: "hidden" });
  const result = await openPackage(new File([updated], "updated.docx"));
  const fields = Object.fromEntries(
    result.fields.map(({ id, text }) => [id, text]),
  );
  assert.equal(result.manifest.style, "ieee");
  assert.equal(fields["title-0"], "Coastal archives");
  assert.equal(fields["title-1"], "سرد الذات");
  assert.match(fields["inline-0"], /\[1,.*٢٥/);
  assert.match(fields["note-0"], /2022.*٢٥/);
  assert.doesNotMatch(JSON.stringify(fields), /Private note|Ports and ships/);
  await page.selectOption("#updateStyle", "");
  await upload(updated);
  assert((await review()).includes(ar("unchanged")));
  assert(await page.isHidden("#saveDoc"));
  assert.equal(await page.locator("#reviewList article").count(), 0);

  // Starting a new source import discards even a valid, pending download.
  await upload(linked);
  assert((await review()).includes(ar("changes")));
  assert(await page.isVisible("#saveDoc"));
  for (const [ris, reason] of [
    [book, "missing"],
    [book + article("Ports and ships", 2020, "fr"), "conflict"],
  ]) {
    await load(ris);
    await upload(linked);
    assert((await review()).includes(ar("blocked")));
    const issues = await page.innerText("#reviewList");
    assert(issues.includes(ar(reason)) && issues.includes("Ports and ships"));
    assert(await page.isHidden("#saveDoc"));
    await layout("ar");
  }
  assert.equal(downloads.length, 2);
  assert.deepEqual(errors, []);
  console.log(
    "Word linked export, source and style changes, local preview, no-op refresh, blocked downloads and five mobile locales passed.",
  );
} catch (error) {
  console.error(
    errors,
    await page
      .locator("#exportStatus, #reviewStatus, #status")
      .allTextContents(),
  );
  throw error;
} finally {
  await browser.close();
}
