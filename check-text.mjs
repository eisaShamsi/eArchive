import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { normalize } from "./sources.js";
import { materialKind } from "./material-icons.js";
for (const ext of [
  "jpg",
  "JPG",
  "jpeg",
  "png",
  "tiff",
  "webp",
  "gif",
  "avif",
  "svg",
]) {
  const row = {
    format: "records",
    title: "Bahla Fort." + ext,
    url: "https://commons.wikimedia.org/wiki/File:Bahla_Fort." + ext,
  };
  assert.equal(materialKind(row), "image");
  assert.equal(normalize(row).type, "صورة");
  assert.equal(normalize(normalizeWithURL(row)).id, normalize(row).id);
}
function normalizeWithURL(row) {
  return { ...normalize(row), url: row.url };
}
assert.equal(
  materialKind({ title: "قلعة بهلا", cover: "a.jpg", format: "records" }),
  "records",
);
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  const base = process.env.APP_URL || "http://localhost:4242";
  p.setDefaultTimeout(45000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() =>
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 13,
        theme: "classic",
        font: "default",
        engines: [
          "commons",
          "crossref",
          "fulltext",
          "europePMC",
          "lawText",
        ].map((kind) => ({
          kind,
          name: kind,
          enabled: true,
        })),
      }),
    ),
  );
  if (!process.env.LIVE) {
    await p.route(/^https:/, (route) => {
      const url = new URL(route.request().url());
      const json =
        url.hostname === "commons.wikimedia.org"
          ? {
              query: {
                search: [
                  "Bahla_Fort.jpg",
                  "Bahla_Fort_in_Oman_1.JPG",
                  "Bahla_Fort_(225446829).jpeg",
                ].map((title) => ({ title: "File:" + title })),
              },
            }
          : url.hostname === "api.crossref.org"
            ? {
                message: {
                  items: [
                    {
                      title: ["قلعة الفرع الأثرية: دراسة وصفية تحليلية"],
                      type: "journal-article",
                      DOI: "10.46968/0326-045-001-002",
                    },
                    {
                      title: ["معركة قلعة الشقيف 1982 : روايتان"],
                      type: "journal-article",
                      DOI: "10.12816/0025236",
                    },
                    {
                      title: ["القلاع العمانية"],
                      abstract: "دراسة ترميم قلعة بهلا",
                      type: "journal-article",
                      DOI: "10.1234/bahla",
                    },
                  ],
                },
              }
            : null;
      return json
        ? route.fulfill({
            json,
            headers: { "Access-Control-Allow-Origin": "*" },
          })
        : route.abort();
    });
  }
  await p.goto(base + "/search.html?q=" + encodeURIComponent("قلعة بهلا"), {
    waitUntil: "domcontentloaded",
  });
  const card = p
    .locator('article:has(a[href*="commons.wikimedia.org"])')
    .first();
  const icon = '[data-material="image"]';
  await card.locator(icon + " svg").waitFor();
  assert.equal(await card.locator(icon + " b").textContent(), "صورة");
  await p.waitForSelector(".retry:enabled");
  assert.equal(await p.locator('#grid a[href*="0025236"]').count(), 0);
  const wrong = p.locator(
    '#grid a[href*="0326-045-001-002"], #grid a[href*="0025236"]',
  );
  assert.equal(await wrong.count(), 0);
  assert.equal(await p.locator('#grid a[href*="10.1234/bahla"]').count(), 0);
  await p.click("#matchRelated");
  assert.equal(await wrong.count(), 0);
  if (!process.env.LIVE)
    assert.equal(await p.locator('#grid a[href*="10.1234/bahla"]').count(), 1);
  await p.click("#matchTitle");
  console.log(await card.locator("strong").innerText());
  await card.locator(".item").click();
  await p.locator("dialog " + icon).waitFor();
  await p.click("dialog .save");
  await p.click("#close");
  await p.reload();
  await p.click("#saved");
  await card.locator(icon).waitFor();
  if (process.env.LIVE) {
    for (const [id, q, match] of [
      ["pacifica", "Samori Marksman", "apr81wbaifolio00wbairich/page/n4/"],
      ["scottishchurchhistorysociety", "Drummond Presbyterian", "rschsv010p1drummond/page/n0/"],
      ["bombay", "intestates heirs", "india.history.resource.34450/page/n2/"],
      [
        "ocul_govinfocommunity",
        "grant entitlements",
        "1974propertytaxs00whit/page/n8/",
      ],
      ["ccOM", "Muscat is its capital", "Oman_2011#s3"],
      ["frUS", "دبي", "frus1964-68v21/d51"],
      ["bombay", "basalt", "india.history.resource.100157/page/n10"],
      ["europePMC", "Bahla Fort", "europepmc.org/articles/PMC8668394"],
    ]) {
      await p.goto(
        base + "/search.html?archives=" + id + "&q=" + encodeURIComponent(q),
        { waitUntil: "domcontentloaded" },
      );
      if (id === "europePMC") await p.click("#matchRelated");
      await p
        .locator('#grid a[href*="' + match + '"]')
        .first()
        .waitFor();
      console.log(id, match);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
