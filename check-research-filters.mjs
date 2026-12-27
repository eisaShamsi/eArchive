import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { analyze } from "./pilot-intent.js";
import { createPilot, inScope } from "./pilot-search.js";
import { matches } from "./advanced.js";
import { gunzipSync } from "node:zlib";

const request =
  "احصر لي الكتب والمراجع العربية التي تناقش موضوع التخطيط الوطني الإستراتيجي من ١٩٦٠ إلى ١٩٧٥";
const plan = await analyze(request);
assert.deepEqual(
  [plan.language, plan.from, plan.to, plan.groups.map((g) => g.term)],
  ["ara", 1960, 1975, ["التخطيط الوطني الإستراتيجي"]],
);
assert.equal((await analyze("كتب عن حرب ١٩٦٧")).from, undefined);
assert.ok(
  !inScope({ title: "مدينة عربية", country: "AE" }, { language: "ara" }),
);
assert.ok(inScope({ language: "English · Bengali" }, { language: "eng" }));
assert.ok(!inScope({ language: "English · Bengali" }, { language: "fre" }));

let loads = 0;
const pilot = createPilot(async (path) => {
  if (path === "languages.json") loads++;
  const data = await readFile(
    new URL("./public/indices/pilot/" + path, import.meta.url),
  );
  return JSON.parse(path.endsWith(".bin") ? gunzipSync(data) : data);
});
const [manifest, concurrent] = await Promise.all([
  pilot.manifest(),
  pilot.manifest(),
]);
assert.equal(manifest, concurrent);
assert.equal(loads, 0);
for (const [language, term] of [
  ["ara", "خليفة"],
  ["eng", "water"],
  ["fre", "peuple"],
]) {
  const hits = await pilot.search({ groups: [{ term }], language });
  assert.ok(hits.length > 0, term);
  assert.ok(hits.every((hit) => matches(hit.volume, { language })));
}
assert.equal(loads, 1);
const known = manifest.volumes.filter((v) => v.language);
assert.ok(known.length > 0);
console.log(
  "Volumes with known language",
  known.length,
  "pages",
  known.reduce((sum, v) => sum + v.count, 0),
);

const root = process.env.APP_URL || "http://127.0.0.1:4190";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 375, height: 825 },
  });
  const errors = [],
    sent = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() =>
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 16,
        font: "default",
        theme: "classic",
        engines: [
          { name: "Crossref", kind: "crossref", enabled: true },
          { name: "OpenAlex", kind: "openalex", enabled: true },
        ],
      }),
    ),
  );
  await p.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === new URL(root).origin) return route.continue();
    if (
      u.hostname === "api.crossref.org" ||
      u.hostname === "api.openalex.org"
    ) {
      sent.push(u);
      if (
        !/renewable energy/i.test(
          u.searchParams.get("search") ||
            u.searchParams.get("query.bibliographic"),
        )
      )
        return route.abort();
      const doi = "10.1234/test-energy";
      const item = {
        title: ["An evidence review"],
        subtitle: ["Renewable energy in cities"],
        DOI: doi,
        language: "en",
        type: "journal-article",
        issued: { "date-parts": [[2010]] },
      };
      const json =
        u.hostname === "api.crossref.org"
          ? {
              message: {
                items: [
                  item,
                  {
                    ...item,
                    DOI: "10.1234/old",
                    issued: { "date-parts": [[1920]] },
                  },
                  { ...item, DOI: "10.1234/other", language: "fr" },
                  {
                    ...item,
                    DOI: "10.1234/noise",
                    subtitle: ["Urban development"],
                  },
                ],
              },
            }
          : {
              results: [
                {
                  title: "An evidence review — Renewable energy in cities",
                  type: "article",
                  publication_year: 2010,
                  language: "en",
                  locations: [
                    {
                      source: { type: "repository" },
                      landing_page_url: "https://example.org/energy",
                    },
                  ],
                  doi: "https://doi.org/" + doi,
                },
              ],
              meta: { count: 1 },
            };
      return route.fulfill({ json });
    }
    return route.abort();
  });
  const download = async () => {
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#exportReferences"),
    ]);
    return readFile(await file.path(), "utf8");
  };
  const q = encodeURIComponent(request);
  await p.goto(root + "/?q=" + q, { waitUntil: "domcontentloaded" });
  await p.waitForSelector(".retry:enabled");
  assert.equal(await p.inputValue("#language"), "ara");
  assert.equal(await p.inputValue("#from"), "1960");
  assert.equal(await p.inputValue("#to"), "1975");
  assert.equal(await p.locator("#grid article").count(), 3);
  const ris = await download();
  assert.equal(ris.match(/^ER  -$/gm)?.length, 3);
  assert.match(ris, /أسس ومبادئ التخطيط القومي/);
  assert.doesNotMatch(ris, /1994|2024/);
  // A new query drops inferred form values but preserves manual overrides.
  const input = p.locator("#searchForm input").first();
  await input.fill(
    "List English books and references on renewable energy published between 2000 and 2020",
  );
  assert.equal(await p.inputValue("#from"), "");
  assert.equal(await p.inputValue("#language"), "");
  await input.press("Enter");
  await p.waitForSelector(".retry:enabled");
  assert.ok(
    sent.some(
      (u) =>
        u.searchParams.get("filter")?.includes("language:en") &&
        u.searchParams
          .get("filter")
          .includes("from_publication_date:2000-01-01"),
    ),
  );
  assert.equal(await p.inputValue("#language"), "eng");
  await p.click("#worksOnly");
  assert.equal(await p.locator("#grid article").count(), 1);
  const output = await download();
  assert.equal(output.match(/^ER  -$/gm)?.length, 1);
  assert.match(output, /Renewable energy in cities/);
  assert.match(output, /DO  - 10.1234\/test-energy/);
  await p.goto(root + "/?q=" + q + "&from=1965&to=1969", {
    waitUntil: "domcontentloaded",
  });
  await p.waitForSelector(".retry:enabled");
  assert.deepEqual(await p.locator("#grid article strong").allTextContents(), [
    "أسس ومبادئ التخطيط القومي",
  ]);
  await p.click("#clearAdvanced");
  await p.waitForSelector(".retry:enabled");
  assert.equal(await p.locator("#grid article").count(), 10);
  sent.length = 0;
  await p.goto(root + "/research.html#q=" + q, {
    waitUntil: "domcontentloaded",
  });
  await p.waitForSelector(".readingList a");
  assert.equal(await p.locator(".readingList a").count(), 3);
  assert.equal(await p.inputValue("#publicationLanguage"), "ara");
  assert.equal((await download()).match(/^ER  -$/gm)?.length, 3);
  assert.ok(
    (await p.innerText("#status")).includes(
      `اللغة موثّقة لـ ${known.length} من ${manifest.volumes.length}`,
    ),
  );
  await p.click("#expand");
  await p.selectOption("#publicationLanguage", "eng");
  await p.fill("#from", "1980");
  await p.fill("#to", "1989");
  await p.click("#refine .apply");
  await p.waitForSelector(".readingList a");
  assert.deepEqual(await p.locator(".readingList a").allTextContents(), [
    "A national strategic planning model",
  ]);
  assert.equal(sent.length, 0);
  assert.ok(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Language, period, title and subtitle evidence, DOI deduplication and RIS download passed.",
  );
} finally {
  await browser.close();
}
