import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { federation } from "./federation.js";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 780 },
  });
  const base = process.env.APP_URL || "http://localhost:4190";
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(base).origin
      ? r.continue()
      : r.abort(),
  );
  await p.goto(base + "#archives");
  await p.fill("#archiveTerm", "مسقط");
  await p.press("#archiveTerm", "Enter");
  await p.waitForSelector(".retry:enabled", { timeout: 60000 });
  assert.equal(await p.inputValue("#scope"), "records");
  assert.match(
    await p.locator(".federationBar details").textContent(),
    /تعذّر البحث/,
  );
  await p.selectOption("#sourceFilter", federation.agda);
  const link = () => p.locator(".recordLink").first().getAttribute("href");
  assert.match(await link(), /^https:\/\/agda\.ae\/ar\/archives\/TNA\//);
  await p.click("#more");
  assert.equal(await p.locator(".recordLink").count(), 40);
  await p.click("#loadPages");
  await p.waitForSelector(".retry:enabled", { timeout: 60000 });
  assert.ok((await p.locator(".recordLink").count()) > 40);
  await p.selectOption("#sourceFilter", federation.british);
  assert.match(await link(), /^https:\/\/searcharchives\.bl\.uk\/catalog\//);
  await p.fill("#hero input", "Latin 4501");
  await p.selectOption("#scope", "manuscript");
  await p.press("#hero input", "Enter");
  await p.waitForSelector(".retry:enabled", { timeout: 60000 });
  assert.equal(
    await p
      .locator(
        'a.recordLink[href="https://gallica.bnf.fr/ark:/12148/btv1b10035343f"]',
      )
      .count(),
    1,
  );
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 360);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
