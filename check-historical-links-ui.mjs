import { chromium } from "playwright-core";
import { readFile, copyFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
const root = (process.env.APP_URL || "http://127.0.0.1:4432").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 850 },
    acceptDownloads: true,
  });
  page.setDefaultTimeout(65000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  // The same assertions should hold without live external catalogue responses.
  await page.route("**/*", (route) =>
    route
      .request()
      .url()
      .startsWith(root + "/")
      ? route.continue()
      : route.abort(),
  );
  const q = "ما العلاقة بين سلطان بن سالم ورأس الخيمة؟";
  await page.goto(root + "/research.html#q=" + encodeURIComponent(q), {
    waitUntil: "domcontentloaded",
  });
  const check = page.locator("#pilotCrossCheck");
  await check.locator("summary").first().click();
  const pair = check.locator(".ccRelations");
  const first = pair.locator(".ccFinding").first();
  await first.waitFor();
  assert.match(await first.innerText(), /1937/);
  assert.match(await first.innerText(), /1953/);
  assert.match(
    await first.locator("a").getAttribute("href"),
    /vdc_100023807432.0x00004e/,
  );
  assert.equal(await pair.locator(".ccContextYear").count(), 1);
  assert.match(await pair.locator("summary").innerText(), /31/);
  const more = pair.getByText("عرض مواضع إضافية", { exact: true });
  await more.click();
  assert.equal(await pair.locator(".ccFinding").count(), 15);
  await pair.locator("button").filter({ hasText: "عبارات مؤرّخة" }).click();
  assert.equal(await pair.locator(".ccFinding").count(), 1);
  const text = await first.locator("blockquote").innerText();
  assert.match(text, /Sultan bin Salim, Ruler of Ras al Khaimah, in 1937/);
  const exports = [];
  const save = async (loc, lang, title) => {
    const download = page.waitForEvent("download");
    await loc.locator(".evidenceActions button").last().click();
    const path = await (await download).path();
    const s = await readFile(path, "utf8");
    assert.ok(
      s.includes(title) && s.includes("1.20.0") && !s.includes("<script"),
    );
    assert.equal((s.match(/class="ccFinding"/g) || []).length, 31);
    assert.ok(s.includes(text));
    if (process.env.REPORT_DIR)
      await copyFile(
        path,
        join(process.env.REPORT_DIR, "historical-" + lang + ".html"),
      );
    exports.push(lang);
  };
  await save(check, "ar", "السياق التاريخي للعلاقة");
  for (const [code, label] of [
    ["fr", "Contexte historique de la relation"],
    ["es", "Contexto histórico de la relación"],
    ["zh", "关系的历史背景"],
    ["en", "Historical context of the relationship"],
  ]) {
    await page.selectOption("#uiLanguage", code);
    await pair.getByText(label, { exact: true }).waitFor();
    assert.equal(await first.locator("blockquote").innerText(), text);
    assert.doesNotMatch(await pair.locator(".ccOptions").innerText(), /[ء-ي]/);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      code,
    );
  }
  await page.fill(
    "#query",
    "What is the relationship between Sultan bin Salim and Ras al Khaimah?",
  );
  await page.click("#question button");
  await check.locator("summary").first().click();
  await pair.getByText("Sultan bin Salim", { exact: true }).first().waitFor();
  await first.waitFor();
  assert.equal(await first.locator("blockquote").innerText(), text);
  await save(check, "en", "Historical context of the relationship");
  await check.locator("input").fill("Ras al Khaimah");
  await check.locator("input").press("Enter");
  await pair.waitFor({ state: "detached" });
  await page.selectOption("#uiLanguage", "ar");
  await page.goto(
    root +
      "/search.html?check=1&q=" +
      encodeURIComponent("متى زار الملك فيصل دبي؟"),
    { waitUntil: "domcontentloaded" },
  );
  const general = page.locator("#resultCrossCheck .ccRelations");
  await general.getByText("عنوان في الفهرس", { exact: true }).first().waitFor();
  const card = general
    .locator(".ccFinding")
    .filter({
      hasText: /Visit by King Faisal to Dubai|زيارة الملك فيصل إلى دبي/,
    })
    .first();
  assert.match(await card.innerText(), /1966/);
  assert.equal(await card.locator(".ccContextYear").count(), 0);
  assert.ok(
    await general.locator("button").filter({ hasText: "زيارة" }).count(),
  );
  await general.locator("button").filter({ hasText: "عبارات مؤرّخة" }).click();
  await general.getByText("لا توجد شواهد ضمن هذا العرض.").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Historical comparison, page links, five interfaces, mobile, exports and catalogue-only dates passed",
    exports,
  );
} finally {
  await browser.close();
}
