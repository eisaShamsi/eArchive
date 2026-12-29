import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { chromium } from "playwright-core";
import { intentRank, searchIntent } from "./search-intent.js";
import { localSummary } from "./summary-language.js";
import { emiratiBooks, matchesEmiratiBook } from "./emirati-books.js";
import { entries, groupWorks, findAcademic } from "./academic-data.js";
import { journalRow, journalBrief } from "./academic-journals.js";
import counts from "./academic-journal-counts.json" with { type: "json" };
import { locales } from "./ui-language.js";

const data = JSON.parse(
  gunzipSync(readFileSync("public/indices/academic-journals.bin")),
);
const directory = JSON.parse(
  gunzipSync(readFileSync("public/indices/academic.bin")),
);
const schools = new Map(directory.rows.map((r) => [r[0], r]));
const serials = data.rows.map(journalRow);
assert.equal(new Set(serials.map((r) => r.uid)).size, serials.length);
assert(new Set(serials.map((r) => r.country)).size >= 140);
assert(new Set(entries.map((r) => r.country)).size >= 40);
assert(groupWorks(entries).length >= 431);
assert.equal(entries.filter((e) => e.brief?.length !== 5).length, 0);
const total = {};
for (const r of serials) {
  assert.match(r.uid, /^[a-f0-9]{32}$/);
  assert.ok(r.title && r.publisher && r.issn.length && r.languages.length);
  if (r.ror) {
    const school = schools.get(r.ror);
    assert.equal(school[1], r.country);
    assert.equal(school[7], false);
    const key = (s) =>
      s.toLowerCase().trim().replace(/\s+/g, " ").normalize("NFC");
    assert.ok(
      school.slice(2, 4).map(key).includes(key(r.publisher)),
      r.publisher,
    );
    total[r.ror] = (total[r.ror] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    const text = journalBrief(r, i);
    assert(!/undefined|null|\[object Object\]/.test(text), text);
  }
}
assert.deepEqual(total, counts);
const example = findAcademic(serials, {
  q: "ISSN 2812-5509",
  kind: "linked",
  country: "EG",
  lang: "en",
});
assert.equal(example.length, 1);
assert.equal(example[0].title, "Arcades of Medicine");
assert.equal(findAcademic(example, { publisher: "033ttrk34" }).length, 1);
assert.equal(findAcademic(example, { kind: "otherPublisher" }).length, 0);
assert.equal(findAcademic(example, { lang: "fr" }).length, 0);
assert.equal(new Set(emiratiBooks.map((b) => b.id)).size, 26);
for (const book of emiratiBooks) {
  const cover = readFileSync("public/" + book.id + ".jpg");
  assert.equal(cover.readUInt16BE(0), 0xffd8);
  assert.equal(cover.readUInt16BE(cover.length - 2), 0xffd9);
  assert.match(
    book.refs[0][1],
    /^https:\/\/(alqasimipublications.com\/books\/view\/\d+|sheikhmohammed.ae\/ar\/books-by-sheikh-mohammed\/[-0-9a-f]+)$/,
  );
  assert(new Set(book.brief).size === 5);
  for (const [i, lang] of locales.entries())
    assert.equal(localSummary(book, lang), book.brief[i]);
  if (book.code)
    assert.equal(
      [...book.code].reduce(
        (sum, v, i) => sum + Number(v) * (i % 2 ? 3 : 1),
        0,
      ) % 10,
      0,
    );
}
assert.equal(
  emiratiBooks.filter((b) =>
    matchesEmiratiBook(b.id, "Sultan bin Muhammad Al Qasimi"),
  ).length,
  20,
);
assert.equal(
  emiratiBooks.filter((b) => matchesEmiratiBook(b.id, "محمد بن راشد آل مكتوم"))
    .length,
  6,
);
for (const [query, count] of [
  ["Sultan bin Muhammad Al Qasimi", 20],
  ["Mohammed bin Rashid", 6],
  ["الشيخ محمد بن راشد آل مكتوم", 6],
  ["My Early Life", 1],
]) {
  const intent = searchIntent(query);
  const hits = emiratiBooks.filter(
    (b) =>
      matchesEmiratiBook(b.id, query) && Number.isFinite(intentRank(b, intent)),
  );
  assert.equal(hits.length, count, query);
}
console.log(
  "Journal identities, source links, local summaries and book editions passed",
  serials.length,
  Object.keys(counts).length,
);
const root = process.env.APP_URL || "http://127.0.0.1:4190";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({
    viewport: { width: 375, height: 860 },
    serviceWorkers: "block",
  });
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  p.setDefaultTimeout(45000);
  await p.addInitScript(() =>
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 16,
        font: "default",
        theme: "classic",
        engines: [{ name: "Crossref", kind: "crossref", enabled: true }],
      }),
    ),
  );
  let offline = true;
  let journalRequests = 0;
  p.on("request", (r) => {
    if (r.url().endsWith("academic-journals.bin")) journalRequests++;
  });
  await p.route("**/*", (r) =>
    !r.request().url().startsWith(root) ||
    (offline && r.request().url().endsWith("academic-journals.bin"))
      ? r.abort()
      : r.continue(),
  );
  await p.goto(root);
  const width = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  await p.waitForSelector("#uaeTitles");
  await width();
  assert.equal(await p.locator("#grid .item").count(), 5);
  await p.click("#uaeTitles");
  assert.equal(await p.locator("#grid .item").count(), 26);
  await p.click(".item[data-id='2030']");
  for (const [i, lang] of locales.entries()) {
    await p.selectOption("#uiLanguage", lang, { force: true });
    await p.waitForSelector("#recordSummary[lang=" + lang + "]");
    assert.equal(
      await p.innerText("#recordSummary"),
      emiratiBooks.find((x) => x.id === 2030).brief[i],
    );
  }
  await p.click("dialog .save");
  await p.click("#close");
  await p.reload();
  await p.click("#saved");
  assert.equal(await p.innerText("#grid .item strong"), "قصتي");
  await p.selectOption("#uiLanguage", "ar");
  await p.click('nav [data-page="الرئيسة"]');
  for (const [q, id] of [
    ["سرد الذات", 1068],
    ["Mohammed bin Rashid", 2030],
    ["القول الحاسم في نسب وتاريخ القواسم", 1074],
    ["9789948168515", 1068],
  ]) {
    await p.fill("#hero input", q);
    await p.press("#hero input", "Enter");
    await p.waitForSelector(".item[data-id='" + id + "']");
  }
  assert.equal(
    journalRequests,
    0,
    "A book ISBN should not trigger an ISSN lookup",
  );
  await p.goto(root + "/#academic?tab=journals&q=2812-5509");
  await p.waitForSelector("#academic [data-reload]");
  offline = false;
  await p.click("#academic [data-reload]");
  await p.waitForSelector(".journalCard");
  const filter = async (name, value) =>
    p.selectOption("#academic select[name=" + name + "]", value);
  await filter("country", "EG");
  await filter("lang", "en");
  await filter("kind", "linked");
  for (const [i, lang] of locales.entries()) {
    await p.selectOption("#uiLanguage", lang);
    await p.waitForSelector(".journalCard .workSummary[lang=" + lang + "]");
    assert.equal(
      await p.innerText(".journalCard .workSummary"),
      journalBrief(example[0], i),
    );
    assert.equal(await p.inputValue("#academic [name=lang]"), "en");
    assert.equal(await p.locator(".journalCard").count(), 1);
    await width();
  }
  await p.selectOption("#uiLanguage", "ar");
  await p.waitForSelector(".journalCard .workSummary[lang=ar]");
  await p.click(".academicFilters [type=reset]");
  await p.waitForSelector("#academicMore");
  assert.match(await p.innerText("#academicStats"), /23,831/);
  await filter("kind", "linked");
  assert.match(await p.innerText("#academicStats"), /5,237/);
  await p.goto(
    root + "/#academic?q=Armed+Forces+College+of+Medicine&country=EG",
  );
  await p.click('.academicOrg[data-org="033ttrk34"] a[href*="publisher="]');
  await p.waitForSelector(".journalCard");
  assert.equal(await p.inputValue("#academic [name=publisher]"), "033ttrk34");
  await p.goto(root + "/search.html?q=2812-5509");
  await p.waitForSelector('#academicMatches [href*="journals"]');
  assert.deepEqual(errors, []);
  console.log(
    "Emirati book search, favourites, language changes, publisher navigation, journal filtering and retry passed",
  );
} finally {
  await b.close();
}
