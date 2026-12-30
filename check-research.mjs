import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { endpoint, researchRows } from "./research.js";
import { readFilters } from "./advanced.js";

const topic = "التخطيط الوطني OR planning & policy";
for (const [dates, expected] of [
  [{}, null],
  [{ from: "١٩٦٠", to: "١٩٧٥" }, "1960,1975"],
  [{ from: "2015" }, "2015,9999"],
  [{ to: "950" }, "0001,0950"],
  [{ from: "2001", to: "2001" }, "2001,2001"],
]) {
  const url = new URL(
    endpoint("datacite", topic, "", {
      scope: "journal",
      page: 2,
      ...readFilters(dates),
    }),
  );
  const params = url.searchParams;
  assert.equal(params.get("query"), topic);
  assert.equal(params.get("published"), expected);
  assert.equal(params.get("page[number]"), "2");
  assert.equal(params.get("page[size]"), "20");
  assert.equal(params.get("resource-type-id"), "journal-article");
  assert.equal(params.get("disable-facets"), "true");
  const attributes = {
    titles: [{ title: "National planning" }],
    creators: [{ name: "A. Author" }],
    types: { resourceTypeGeneral: "JournalArticle" },
    descriptions: [{ description: "A study of national planning" }],
    subjects: [{ subject: "Planning" }],
    publisher: "Example Press",
    publicationYear: 1970,
    language: "en",
  };
  assert.deepEqual(
    new Set(params.get("fields[dois]").split(",")),
    new Set(Object.keys(attributes)),
  );
  const [row] = researchRows("datacite", {
    data: [{ id: "10.1234/plan", attributes }],
  });
  assert.equal(row.url, "https://doi.org/10.1234/plan");
  assert.equal(row.format, "journal");
  assert.equal(row.year, 1970);
}
for (const [scope, term] of Object.entries({
  manual: "manuals",
  military: "dticarchive",
  manuscript: "manuscripts",
  reference: "reference",
  journal: "periodicals",
  report: "reports",
  thesis: "dissertations",
})) {
  assert.ok(
    new URL(
      endpoint("archive", "Oman", "Oman", { scope, page: 2 }),
    ).searchParams
      .get("q")
      .includes(term),
  );
}
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 800 },
  });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() =>
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 2,
        theme: "classic",
        font: "default",
        engines: [
          { kind: "library", name: "Open Library", enabled: true },
          {
            kind: "link",
            name: "WorldCat",
            enabled: true,
            url: "https://search.worldcat.org/search?q={q}",
          },
        ],
      }),
    ),
  );
  await p.route(/^https:/, (route) => {
    const url = new URL(route.request().url());
    let json;
    if (url.hostname === "api.ror.org") {
      const page = url.searchParams.get("page");
      json = {
        number_of_results: 21,
        items: [
          {
            names: [{ types: ["ror_display"], value: "Oxford " + page }],
            locations: [],
            types: ["Education"],
            id: "https://ror.org/" + page,
          },
        ],
      };
    } else if (url.hostname === "openlibrary.org") {
      if (url.pathname.includes("editions"))
        json = {
          size: 1,
          entries: [
            {
              key: "/books/OL123M",
              title: "War and Peace",
              languages: [{ key: "/languages/eng" }],
            },
          ],
        };
      else if (url.searchParams.get("q").includes("language:ara"))
        json = {
          docs: [
            {
              title: "War and Peace",
              key: "/works/OL123W",
              editions: {
                docs: [
                  {
                    title: "الحرب والسلام",
                    key: "/books/OL456M",
                    language: ["ara"],
                  },
                ],
              },
            },
          ],
        };
    }
    return json
      ? route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } })
      : route.abort();
  });
  await p.goto(process.env.APP_URL || "http://localhost:3000");
  await p.selectOption("#scope", "center");
  await p.fill("#hero input", "Oxford");
  await p.press("#hero input", "Enter");
  await p.click("#loadPages");
  await p.waitForSelector("article:nth-child(2)");
  assert.equal(await p.locator("#online a[href*=worldcat]").count(), 0);
  assert.equal(await p.locator("#loadPages").count(), 0);
  await p.selectOption("#scope", "translations");
  await p.selectOption("#language", "ara");
  await p.fill("#hero input", "War and Peace");
  await p.press("#hero input", "Enter");
  await p.click(".item");
  assert.equal(await p.locator("dialog h2").textContent(), "الحرب والسلام");
  assert.equal(
    await p.locator("dialog a").first().getAttribute("href"),
    "https://openlibrary.org/books/OL456M",
  );
  await p.click("#editions");
  await p.waitForSelector("article strong");
  assert.equal(
    await p.locator("article strong").textContent(),
    "War and Peace",
  );
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 360);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
