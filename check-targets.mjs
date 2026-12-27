import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { planFor } from "./targets.js";
import { federation } from "./federation.js";
import { readFilters } from "./advanced.js";
const sel = readFilters({ countries: "IN,AE,IN", archives: "agda,bombay" });
assert.deepEqual(sel.countries, ["AE", "IN"]);
assert.deepEqual([...planFor(sel).keys()].sort(), [
  "agda",
  "bombay",
  "fulltext",
  "guides",
  "gulfText",
]);
assert.equal(planFor({ countries: ["IN"], archives: ["agda"] }).size, 0);
assert.equal(planFor({ archives: ["Q193563"] }).get("holdings").size, 1);
const url = process.env.APP_URL || "http://localhost:4190";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 365, height: 820 },
    serviceWorkers: "block",
  });
  p.setDefaultTimeout(20000);
  const errors = [],
    requested = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.on("request", (r) => {
    if (r.resourceType() === "fetch") requested.push(r.url());
  });
  if (!process.env.LIVE) await p.route(/^https:/, (r) => r.abort());
  await p.goto(url);
  await p.click("#toggleAdvanced");
  console.log(await p.locator("#targetFilters output").allTextContents());
  const tick = async (kind, id) =>
    p.click("#" + kind + "Box input[value='" + id + "']");
  await tick("countries", "GB");
  await tick("countries", "FR");
  assert.equal(await p.locator("#archivesBox input[value=agda]").count(), 0);
  await tick("archives", "bibliothequesaintegenevieve");
  await tick("archives", "lshtmlibrary");
  await p.fill("#hero input", "history");
  requested.length = 0;
  await p.click("#advanced .primaryAction");
  await p.waitForSelector(".retry:enabled");
  const sources = await p.locator("#sourceFilter option").allTextContents();
  console.log(
    sources,
    requested.filter((x) => x.includes("international")),
  );
  // A selected archive can also supply a separately labelled full-text result.
  const names = sources
    .slice(1)
    .map((s) => s.replace(/(?: · نصوص النسخ الرقمية)? \(\d+\)$/u, ""));
  assert.equal(new Set(names).size, 2);
  assert.ok(names.every((s) => /جينيفييف|مدرسة لندن/.test(s)));
  assert.match(sources.join(" "), /جينيفييف/);
  assert.match(sources.join(" "), /مدرسة لندن/);
  assert.ok(
    !requested.some((x) =>
      /agda.ae|openlibrary.org|archive.org\/advancedsearch|catalog.archives.gov/.test(
        x,
      ),
    ),
  );
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 365);
  await p.click("#remember");
  await p.waitForSelector("#remember:text('حفظ التغييرات')");
  await p.click("#saved");
  await p.click(".openSearch");
  assert.equal(await p.locator("#targetFilters input:checked").count(), 4);
  await tick("countries", "FR");
  await p.click("#advanced .primaryAction");
  assert.match(await p.innerText("#filterError"), /خارج الدول/);
  await p.click("#archivesBox .resetTargets");
  await p.click("#countriesBox .resetTargets");
  await tick("archives", "agda");
  await p.fill("#hero input", "مسقط");
  await p.press("#hero input", "Enter");
  await p.waitForSelector(".recordLink");
  assert.match(
    await p.locator(".recordLink").first().getAttribute("href"),
    /^https:\/\/agda.ae\//,
  );
  await p.waitForSelector(".retry:enabled");
  const agda = await p
    .locator("#sourceFilter option")
    .evaluateAll((options) => options.slice(1).map((option) => option.value));
  // The catalogue and OCR are separate result filters for the same archive.
  assert.deepEqual(
    agda.sort(),
    [federation.agda, federation.agda + " · نصوص النسخ الرقمية"].sort(),
  );
  const urls = await p
    .locator(".recordLink")
    .evaluateAll((links) => links.map((a) => a.href));
  assert.ok(urls.every((href) => new URL(href).origin === "https://agda.ae"));
  await p.goto(url);
  await p.click("#toggleAdvanced");
  await p.selectOption("#scope", "community");
  await tick("countries", "AW");
  await tick("archives", "aruba-revista");
  assert.equal(
    await p.locator("#archivesBox input[value=arubanewspapers]").count(),
    1,
  );
  assert.doesNotMatch(await p.innerText("#targetSummary"), /لا يدعم/);
  await p.selectOption("#scope", "newspaper");
  assert.match(await p.innerText("#targetSummary"), /لا يدعم/);
  await p.selectOption("#scope", "magazine");
  assert.doesNotMatch(await p.innerText("#targetSummary"), /لا يدعم/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
