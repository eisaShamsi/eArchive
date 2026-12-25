import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import stats from "./broadcasts.json" with { type: "json" };
import docs from "./globalDocs.json" with { type: "json" };
for (const id of Object.keys(docs).filter(
  (k) => k.startsWith("un") && k.length === 4,
)) {
  for (const prefix of ["tv", "fm"])
    assert.ok(stats.counts[prefix + id.slice(-2)], id);
}
const base = process.env.APP_URL || "http://localhost:4225";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 375, height: 830 },
    serviceWorkers: "block",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  if (!process.env.LIVE) await p.route(/^https:/, (r) => r.abort());
  await p.goto(base + "/#about");
  await p.waitForSelector("dialog .aboutBrand");
  assert.equal(
    await p.locator(".aboutBrand").innerHTML(),
    await p.locator("#brand").innerHTML(),
  );
  if (process.env.PREVIEW)
    await p.locator("dialog").screenshot({ path: process.env.PREVIEW });
  for (const [q, scope, countries, archives, pattern] of [
    ["إشحفان", "all", "", "", "703121448448"],
    ["مسلسل اشحفان", "television", "AE", "", "703121448448"],
    ["أشحفان", "television", "", "plusAE", "703121448448"],
    ["The Agenda", "radio", "AE", "feedAE", "simplecast.com"],
    ["تلفزيون دبي", "television", "AE", "tvAE", "dubaitv.ae"],
    [
      "بنات الثانوي",
      "television",
      "",
      "shahid",
      "shahid.mbc.net/ar/player/episodes/",
    ],
  ]) {
    await p.goto(
      base +
        "/search.html?" +
        new URLSearchParams({ q, scope, countries, archives }),
      { waitUntil: "domcontentloaded" },
    );
    const a = p.locator('.recordLink[href*="' + pattern + '"]').first();
    await a.waitFor({ timeout: 45000 });
    console.log(q, (await a.getAttribute("href")).slice(0, 72));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
