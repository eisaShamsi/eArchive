import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { strFromU8, unzipSync } from "fflate";

const root = (process.env.APP_URL || "http://127.0.0.1:4592").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 840 },
  serviceWorkers: "block",
});
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
await page.route("**/*", (route) =>
  new URL(route.request().url()).origin === new URL(root).origin
    ? route.continue()
    : route.abort(),
);

const dialog = page.locator("dialog.citeDialog[open]");
const style = dialog.locator('select[name="style"]');
const lines = dialog.locator(".citeOutput p.citeLine");
const tab = (key) => dialog.locator('[data-tab="' + key + '"]').click();
const detail = page.locator("dialog[open]:has(.citeOne)");
const book = (id) => page.locator('.item[data-id="' + id + '"]').click();
const close = async (target) => {
  await page.keyboard.press("Escape");
  await target.waitFor({ state: "hidden" });
};
const noOverflow = async () => {
  assert.ok(
    await dialog.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return (
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        rect.left >= -1 &&
        rect.right <= innerWidth + 1 &&
        el.scrollWidth <= el.clientWidth + 1
      );
    }),
    "Mobile citation dialog must fit the viewport",
  );
};
const download = async (button) => {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    dialog.locator("button." + button).click(),
  ]);
  return readFile(await file.path());
};
const json = async () =>
  JSON.parse(strFromU8(await download("citeJson")).replace(/^\uFEFF/, ""));
const secret = "Private project note 9468";
async function saveToLibrary(tag, first = false) {
  await detail.locator(".librarySave").click();
  const save = page.locator("dialog.libDialog[open]");
  if (first) await save.locator('input[name="name"]').fill("الدراسات الأدبية");
  await save.locator('input[name="tags"]').fill(tag);
  await save.locator("textarea").fill(secret);
  await save.locator("button[type=submit]").click();
  await save.locator(".libSuccess").waitFor();
  await close(save);
  await detail.locator("#close").click();
  await detail.waitFor({ state: "hidden" });
}

try {
  await page.goto(root + "/");
  await book(62042949);
  await detail.locator(".citeOne").click();
  await lines.first().waitFor();
  assert.equal(await style.inputValue(), "apa");
  const choices = await style
    .locator("option")
    .evaluateAll((opts) => opts.map((o) => o.value));
  for (const key of ["apa", "mla", "chicago", "harvard", "ieee", "vancouver"])
    assert.ok(choices.includes(key), key);
  await tab("inline");
  await dialog.locator('input[name="locator"]').fill("95");
  await lines.filter({ hasText: /95/ }).first().waitFor();
  const inline = await lines.first().innerText();
  assert.match(inline, /حسين/);
  assert.match(inline, /2013/);
  assert.match(inline, /95/);
  await noOverflow();

  await tab("notes");
  await lines
    .filter({ hasText: /الأيام/ })
    .first()
    .waitFor();
  assert.match(await lines.first().innerText(), /95/);
  await noOverflow();
  await tab("bibliography");
  await lines.filter({ hasText: /2013/ }).first().waitFor();
  const reference = await lines.first().innerText();
  assert.match(reference, /الأيام/);
  assert.doesNotMatch(reference.replace(/https?:\/\/\S+/g, ""), /95/);
  await noOverflow();

  const items = await json();
  assert.ok(Array.isArray(items));
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "الأيام");
  assert.equal(items[0].author[0].family, "حسين");
  assert.equal(items[0].issued["date-parts"][0][0], 2013);
  assert.match(strFromU8(await download("citeText")), /الأيام/);
  const doc = unzipSync(await download("citeWord"));
  const body = strFromU8(doc["word/document.xml"]);
  const notes = strFromU8(doc["word/footnotes.xml"]);
  assert.match(body, /<w:footnoteReference w:id="1"/);
  assert.match(notes, /<w:footnote w:id="1"/);
  assert.match(notes, /<w:footnoteRef\/>/);
  assert.match(notes, /95/);
  assert.ok(!doc["customXml/item1.xml"]);
  await dialog.locator(".citeLinked").check();
  await noOverflow();
  const linked = unzipSync(await download("citeWord"));
  assert.match(strFromU8(linked["word/document.xml"]), /eArchive:1:inline-0/);
  assert.match(strFromU8(linked["customXml/item1.xml"]), /95/);
  await close(dialog);
  await saveToLibrary("education", true);

  await page.selectOption("#uiLanguage", "en");
  await book(97951825);
  await detail.locator(".citeOne").click();
  await lines.first().waitFor();
  for (const key of ["inline", "notes", "bibliography"]) {
    const label = await dialog.locator('[data-tab="' + key + '"]').innerText();
    assert.match(label, /[A-Za-z]/);
    assert.doesNotMatch(label, /\p{Script=Arabic}/u);
  }
  await tab("inline");
  await style.selectOption("ieee");
  await lines.filter({ hasText: /\[1\]/ }).first().waitFor();
  await noOverflow();
  await close(dialog);
  await saveToLibrary("novels");

  await page.click('nav a[href="#library"]');
  await page.locator("#library .libCard").nth(1).waitFor();
  await page.click("#library .citeAll");
  await tab("bibliography");
  await lines.nth(1).waitFor();
  assert.equal(await lines.count(), 2);
  const all = await json();
  assert.deepEqual(
    new Set(all.map((item) => item.title)),
    new Set(["الأيام", "أوقات عصيبة"]),
  );
  assert.ok(!JSON.stringify(all).includes(secret));
  assert.ok(!strFromU8(await download("citeText")).includes(secret));
  await close(dialog);

  await page.selectOption('.libFilters select[name="tags"]', "education");
  await page.locator("#library .libCard").nth(1).waitFor({ state: "hidden" });
  await page.click("#library .citeAll");
  await tab("bibliography");
  await lines
    .filter({ hasText: /الأيام/ })
    .first()
    .waitFor();
  assert.equal(await lines.count(), 1);
  assert.deepEqual(
    (await json()).map((item) => item.title),
    ["الأيام"],
  );
  assert.deepEqual(errors, []);
  console.log(
    "Citation UI passed for Arabic and English, mobile layout, pinpoints, Word notes, text, CSL JSON and filtered project exports.",
  );
} catch (error) {
  console.error(
    errors,
    await page.evaluate(() =>
      document.querySelector("dialog[open].citeDialog")?.innerText.slice(-500),
    ),
  );
  throw error;
} finally {
  await browser.close();
}
