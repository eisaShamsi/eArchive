import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const root = process.env.APP_URL || "http://127.0.0.1:4190";
const subject = "Tidal observatories";
const alias = "مراصد المد والجزر";
const next = "9780123456789";
const crossref = [];
const google = [];
const errors = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 375, height: 825 },
    serviceWorkers: "block",
  });
  p.setDefaultTimeout(45000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.install();
  await p.addInitScript(() =>
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 16,
        theme: "classic",
        font: "default",
        engines: [
          { name: "Crossref", kind: "crossref", enabled: true },
          { name: "Google Books", kind: "google", enabled: true },
        ],
      }),
    ),
  );

  const entry = (term, id) => ({
    title: [term + " " + id],
    DOI: "10.1234/" + id,
    language: "en",
    type: "book",
    issued: { "date-parts": [[1970]] },
  });
  const first = entry(subject, "original");
  await p.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(root).origin) return route.continue();
    const reply = (json, status = 200, headers = {}) =>
      route.fulfill({
        json,
        status,
        headers: { "Access-Control-Allow-Origin": "*", ...headers },
      });
    if (url.hostname === "www.googleapis.com") {
      google.push(url.href);
      if (google.length === 1)
        return reply({}, 429, {
          "Retry-After": "120",
          "Access-Control-Expose-Headers": "Retry-After",
        });
      const term = url.searchParams.get("q");
      const id = term === alias ? "translated" : "edition";
      return reply({
        totalItems: 1,
        items: [
          {
            volumeInfo: {
              title: term + " " + id,
              language: "en",
              publishedDate: "1970",
              infoLink: "https://books.google.com/books?id=" + id,
            },
          },
        ],
      });
    }
    if (url.hostname !== "api.crossref.org") return route.abort();
    const term = url.searchParams.get("query.bibliographic");
    const offset = Number(url.searchParams.get("offset"));
    const repeated = crossref.includes(url.href);
    crossref.push(url.href);
    if ((term === alias || offset > 0) && !repeated) return reply({}, 503);
    // The same DOI occurs on both aliases and on successive pages.
    const items = term === next ? [entry(next, "new")] : [first];
    if (term === alias) items.push(entry(alias, "recovered"));
    if (offset) items.push(entry(subject, "later"));
    return reply({
      message: { items, "total-results": term === subject ? 41 : 2 },
    });
  });
  const ready = () => p.waitForSelector("#online .retry:enabled");
  const retry = p.locator("#retrySources");
  const titles = async (...expected) =>
    assert.deepEqual(
      (await p.locator("#grid article strong").allTextContents()).sort(),
      expected.sort(),
    );
  const params = new URLSearchParams({
    q: subject,
    scope: "book",
    subject,
    synonyms: alias,
    from: "1960",
    to: "1975",
    language: "eng",
  });
  await p.goto(root + "/?" + params, { waitUntil: "domcontentloaded" });
  await ready();
  const original = first.title[0];
  const recovered = alias + " recovered";
  await titles(original);
  assert.equal(google.length, 1);
  assert.equal(crossref.length, 2);
  const failed = crossref.find(
    (u) => new URL(u).searchParams.get("query.bibliographic") === alias,
  );
  assert.ok(failed);
  assert.match(new URL(failed).searchParams.get("filter"), /1960.*1975/);
  assert.ok(await retry.isEnabled());
  await retry.click();
  await ready();
  assert.deepEqual(crossref.slice(2), [failed]);
  await titles(original, recovered);

  // A 429 pauses only that provider. Even after the 60s fallback interval,
  // the explicit 120s Retry-After must still apply to the queued alias.
  await p.clock.fastForward(70000);
  assert.ok(await retry.isDisabled());
  await p.clock.fastForward(55000);
  await p.waitForSelector("#retrySources:enabled");
  assert.equal(google.length, 1);
  await retry.click();
  await ready();
  assert.equal(crossref.length, 3);
  assert.equal(google[1], google[0]);
  assert.deepEqual(
    google.map((u) => new URL(u).searchParams.get("q")),
    [subject, subject, alias],
  );
  assert.equal(await retry.count(), 0);
  const current = [
    original,
    recovered,
    subject + " edition",
    alias + " translated",
  ];
  await titles(...current);

  // The successful lookup's next page must survive both retries.
  await p.click("#loadPages");
  await ready();
  assert.equal(crossref.length, 4);
  const pageTwo = new URL(crossref[3]);
  assert.equal(pageTwo.searchParams.get("offset"), "20");
  assert.equal(pageTwo.searchParams.get("query.bibliographic"), subject);
  await titles(...current);
  await retry.click();
  await ready();
  assert.deepEqual(crossref.slice(4), [pageTwo.href]);
  assert.equal(google.length, 3);
  assert.equal(await retry.count(), 0);
  await titles(...current, subject + " later");

  // A pending failure must not leak into a newly submitted query.
  await p.click("#loadPages");
  await ready();
  assert.equal(new URL(crossref[5]).searchParams.get("offset"), "40");
  assert.ok(await retry.isEnabled());
  await p.fill("#hero input", next);
  await p.press("#hero input", "Enter");
  await ready();
  assert.equal(await retry.count(), 0);
  assert.equal(crossref.length, 7);
  assert.equal(google.length, 4);
  await titles(next + " new", next + " edition");
  assert.deepEqual(errors, []);
  console.log(
    "Targeted retries, provider cooldown, aliases, deduplication and pagination passed.",
  );
} finally {
  await browser.close();
}
