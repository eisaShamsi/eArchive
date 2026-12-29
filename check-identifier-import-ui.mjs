import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { labels } from "./ui-locales/import.js";

const root = (process.env.APP_URL || "http://127.0.0.1:4650").replace(
  /\/$/,
  "",
);
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await b.newPage({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
});
p.setDefaultTimeout(45000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const d = p.locator("dialog.libDialog[open]");
const field = (name) => d.locator("[name=" + name + "]");
const save = async () => {
  await d.locator(".refSave").click();
  await d.waitFor({ state: "hidden" });
};
const lookup = async (text) => {
  await field("identifier").fill(text);
  await d.locator(".lookup").click();
};
const issued = [];
const doi = "10.1234/publication";
const pmid = "31452104";
try {
  await p.route("https://**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin === new URL(root).origin) return route.continue();
    if (!["www.ebi.ac.uk", "api.crossref.org"].includes(url.host))
      return route.abort();
    issued.push(req.url());
    if (req.headers().referer || req.method() !== "GET")
      errors.push("Unexpected headers or method");
    let json;
    if (url.host === "www.ebi.ac.uk") {
      const id = url.searchParams.get("query").match(/EXT_ID:(\d+)/)[1];
      json = {
        resultList: {
          result: [
            {
              id,
              source: "MED",
              title: "Journal article",
              doi: id === pmid ? doi : undefined,
              pubYear: "2022",
              authorList: {
                author: [{ lastName: "Miles", firstName: "Reem" }],
              },
            },
          ],
        },
      };
    } else {
      json = {
        message: {
          DOI: doi,
          type: "journal-article",
          title: ["Original title"],
          author: [{ family: "Lee", given: "Kai" }],
          "container-title": ["Original journal"],
          volume: "5",
          issue: "1",
          page: "3-5",
          published: { "date-parts": [[2022]] },
        },
      };
    }
    await route.fulfill({
      json,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await p.goto(root + "/#library", { waitUntil: "domcontentloaded" });
  await p.click(".libCreate");
  await field("name").fill("مكتبة العلوم");
  await d.locator("button[type=submit]").click();
  await p.click(".libAddFolder");
  await field("name").fill("المراجع");
  await d.locator("button[type=submit]").click();
  await p.click(".libById");
  await lookup("ISBN: 9780141187762");
  await d.locator(".libError:not(:empty)").waitFor();
  assert.equal(issued.length, 0);
  await lookup("https://doi.org/10.1234/PUBLICATION?ignore=1");
  await field("title").waitFor();
  assert.deepEqual(issued, [
    "https://api.crossref.org/works/10.1234%2Fpublication",
  ]);
  assert.equal(await field("author").inputValue(), "Lee, Kai");
  assert.equal(await field("format").inputValue(), "journal");
  await d.locator(".refReview summary").click();
  assert.equal(await field("lastPage").inputValue(), "5");
  assert.equal(await field("containerTitle").inputValue(), "Original journal");
  await field("title").fill("Revised title");
  assert.ok(await d.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await save();
  await p.locator(".libCard h4").filter({ hasText: "Revised title" }).waitFor();
  await p.click(".libById");
  await lookup("PMID: ٣١٤٥٢١٠٤");
  await d.locator(".refSave:disabled").waitFor();
  assert.match(await d.locator(".refOrigin").innerText(), /Europe PMC/);
  await lookup("31452105");
  await d.locator(".refSave:enabled").waitFor();
  await save();
  await p.click(".libById");
  await lookup("ردمك: ٩٧٨٩٩٤٨١٦٨٥١٥");
  await field("title").waitFor();
  assert.equal(await field("title").inputValue(), "سرد الذات");
  assert.equal(issued.length, 3);
  await save();
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.locator(".libCard").nth(2).waitFor();
  assert.equal(await p.locator(".libCard").count(), 3);
  await p.click(".citeAll");
  const cite = p.locator(".citeDialog[open]");
  await cite.locator('[data-tab="bibliography"]').click();
  await cite.locator(".citeLine").nth(2).waitFor();
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    cite.locator(".citeJson").click(),
  ]);
  const data = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(data.find((r) => r.DOI === doi).title, "Revised title");
  assert.equal(
    data.find((r) => r.PMID === "31452105").URL,
    "https://pubmed.ncbi.nlm.nih.gov/31452105/",
  );
  assert.equal(data.find((r) => r.ISBN === "9789948168515").title, "سرد الذات");
  await p.keyboard.press("Escape");
  for (const [i, lang] of ["ar", "en", "fr", "es", "zh"].entries()) {
    await p.selectOption("#uiLanguage", lang);
    await p.locator(".libById").filter({ hasText: labels.byId[i] }).click();
    await lookup("9789948168515");
    await d.locator(".refSave:disabled").waitFor();
    assert.ok((await d.innerText()).includes(labels.alreadySaved[i]));
    assert.ok(
      await d.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      lang,
    );
    await field("identifier").fill("new");
    assert.equal(await d.locator(".refSave").count(), 0);
    await p.keyboard.press("Escape");
  }
  assert.deepEqual(errors, []);
  console.log(
    "ID review, citations, Arabic input, provider privacy, duplicate aliases and 5 mobile locales passed.",
  );
} finally {
  await b.close();
}
