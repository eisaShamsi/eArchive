// Isolated review flow. No dev server, catalogue calls, disk build or real records.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "vite";
import { chromium } from "playwright-core";

const names = ["سالم بن ناصر", "Salim bin Nasser"];
const records = [
  {
    url: "https://first.test/births",
    title: "دفتر المواليد",
    source: "السجل الأول",
    author: "مريم السالمي",
    excerpt: "وُلِد سالم بن ناصر عام ١٩٢٠.",
  },
  {
    url: "https://second.test/biographies",
    title: "سجل التراجم",
    source: "السجل الثاني",
    publisher: "لجنة التوثيق",
    excerpt: "Salim bin Nasser was born in 1921.",
  },
];
const [bundle] = await build({
  configFile: false,
  logLevel: "error",
  build: {
    write: false,
    lib: {
      entry: { review: "./cross-check.js", language: "./ui-language.js" },
      formats: ["es"],
    },
  },
});
const entries = Object.fromEntries(
  bundle.output.filter((f) => f.isEntry).map((f) => [f.name, "/" + f.fileName]),
);
const files = new Map(
  bundle.output.map((f) => ["/" + f.fileName, ["text/javascript", f.code]]),
);
for (const css of ["style.css", "ui-language.css", "cross-check.css"])
  files.set("/" + css, ["text/css", readFileSync(css)]);
files.set("/brand-quill.svg", [
  "image/svg+xml",
  readFileSync("brand-quill.svg"),
]);
files.set("/fonts/dubai.css", [
  "text/css",
  readFileSync("public/fonts/dubai.css"),
]);
for (const weight of ["Regular", "Bold", "Medium", "Light"]) {
  const name = "/fonts/DubaiW23-" + weight + ".woff2";
  files.set(name, ["font/woff2", readFileSync("public" + name)]);
}
const brand = readFileSync("index.html", "utf8").match(
  /<button id="brand"[^]*?<\/button>/,
)[0];
const html = `<!doctype html><meta charset="utf-8">
  <link rel="stylesheet" href="/fonts/dubai.css">
  <link rel="stylesheet" href="/style.css">
  <link rel="stylesheet" href="/ui-language.css">
  <link rel="stylesheet" href="/cross-check.css">
  <header><div class="wrap top">${brand}
    <small id="sample" hidden>مثال تعليمي ببيانات افتراضية</small>
    <div class="tools"></div>
  </div></header>
  <main class="wrap"></main>`;
files.set("/", ["text/html", html]);

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1170, height: 2000 },
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const origin = "https://review.invalid";
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const file = url.origin === origin && files.get(url.pathname);
    if (!file) return route.abort();
    return route.fulfill({ contentType: file[0], body: file[1] });
  });
  await page.goto(origin + "/?check=1");
  await page.evaluate(
    async ({ entries, records, names }) => {
      const { setupUILanguage } = await import(entries.language);
      const { renderCrossCheck } = await import(entries.review);
      setupUILanguage();
      window.showSample = (rows = records, ambiguous = false) =>
        renderCrossCheck(document.querySelector("main"), names[0], rows, {
          groups: [
            {
              term: names[0],
              aliases: [names[1]],
              entity: "fixture",
              ambiguous,
            },
          ],
        });
      window.showSample();
    },
    { entries, records, names },
  );

  const warning = page.locator('[role="status"] .evidenceConflict');
  const scores = page.locator(".ccScores bdi");
  const votes = page.locator(".evidenceCards select");
  const aliases = page.locator(".ccAliases");
  const quotations = page.locator(".ccFinding blockquote");
  const authors = page.locator(".ccProvenance li > bdi");
  const submit = async (value) => {
    const input = page.locator(".crossCheck input");
    await input.fill(value);
    await input.press("Enter");
  };

  // A specific authority links both forms. Distinct years suspend both
  // scores even if the reviewer has marked both excerpts as supporting.
  await warning.waitFor();
  assert.equal(
    await aliases.locator("summary span").textContent(),
    "تسميات مرتبطة بمعرّف أو مرجع موثّق",
  );
  assert.deepEqual(await aliases.locator(".ccLinked").allTextContents(), names);
  assert.deepEqual(await authors.allTextContents(), [
    records[0].author,
    records[1].publisher,
  ]);
  assert.deepEqual(
    await page.locator(".ccFinding .ccNumbers bdi").allTextContents(),
    [names[0], "1920", names[1], "1921"],
  );
  assert.deepEqual(
    await page.locator(".ccFinding a").evaluateAll((a) => a.map((v) => v.href)),
    records.map((r) => r.url),
  );
  for (const vote of await votes.all()) await vote.selectOption("supports");
  assert.equal(await scores.count(), 0);
  await votes.nth(1).selectOption("unclear");
  assert.equal(await warning.count(), 0);
  assert.deepEqual(await scores.allTextContents(), ["3 / 5", "2 / 5"]);

  // Changing the identity assumption must clear prior decisions.
  await aliases.locator("summary").click();
  await aliases.getByRole("button", { name: "فصل التسميات" }).click();
  assert.equal(await aliases.locator(".ccLinked").count(), 0);
  assert.equal(await page.locator(".ccFold").count(), 2);
  assert.deepEqual(await votes.evaluateAll((v) => v.map((s) => s.value)), [
    "",
    "",
  ]);
  assert.deepEqual(await scores.allTextContents(), ["3 / 5"]);
  await aliases.getByRole("button", { name: "استعادة الربط" }).click();
  await warning.waitFor();
  assert.equal(await scores.count(), 0);

  // Ambiguous retrieval aliases stay separate until the researcher links them.
  await page.evaluate(() => window.showSample(undefined, true));
  assert.equal(await warning.count(), 0);
  assert.equal(await aliases.locator("button").count(), 0);
  await submit(names.join(" | "));
  await warning.waitFor();
  assert.equal(
    await aliases.locator("summary span").textContent(),
    "تسميات ربطها الباحث",
  );
  await aliases.locator("summary").click();
  await page.locator(".ccProvenance summary").click();
  if (process.env.REVIEW_SCREENSHOT) {
    await page.evaluate(async () => {
      document.querySelector("#sample").hidden = false;
      await document.fonts.ready;
      await document.querySelector("#brand img").decode();
    });
    const panel = await page.locator(".ccAnalysis").boundingBox();
    await page.screenshot({
      path: process.env.REVIEW_SCREENSHOT,
      fullPage: true,
      clip: {
        x: 0,
        y: 0,
        width: page.viewportSize().width,
        height: Math.ceil(panel.y + panel.height + 12),
      },
    });
    await page.locator("#sample").evaluate((el) => (el.hidden = true));
  }
  for (const [lang, text] of [
    ["en", "Conflicting excerpts require review"],
    ["fr", "Des extraits contradictoires nécessitent une vérification"],
    ["es", "Hay fragmentos contradictorios que requieren revisión"],
    ["zh", "摘录相互矛盾，需要复核"],
    ["ar", "تعارض في المقتطفات يستدعي المراجعة"],
  ]) {
    await page.selectOption("#uiLanguage", lang);
    // The full-width separator on Chinese keyboards should re-render the
    // comparison in the selected locale without translating the quotations.
    if (lang === "zh") await submit(names.join("｜"));
    assert.equal(await warning.textContent(), text);
    assert.deepEqual(
      await quotations.allTextContents(),
      records.map((r) => r.excerpt),
    );
    assert.deepEqual(
      await aliases.locator(".ccLinked").allTextContents(),
      names,
    );
  }

  // The shortlist should include one named witness per potential origin.
  // Repeated author names must not earn an additional independent vote.
  await page.evaluate(
    (rows) => window.showSample(rows),
    [
      ...records,
      {
        ...records[0],
        title: "اليوميات",
        source: "السجل الثالث",
        url: "https://third.test/entries",
      },
      {
        ...records[0],
        title: "الشهادات",
        source: "السجل الرابع",
        url: "https://fourth.test/entries",
        author: "",
      },
    ],
  );
  assert.equal(await votes.count(), 4);
  assert.equal(await authors.count(), 2);
  assert.equal(await page.locator(".ccByline strong").count(), 2);
  await votes.nth(0).selectOption("supports");
  await votes.nth(1).selectOption("unclear");
  await votes.nth(2).selectOption("supports");
  assert.deepEqual(await scores.allTextContents(), ["5 / 5", "2 / 5"]);
  await page.getByRole("button", { name: "مرشّحات الاستقلال" }).click();
  assert.equal(await votes.count(), 2);
  assert.deepEqual(
    await page.locator(".evidenceCards .ccByline bdi").allTextContents(),
    [records[0].author, records[1].publisher],
  );
  assert.deepEqual(errors, []);
  console.log(
    "Multilingual review UI passed: linking, disputed dates, attribution, independent credit and five locales.",
  );
} finally {
  await browser.close();
}
