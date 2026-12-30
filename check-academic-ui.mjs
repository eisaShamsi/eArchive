import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { academic, sectors } from "./ui-locales/academic.js";
import { locales } from "./ui-language.js";
import { entries } from "./academic-data.js";
for (const row of [...Object.values(academic), ...Object.values(sectors)]) {
  assert.equal(row.length, locales.length);
  assert(row.every((v) => v.trim()));
}
const root = process.env.APP_URL || "http://127.0.0.1:4190";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 840 },
  });
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  p.setDefaultTimeout(30000);
  let blocked = false;
  const requests = [];
  await p.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (blocked && url.pathname === "/indices/academic.bin")
      return route.abort();
    if (url.origin === new URL(root).origin) return route.continue();
    if (
      url.hostname !== "api.openalex.org" ||
      !url.searchParams.get("filter")?.includes("institutions.ror:")
    )
      return route.abort();
    requests.push(url.searchParams);
    if (requests.length === 1)
      return route.fulfill({
        status: 429,
        headers: { "access-control-allow-origin": "*" },
      });
    return route.fulfill({
      json: {
        meta: { count: 1 },
        results: [
          {
            id: "https://openalex.org/W1",
            doi: "javascript:alert(1)",
            title: "Title <img src=x>",
            publication_year: 2020,
            abstract_inverted_index: { نسب: [0], الطالبيين: [1] },
            open_access: { is_oa: true, oa_url: "http://unsafe.example" },
          },
        ],
      },
      headers: { "access-control-allow-origin": "*" },
    });
  });
  const input = "#academic input[name=q]";
  const select = (key, value) =>
    p.selectOption(`#academic select[name=${key}]`, value);
  const width = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      JSON.stringify(p.viewportSize()),
    );
  await p.goto(root + "/#academic", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#academicResults .academicOrg");
  assert.match(await p.innerText("#academicStats"), /32,\d{3}/);
  assert.equal(await p.locator("#academic .academicOrg").count(), 18);
  assert(!(await p.isVisible("#hero")));
  await p.click("#academicMore");
  assert.equal(await p.locator("#academic .academicOrg").count(), 36);
  await select("sector", "security");
  await select("country", "AE");
  await p.fill(input, "شرطة دبي");
  await p.waitForFunction(
    () => document.querySelectorAll(".academicOrg").length === 1,
  );
  assert.equal(
    await p.getAttribute(".academicOrg", "data-org"),
    "dubai-police",
  );
  const url = p.url();
  for (const [code, w] of [
    ["en", 1360],
    ["fr", 320],
    ["es", 390],
    ["zh", 320],
    ["ar", 320],
  ]) {
    await p.setViewportSize({ width: w, height: 800 });
    await p.selectOption("#uiLanguage", code);
    await p.waitForFunction(
      (v) => document.querySelector(".academicHeading h2").innerText === v,
      academic.name[locales.indexOf(code)],
    );
    assert.equal(await p.inputValue(input), "شرطة دبي");
    assert.equal(
      await p.inputValue("#academic select[name=sector]"),
      "security",
    );
    assert.match(await p.innerText("#brand"), /أرشيف عيسى/);
    await width();
  }
  assert.equal(requests.length, 0);
  await p.click(".academicResearch summary");
  await p.click(".academicResearch [data-next]");
  await p.waitForSelector(".affiliatedWork");
  assert.equal(
    requests[0].get("filter"),
    "authorships.institutions.ror:https://ror.org/01zvnr827",
  );
  assert.equal(await p.locator(".affiliatedWork img").count(), 0);
  assert.equal(await p.locator(".affiliatedWork a").count(), 1);
  assert.equal(
    await p.getAttribute(".affiliatedWork a", "href"),
    "https://openalex.org/W1",
  );
  assert.equal(
    await p.innerText(".affiliatedWork .resultSummary .summaryText"),
    "نسب الطالبيين",
  );
  await p.click(".affiliatedWork button");
  assert.equal(
    await p.innerText("#recordSummary .summaryText"),
    "نسب الطالبيين",
  );
  await p.click("#close");
  await p.fill(".academicResearch input", "قراءة & history");
  await p.click(".academicResearch form button");
  await p.waitForSelector(".affiliatedWork");
  assert.equal(requests.at(-1).get("search"), "قراءة & history");
  await width();
  await p.click(".academicTabs a:nth-child(2)");
  await p.waitForSelector(".academicWorks");
  await p.click(".academicFilters button[type=reset]");
  await p.fill(input, "978-0-262-55042-0");
  await p.waitForFunction(
    () => document.querySelectorAll(".academicWork").length === 1,
  );
  assert.equal(await p.locator(".academicWork section").count(), 2);
  assert.match(await p.innerText(".academicWork"), /قراءة إضافية/);
  assert.match(await p.innerText(".academicWork"), /قراءة مطلوبة/);
  assert.equal(await p.locator(".workSummary").count(), 1);
  assert.equal(
    await p
      .locator(".academicWork a[href*='mitpress.mit.edu/9780262550420']")
      .count(),
    1,
  );
  await select("kind", "required");
  assert.equal(await p.locator(".academicWork section").count(), 1);
  await width();
  await p.click(".academicFilters button[type=reset]");
  await select("org", "ndc-ae");
  assert.equal(await p.locator(".academicWork").count(), 13);
  await select("year", "2014");
  assert.equal(await p.locator(".academicWork").count(), 1);
  assert.match(await p.innerText(".academicWork"), /إصدار مؤسسي/);
  await p.click(".academicFilters button[type=reset]");
  await select("org", "ndc-ae");
  await select("access", "pdf");
  assert.equal(await p.locator(".academicDownloads a").count(), 26);
  await p.fill(input, "التزييف العميق");
  await p.waitForFunction(
    () => document.querySelectorAll(".academicWork").length === 1,
  );
  const issue = entries.find(
    (r) => r.institution === "ndc-ae" && r.year === 2025,
  );
  for (const [i, code] of locales.entries()) {
    await p.selectOption("#uiLanguage", code);
    await p.waitForSelector(".workSummary[lang=" + code + "]");
    assert.equal(await p.innerText(".workSummary"), issue.brief[i]);
    assert.equal(await p.innerText(".academicWork h3"), issue.work);
    assert.equal(await p.inputValue("#academic select[name=access]"), "pdf");
    assert.deepEqual(
      await p
        .locator(".academicDownloads a")
        .evaluateAll((links) => links.map((a) => a.href)),
      [issue.pdf.ar, issue.pdf.en],
    );
    await width();
  }
  await p.selectOption("#uiLanguage", "ar");
  await p.click(".academicFilters button[type=reset]");
  await select("access", "brief");
  await p.click("#academicMore");
  await p.selectOption("#uiLanguage", "fr");
  await p.waitForSelector(".workSummary[lang=fr]");
  assert.equal(await p.locator(".workSummary").count(), 36);
  await p.selectOption("#uiLanguage", "ar");
  await p.click(".academicFilters button[type=reset]");
  await p.click('.academicTabs [data-tab="archives"]');
  await p.waitForSelector(".academicOrg[data-org^=Q]");
  assert.match(await p.innerText("#academicStats"), /113/);
  await p.fill(input, "Lakehead");
  await p.waitForFunction(
    () => document.querySelectorAll(".academicOrg").length === 1,
  );
  assert.equal(
    await p.getAttribute(".academicOrg a", "href"),
    "https://archives.lakeheadu.ca/",
  );
  await p.click("nav [data-page]");
  await p.waitForSelector("#hero");
  await p.fill("#searchForm input", "كلية الدفاع الوطني");
  await p.press("#searchForm input", "Enter");
  await p.waitForSelector("#academicMatches a");
  await p.click("#academicMatches a:last-child");
  await p.waitForSelector("#academic .academicWork");
  assert.equal(await p.inputValue(input), "كلية الدفاع الوطني");
  assert.equal(await p.locator(".academicWork").count(), 13);
  await p.click("nav [href='#archives']");
  await p.waitForSelector("#archives");
  assert(!(await p.isVisible("#academic")));
  blocked = true;
  await p.goto(url);
  await p.reload();
  await p.waitForSelector("#academic [data-reload]");
  assert.equal(await p.inputValue(input), "شرطة دبي");
  blocked = false;
  await p.click("#academic [data-reload]");
  await p.waitForSelector("#academicStats");
  assert.equal(
    await p.getAttribute(".academicOrg", "data-org"),
    "dubai-police",
  );
  assert.equal(await p.locator("#academic [data-reload]").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Academic directory, search, locales, evidence, resilience and affiliation links passed",
  );
} finally {
  await browser.close();
}
