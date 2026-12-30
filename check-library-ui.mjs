import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { messages } from "./ui-locales/library.js";
const root = (process.env.APP_URL || "http://127.0.0.1:4190").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 1360, height: 960 },
});
p.setDefaultTimeout(45000);
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e.message);
});
await p.route(/^https:/, (r) => r.abort());
const d = p.locator("dialog.libDialog[open]");
const submit = async () => d.locator("[type=submit]").click();
const close = async () => {
  await p.keyboard.press("Escape");
  await d.waitFor({ state: "hidden" });
};
const cards = p.locator("#library .libCard");
const ensureCount = async (count) => {
  await p.waitForFunction(
    (n) => document.querySelectorAll("#library .libCard").length === n,
    count,
  );
};
const noOverflow = async () =>
  assert.ok(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    "horizontal overflow",
  );
const download = async (sel) => {
  const [file] = await Promise.all([p.waitForEvent("download"), p.click(sel)]);
  return readFile(await file.path(), "utf8");
};
const screen = async (suffix) => {
  if (process.env.LIB_SCREEN) {
    await p.evaluate(() => document.fonts.ready);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: process.env.LIB_SCREEN + suffix + ".png" });
  }
};
const fill = async (tags, note, priority) => {
  await d.locator("input[name=tags]").fill(tags);
  await d.locator("textarea").fill(note);
  await d.locator("select[name=priority]").selectOption(priority);
  await submit();
};
const folder = async (name) => {
  await p.click(".libAddFolder");
  await d.locator("[name=name]").fill(name);
  await submit();
  await d.waitFor({ state: "hidden" });
};
const fromBookmarks = async (title, tags, note) => {
  await p.click(".libBookmarks");
  const sel = d.locator("select");
  await sel.selectOption({
    index: (await sel.locator("option").allTextContents()).findIndex((s) =>
      s.includes(title),
    ),
  });
  await d.locator(".libPrimary").click();
  await fill(tags, note, "normal");
  await d.locator(".libSuccess").waitFor();
  await close();
};
const choose = async (text) =>
  p.locator(".libChoice").filter({ hasText: text }).first().click();
try {
  await p.goto(root + "/");
  await p.waitForSelector("#uaeTitles");
  for (const id of [1068, 42719069])
    await p.click('.item[data-id="' + id + '"] + .save');
  const before = await p.evaluate(() => localStorage.saved);
  await p.click('.item[data-id="62042949"]');
  await p.click("dialog .librarySave");
  const title = "السيرة الذاتية في الأدب العالمي";
  await d.locator("[name=name]").fill(title);
  const note = "أقارن وصف التعليم في الكُتّاب بتجربة الدراسة في الأزهر.";
  await fill("التعليم، مصر، التعليم", note, "high");
  await d.locator(".libSuccess").waitFor();
  await d.locator(".libPrimary").click();
  await ensureCount(1);
  assert.equal(await cards.locator(".libNote").innerText(), note);
  assert.equal(await cards.locator(".libChip").count(), 2);
  await folder("مذكرات عربية");
  await folder("مصر");
  assert.equal(await cards.count(), 0);
  await choose("كل المراجع");
  await p.click(".libEdit");
  assert.equal(await d.locator("textarea").inputValue(), note);
  await d.locator("input[type=checkbox]").last().check();
  await submit();
  await d.waitFor({ state: "hidden" });
  await choose(/^مذكرات عربية$/);
  await ensureCount(1);
  await fromBookmarks(
    "سرد الذات",
    "الشارقة، التعليم",
    "أراجع محطات الدراسة في الشارقة والقاهرة.",
  );
  await choose("كل المراجع");
  await folder("مذكرات مترجمة");
  await fromBookmarks(
    "اعترافات تولستوي",
    "روسيا، الفلسفة",
    "أتتبع أثر التحولات الفكرية في كتابة السيرة.",
  );
  await choose("كل المراجع");
  await p.selectOption(".libFilters [name=sort]", "priority");
  await ensureCount(3);
  await noOverflow();
  await screen("-ar");
  assert.equal(await cards.first().locator("h4").innerText(), "الأيام");
  await p.click(".libMeta button.libLink");
  await p.click("dialog .librarySave");
  assert.equal(await d.locator("textarea").inputValue(), note);
  await submit();
  await d.locator(".libSuccess").waitFor();
  await close();
  await p.keyboard.press("Escape");
  await p.reload();
  await ensureCount(3);
  await p.fill(".libFilters input", "الكتاب الازهر");
  await ensureCount(1);
  const ris = await download(".libExport");
  assert.ok(
    ris.includes("الأيام") && !ris.includes(note) && !ris.includes("سرد الذات"),
  );
  await p.fill(".libFilters input", "");
  await p.selectOption(".libFilters [name=tags]", "التعليم");
  await ensureCount(2);
  const backup = await download(".libBackup"),
    data = JSON.parse(backup);
  assert.equal(data.projects[0].items.length, 3);
  assert.equal(data.projects[0].folders.length, 3);
  assert.equal(data.projects[0].items[0].note, note);
  await p.selectOption(".libFilters [name=tags]", "");
  await p.setViewportSize({ width: 375, height: 850 });
  await screen("-mobile");
  for (const [idx, lang] of ["ar", "en", "fr", "es", "zh"].entries()) {
    await p.selectOption(".uiLocale select", lang);
    await p.waitForFunction(
      (title) => document.querySelector("#library h1").textContent === title,
      messages.title[idx],
    );
    await noOverflow();
    assert.equal(
      await p.locator('nav [href="#library"]').innerText(),
      messages.title[idx],
    );
    assert.equal(await cards.last().locator("h4").innerText(), "الأيام");
    const preview = cards.last().locator(".resultSummary");
    assert.ok(await preview.isVisible());
    assert.equal(await preview.getAttribute("lang"), lang);
    assert.ok(!(await preview.innerText()).includes(note));
    await cards
      .last()
      .getByText(messages.abstract[idx], { exact: true })
      .click();
    assert.equal(
      await cards.last().locator(".libAbstract .summaryText").textContent(),
      data.projects[0].items[0].record.brief[idx],
    );
    assert.ok(await preview.isHidden());
    await cards.last().locator(".libEdit").click();
    await noOverflow();
    await close();
  }
  await p.selectOption(".uiLocale select", "ar");
  await p.click(".libRestore");
  const upload = async (text) =>
    d.locator("input[type=file]").setInputFiles({
      name: "library.json",
      mimeType: "application/json",
      buffer: Buffer.from(text),
    });
  await upload('{"version":2}');
  await submit();
  await d.locator(".libError:not(:empty)").waitFor();
  await upload(backup);
  await submit();
  await d.waitFor({ state: "hidden" });
  assert.equal(await p.locator(".libChoice").count(), 7);
  await choose(/^مذكرات عربية$/);
  await p.click(".libTitleBar:has(h3) .libDelete");
  await submit();
  await d.waitFor({ state: "hidden" });
  await ensureCount(3);
  await p.click(".libProject .libDelete");
  await submit();
  await d.waitFor({ state: "hidden" });
  assert.equal(await p.locator(".libChoice").count(), 6);
  await cards.first().locator(".libDelete").click();
  await submit();
  await d.waitFor({ state: "hidden" });
  await ensureCount(2);
  assert.equal(await p.evaluate(() => localStorage.saved), before);
  assert.deepEqual(errors, []);
  console.log(
    "Library UI: nested folders, bookmarks, metadata, persisted edits, RIS, restore, five locales and mobile passed",
  );
} catch (e) {
  console.error(
    await p.evaluate(() => [
      location.href,
      document.querySelector(".libDialog[open]")?.innerText.slice(-300),
      document.querySelector("#library")?.innerText.slice(0, 450),
    ]),
  );
  throw e;
} finally {
  await browser.close();
}
