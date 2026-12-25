import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { scopes } from "./research.js";
import { materialKind, domainIcons } from "./material-icons.js";
for (const format of Object.keys(scopes).filter((x) => x !== "all")) {
  assert.equal(materialKind({ format }), format);
  assert.ok(domainIcons[format]);
}
assert.equal(materialKind({ format: "television", category: "فيلم" }), "video");
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({
    serviceWorkers: "block",
    viewport: { width: 1340, height: 960 },
  });
  p.setDefaultTimeout(35000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const base = process.env.APP_URL || "http://localhost:4230";
  if (!process.env.LIVE) {
    await p.addInitScript(() =>
      localStorage.setItem(
        "ear-settings",
        JSON.stringify({
          revision: 12,
          theme: "classic",
          font: "default",
          engines: ["broadcast", "crossref", "archive"].map((kind) => ({
            kind,
            name: kind,
            enabled: true,
          })),
        }),
      ),
    );
    await p.route(/^https:/, (r) => {
      const url = new URL(r.request().url());
      const json =
        url.hostname === "api.crossref.org"
          ? {
              message: {
                items: [
                  {
                    title: ["دراسة عن المسلسلات"],
                    type: "journal-article",
                    DOI: "10.1234/a",
                    URL: "https://example.org/study",
                  },
                ],
              },
            }
          : url.pathname === "/advancedsearch.php"
            ? {
                response: {
                  numFound: 3,
                  docs: ["audio", "image", "movies"].map((mediatype) => ({
                    identifier: mediatype,
                    title: mediatype,
                    mediatype,
                  })),
                },
              }
            : null;
      return json
        ? r.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } })
        : r.abort();
    });
  }
  await p.goto(base + "/search.html?q=" + encodeURIComponent("مسلسل اشحفان"), {
    waitUntil: "domcontentloaded",
  });
  const card = p.locator('article:has(a[href*="703121448448"])').first();
  const tv = '[data-material="television"]';
  await card.locator(tv + " svg").waitFor();
  assert.equal(await card.locator(tv + " b").textContent(), "مسلسل تلفزيوني");
  if (!process.env.LIVE) {
    for (const kind of ["journal", "audio", "image", "video"])
      await p
        .locator('#grid [data-material="' + kind + '"] svg')
        .first()
        .waitFor();
  }
  if (process.env.PREVIEW)
    await p.locator("#grid").screenshot({ path: "/tmp/result-grid.png" });
  await p.setViewportSize({ width: 375, height: 800 });
  await p.evaluate(() => (document.documentElement.dataset.theme = "night"));
  await card.locator(".item").click();
  await p.locator("dialog " + tv + " svg").waitFor();
  if (process.env.PREVIEW)
    await p.locator("dialog").screenshot({ path: "/tmp/result-detail.png" });
  assert.ok(
    await p.locator("dialog").evaluate((e) => e.scrollWidth <= e.clientWidth),
  );
  assert.equal(
    await p
      .locator("dialog " + tv)
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(248, 230, 197)",
  );
  if (!process.env.LIVE) {
    await p.click("dialog .save");
    await p.click("#close");
    await p.click("#saved");
    await card.locator(tv + " svg").waitFor();
  }
  assert.deepEqual(errors, []);
  console.log(
    "TV result and detail verified",
    await card.locator("strong").textContent(),
  );
} finally {
  await b.close();
}
