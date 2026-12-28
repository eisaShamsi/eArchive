import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const root = (process.env.APP_URL || "http://127.0.0.1:4432").replace(
  /\/$/,
  "",
);
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({
    viewport: { width: 1240, height: 880 },
    serviceWorkers: "block",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(60000);
  // Exercise only the shipped catalogue. Live provider results change daily.
  await p.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(root + "/")
      ? r.continue()
      : r.abort(),
  );
  await p.goto(root + "/search.html?q=" + encodeURIComponent("مشجرة القواسم"), {
    waitUntil: "domcontentloaded",
  });
  const cc = p.locator("#resultCrossCheck");
  await cc.locator("summary").first().click();
  await cc.getByText("مصدران", { exact: true }).waitFor();
  assert.equal(await p.inputValue("#scope"), "genealogy");
  assert.equal(await p.inputValue("#familyType"), "chart");
  const scores = cc.locator(".ccScores");
  await scores.getByText("بانتظار شاهد مؤيد").waitFor();
  await cc.getByText("وسّع المقارنة إلى فهرس الصفحات").click();
  await cc.getByText("إزالة نتائج التوسيع").waitFor();
  await cc.locator(".ccOrigin").first().waitFor();
  // The extra spellings retrieve page mentions, without asserting lineage.
  assert.match(await cc.locator(".ccAliases").textContent(), /Qawasim/);
  assert.equal(await cc.locator(".ccLinked").count(), 0);
  assert.equal(await cc.locator(".evidenceCards section").count(), 6);
  const more = cc.getByText("إظهار مراجع إضافية", { exact: true });
  while (await more.count()) await more.click();
  assert.equal(await cc.locator(".evidenceCards section").count(), 16);
  assert.equal(await cc.locator(".ccOrigin").count(), 13);
  assert.match(
    await cc.locator(".evidenceCards").innerText(),
    /FO 371\/114648/,
  );
  assert.equal(await scores.locator("bdi").first().textContent(), "3 / 5");
  assert.match(
    await cc.locator(".ccAnalysis").textContent(),
    /IOR\/L\/PS\/20\/C91\/3/,
  );
  await cc.getByText("المقتطفات فقط", { exact: true }).click();
  await cc.getByText("لا توجد شواهد ضمن هذا العرض.").waitFor();
  const download = p.waitForEvent("download");
  await cc.getByText("تنزيل تقرير المقارنة").click();
  const report = await readFile(await (await download).path(), "utf8");
  assert.ok(report.includes("العبارة المقارَنة") && !report.includes("<script"));
  assert.equal((report.match(/<section>/g) || []).length, 16);
  assert.ok(report.includes("Qawasim") && report.includes("FO 371/114648"));
  assert.ok(report.includes("بانتظار شاهد مؤيد") && report.includes("agda.ae"));
  await cc.getByText("كل الشواهد", { exact: true }).click();
  await cc.getByText("إزالة نتائج التوسيع").click();
  await cc.getByText("مصدران", { exact: true }).waitFor();
  await cc.locator("select").nth(0).selectOption("supports");
  await scores.getByText("1 / 5").waitFor();
  await cc.locator("select").nth(1).selectOption("disputes");
  await cc.getByText("توجد شواهد متعارضة", { exact: true }).waitFor();
  assert.equal(await scores.locator("bdi").count(), 0);
  const conflict = p.waitForEvent("download");
  await cc.getByText("تنزيل تقرير المقارنة").click();
  assert.match(
    await readFile(await (await conflict).path(), "utf8"),
    /توجد شواهد متعارضة/,
  );
  await cc.locator("input").fill("الشارقة");
  await cc.locator("input").press("Enter");
  await cc.getByText("مصدر واحد", { exact: true }).waitFor();
  assert.equal(await cc.locator("select").first().inputValue(), "");
  await p.setViewportSize({ width: 390, height: 845 });
  await p.selectOption("#uiLanguage", "en");
  await cc.getByText("Cross-check", { exact: true }).waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  for (const code of ["en", "fr", "es", "zh"]) {
    await p.selectOption("#uiLanguage", code);
    await p.waitForFunction(
      (l) => document.documentElement.lang.split("-")[0] === l,
      code,
    );
    assert.doesNotMatch(await scores.innerText(), /[ء-ي]/);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  }
  await p.selectOption("#uiLanguage", "ar");
  await p.fill("#familyPlace", "الشارقة");
  await p.click("#searchForm button");
  await p.locator('#grid a.recordLink[href*="qdl.qa"]').first().waitFor();
  assert.equal(
    await p.locator('#grid a.recordLink[href*="archive.org"]').count(),
    0,
  );
  // No active query is required when comparing a saved collection.
  await p.locator("#grid .save").first().click();
  await p.click("#saved");
  await cc.locator("summary").first().click();
  await cc
    .getByText("أدخل اسمًا أو عبارة لفحص ما ورد في المواد المعروضة.")
    .waitFor();
  await cc.locator("input").fill("القواسم | Qawasim");
  await cc.locator("input").press("Enter");
  await cc.locator(".ccAliases summary").click();
  assert.equal(await cc.locator(".ccLinked").count(), 2);
  await cc.locator(".ccProvenance").waitFor();
  assert.ok((await cc.locator("select").count()) > 0);
  await p.goto(root + "/research.html", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#uiLanguage");
  await p.fill("#query", "خور المدفق");
  await p.click("#question button");
  const pilot = p.locator("#pilotCrossCheck");
  await pilot.locator("summary").first().click();
  await pilot.locator(".evidenceCards a").first().waitFor();
  assert.ok((await pilot.locator("select").count()) > 0);
  const panel = pilot.locator(".ccAnalysis");
  await panel.locator("summary").first().click();
  const distance = panel.locator(".ccFold").first();
  await distance.locator("summary").click();
  assert.equal(await distance.locator(".ccFinding").count(), 4);
  assert.equal(await panel.locator(".ccFinding").count(), 6);
  assert.equal(await panel.locator(".ccTimeline li").count(), 8);
  assert.match(await distance.innerText(), /بعد تجميع المراجع المترابطة\s*1/);
  assert.equal(
    await distance.locator('.ccFinding a[href*="page=369"]').count(),
    1,
  );
  assert.equal(await panel.locator(".ccPassage blockquote").count(), 8);
  assert.ok(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  assert.equal(await panel.locator(".ccConnections li").count(), 5);
  const firstLink = await panel
    .locator(".ccTimeline a")
    .first()
    .getAttribute("href");
  await pilot.getByText("الأقدم أولًا", { exact: true }).click();
  assert.equal(
    await pilot
      .locator(".evidenceCards section a")
      .first()
      .getAttribute("href"),
    firstLink,
  );
  const getReport = p.waitForEvent("download");
  await pilot.getByText("تنزيل تقرير المقارنة").click();
  const html = await readFile(await (await getReport).path(), "utf8");
  assert.match(html, /تسلسل المراجع زمنيًا/);
  assert.match(html, /فحص استقلال المصادر/);
  assert.match(html, /تسميات مرتبطة بمعرّف أو مرجع موثّق/);
  assert.equal((html.match(/class="ccFinding"/g) || []).length, 6);
  assert.match(html, /page=369/);
  await p.selectOption("#uiLanguage", "en");
  await panel
    .getByText("Compare accounts and source origins", { exact: true })
    .waitFor();
  await pilot.getByText("Oldest first", { exact: true }).waitFor();
  assert.doesNotMatch(await panel.textContent(), /[ء-ي]/);
  await p.selectOption("#uiLanguage", "ar");
  await p.fill("#query", "آل بوشامس");
  await p.click("#question button");
  await pilot.getByText("التحقّق المتقاطع", { exact: true }).waitFor();
  if (
    !(await pilot
      .locator("details")
      .first()
      .evaluate((el) => el.open))
  )
    await pilot.locator("summary").first().click();
  const branches = pilot
    .locator(".ccFold")
    .filter({ hasText: "عبارات الانتساب في النص" });
  await branches.waitFor({ state: "attached" });
  for (const page of [456, 465, 466]) {
    const link = branches.locator('a[href*="page=' + page + '"]');
    assert.match(await link.textContent(), new RegExp("FO 464/36.*" + page));
  }
  assert.deepEqual(errors, []);
  console.log(
    "Page expansion, ratings, reports, disputes, filters, mobile layout, five languages, page citations, timelines and source comparison passed.",
  );
} finally {
  await b.close();
}
