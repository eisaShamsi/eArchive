import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const root = (process.env.APP_URL || "http://127.0.0.1:4690").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 340, height: 780 },
  });
  p.setDefaultTimeout(20000);
  const calls = [],
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 16,
        theme: "classic",
        font: "default",
        onlineSummaries: false,
        engines: [{ name: "Crossref", kind: "crossref", enabled: true }],
      }),
    );
  });
  const title = "Harbour plans",
    DOI = "10.1123/port0",
    summary =
      "This study examines the expansion of the harbour through three successive phases.";
  let mode = "fail";
  await p.route("**/*", (r) => {
    const req = r.request(),
      u = new URL(req.url());
    if (u.origin === root) return r.continue();
    const reply = (json) =>
      r.fulfill({ json, headers: { "access-control-allow-origin": "*" } });
    if (u.hostname === "api.crossref.org" && u.pathname === "/works")
      return reply({
        message: {
          items: [
            { title: [title], DOI, type: "journal-article" },
            {
              title: [title + " two"],
              DOI: "10.1123/port2",
              abstract: summary,
            },
          ],
          "total-results": 2,
        },
      });
    if (
      ["api.crossref.org", "api.datacite.org", "api.openalex.org"].includes(
        u.hostname,
      )
    ) {
      calls.push([u.href, req.headers().referer]);
      if (mode === "fail") return reply({});
      return reply({ message: { title: [title], DOI, abstract: summary } });
    }
    return r.abort();
  });
  await p.goto(root + "/?q=Harbour%20plans");
  await p.waitForSelector(".retry:enabled");
  const card = (id) =>
    p
      .locator("#grid article")
      .filter({ has: p.locator('a[href*="' + id + '"]') })
      .first()
      .locator(".item");
  const offer = p.locator(".summaryLookup"),
    button = offer.locator("button"),
    status = offer.locator("[role=status]");
  await card("port0").click();
  await button.waitFor();
  assert.match(await button.innerText(), /ملخص/);
  assert.deepEqual(calls, []);
  assert(await offer.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await p.click("#close");
  await p.selectOption("#uiLanguage", "en");
  await p.waitForSelector(".resultSummary[lang=en]");
  await card("port2").click();
  assert.equal(await offer.count(), 0);
  await p.click("#close");
  await card("port0").click();
  const panel = p.locator("#recordSummary");
  const prior = await panel.innerText();
  assert.match(await button.innerText(), /summary/);
  await button.click();
  await status.filter({ hasText: "No matching summary" }).waitFor();
  assert.equal(await panel.innerText(), prior);
  assert.equal(calls.length, 3);
  for (const [url, ref] of calls) {
    assert(!ref);
    assert(decodeURIComponent(url).includes(DOI));
    assert(!decodeURIComponent(url).includes(title));
  }
  mode = "success";
  await button.click();
  await status.filter({ hasText: "Crossref" }).waitFor();
  assert.equal(await panel.getAttribute("data-summary-kind"), "abstract");
  assert((await panel.innerText()).includes(summary));
  await p.click("#close");
  await card("port0").click();
  assert.equal(await panel.innerText(), prior);
  await p.evaluate(() => {
    const original = window.fetch;
    window.fetch = (url, options) => {
      if (!String(url).includes("api.crossref.org/works/"))
        return original(url, options);
      return new Promise((_, reject) => {
        window.testWaiting = true;
        options.signal.addEventListener("abort", () => {
          window.testCancelled = true;
          reject(options.signal.reason);
        });
      });
    };
  });
  await button.click();
  await p.waitForFunction(() => window.testWaiting);
  await p.click("#close");
  await p.waitForFunction(() => window.testCancelled);
  assert.deepEqual(errors, []);
  console.log(
    "Explicit summary lookup, mobile layout, credit, fallback, privacy and cancellation passed.",
  );
} finally {
  await browser.close();
}
