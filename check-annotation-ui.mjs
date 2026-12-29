import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { labels } from "./ui-locales/annotations.js";

for (const translations of Object.values(labels))
  assert(translations.length === 5 && translations.every((t) => t.trim()));
// Exercise the module with a test persistence callback. Use the Vite dev
// server so the real PDF.js worker, assets and application CSS are loaded.
const root = (process.env.APP_URL || "http://127.0.0.1:4660").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const context = await browser.newContext({
  serviceWorkers: "block",
  viewport: { width: 1360, height: 930 },
  permissions: ["clipboard-read", "clipboard-write"],
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(60000);
const d = page.locator(".annReader[open]");
const q = (s) => d.locator(".ann" + s);
const click = (s) => q(s).click();
const ready = () => d.locator(".pdfPaper").waitFor();
const snap = async (suffix) => {
  if (process.env.ANN_SCREEN)
    await d.screenshot({
      path: process.env.ANN_SCREEN + "-" + suffix + ".png",
    });
};
const open = async (language = 0) => {
  await page.evaluate((lang) => window.launchReader(lang), language);
  await ready();
};
const close = async () => {
  await click("Close");
  await d.waitFor({ state: "hidden" });
};
const select = async () => {
  await q("Viewport").focus();
  await page.keyboard.press("Control+a");
  await click("Highlight");
  await q("Comment").waitFor();
};
const noOverflow = async () =>
  assert.ok(await d.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
try {
  await page.setContent(
    '<meta charset=utf-8><style>@page{size:440px 600px;margin:26px}body{font:20px DejaVu Sans}div{break-after:page}</style><div>Research in the archives</div><div dir=rtl>تاريخ المدن العربية</div><section style="height:20px;background:red"></section>',
  );
  const sample = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
  });
  // Ignore Vite hot reloads during the cross-language reopen checks.
  await page.routeWebSocket(/^wss?:/, () => {});
  await page.route(/^https?:/, (r) =>
    new URL(r.request().url()).origin === new URL(root).origin &&
    r.request().method() === "GET"
      ? r.continue()
      : r.abort(),
  );
  await page.goto(root + "/#library", { waitUntil: "domcontentloaded" });
  await page.evaluate(async (encoded) => {
    const { openAnnotations } = await import("/annotation-reader.js");
    const file = new Blob(
      [Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))],
      { type: "application/pdf" },
    );
    window.notes = [];
    window.launchReader = (language) => {
      openAnnotations({
        file,
        language,
        record: {
          title: "تاريخ الأرشيف",
          url: "https://example.org/book",
          format: "book",
        },
        annotations: structuredClone(window.notes),
        save: async (rows) => {
          if (window.conflict) throw Error("conflict");
          window.notes = structuredClone(rows);
        },
      });
    };
  }, sample.toString("base64"));
  await open();
  assert.equal(await d.getAttribute("dir"), "rtl");
  assert.ok(await q("Highlight").isDisabled());
  await d
    .locator(".pdfText span")
    .first()
    .evaluate((span) => {
      const text = span.firstChild;
      window.getSelection().setBaseAndExtent(text, 0, text, 8);
    });
  await click("Highlight");
  assert.equal(await q("Quote").innerText(), "Research");
  await click("Cancel");
  assert.equal(await q("Mark").count(), 0);
  await select();
  assert.equal(await q("Quote").innerText(), "Research in the archives");
  await q("Swatch[data-color=blue]").click();
  await q("Comment").fill("مصدر للمقارنة");
  await click("Save");
  await q("Card").waitFor();
  await q("Mark[data-color=blue]").first().waitFor();
  await click("Copy");
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    "Research in the archives",
  );
  const width = async () =>
    q("Mark")
      .first()
      .evaluate((el) => el.getBoundingClientRect().width);
  const before = await width();
  await click("Plus");
  assert.ok((await width()) > before * 1.2);
  await click("Next");
  await ready();
  await select();
  assert.equal(await q("Quote").innerText(), "تاريخ المدن العربية");
  await q("Comment").fill("تعليق أول");
  await page.evaluate(() => (window.conflict = true));
  await click("Save");
  await q("Status").filter({ hasText: labels.saveError[0] }).waitFor();
  assert.equal(await q("Comment").inputValue(), "تعليق أول");
  assert.equal(await page.evaluate(() => window.notes.length), 1);
  await page.evaluate(() => (window.conflict = false));
  await click("Save");
  await q("Card").nth(1).waitFor();
  await snap("desktop");
  await click("Next");
  await q("Status").filter({ hasText: labels.noText[0] }).waitFor();
  assert.equal(await q("Mark").count(), 0);
  await close();
  await page.setViewportSize({ width: 375, height: 830 });
  await open(1);
  assert.equal(await q("Card").count(), 2);
  assert.equal(await d.getAttribute("dir"), "ltr");
  await q("Mark[data-color=blue]").first().waitFor();
  await q("Jump").last().click();
  await ready();
  assert.equal(await q("Page").inputValue(), "2");
  await noOverflow();
  await snap("mobile");
  await q("Edit").last().click();
  assert.equal(await q("Comment").inputValue(), "تعليق أول");
  await q("Comment").fill("Revised");
  await q("Swatch[data-color=green]").click();
  await click("Save");
  await q("Memo").filter({ hasText: "Revised" }).waitFor();
  await q("Mark[data-color=green]").first().waitFor();
  page.once("dialog", (prompt) => prompt.accept());
  await q("Delete").last().click();
  await q("Card").nth(1).waitFor({ state: "detached" });
  assert.equal(await q("Mark").count(), 0);
  await close();
  assert.equal(await page.evaluate(() => window.notes.length), 1);
  await page.setViewportSize({ width: 320, height: 700 });
  for (const language of [0, 1, 2, 3, 4]) {
    await open(language);
    await noOverflow();
    assert.ok(
      await q("Highlight").evaluate((el) => el.clientWidth >= el.scrollWidth),
    );
    await close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "PDF annotations passed RTL and English selections, zoom, linked pages, edit, copy, delete, persistence callback, storage conflict and mobile layout.",
  );
} catch (err) {
  console.error(errors, await d.allInnerTexts());
  throw err;
} finally {
  await browser.close();
}
