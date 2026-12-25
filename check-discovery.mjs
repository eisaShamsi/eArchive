import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { decompose } from "./discovery.js";
assert.equal(
  decompose("كتب ومراجع تتحدث عن تاريخ الذكاء الاصطناعي").subject,
  "الذكاء الاصطناعي",
);
assert.equal(decompose("أثر تغير المناخ على الزراعة").focus, "الزراعة");
assert.equal(decompose("مسلسل اشحفان").subject, "اشحفان");
for (const [query, language, subject] of [
  [
    "Histoire de l’intelligence artificielle",
    "fr",
    "intelligence artificielle",
  ],
  ["Historia de la imprenta", "es", "imprenta"],
  ["Geschichte der Fotografie", "de", "Fotografie"],
  ["History of the printing press", "en", "printing press"],
  ["Architecture des villes", "fr", "villes"],
]) {
  const parsed = decompose(query);
  assert.equal(parsed.subject, subject);
  assert.equal(parsed.lang, language);
}
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({
    viewport: { width: 375, height: 800 },
    serviceWorkers: "block",
  });
  const base = process.env.APP_URL || "http://localhost:4242";
  const errors = [],
    queries = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await p.addInitScript(() =>
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 14,
        font: "default",
        theme: "classic",
        engines: [{ name: "Crossref", kind: "crossref", enabled: true }],
      }),
    ),
  );
  await p.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.origin === new URL(base).origin) return r.continue();
    const respond = (json) =>
      r.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
    if (u.hostname === "api.crossref.org") {
      const query = u.searchParams.get("query.bibliographic");
      queries.push(query);
      return respond({
        message: {
          items: [
            "History of artificial intelligence",
            "History of writing",
            "تدريس تاريخ الزجاج باستخدام الذكاء الاصطناعي",
            "Artificial intelligence",
            "Machine thought history",
          ].map((t, i) => ({
            title: [t],
            type: "journal-article",
            DOI: "10.1234/test" + i,
          })),
        },
      });
    }
    if (process.env.LIVE && /\.(wikipedia|wikidata)\.org$/.test(u.hostname))
      return r.continue();
    if (u.hostname === "ar.wikipedia.org")
      return respond({
        query: {
          pages: {
            1: {
              title: "ذكاء اصطناعي",
              ns: 0,
              pageprops: { wikibase_item: "Q11660" },
            },
          },
        },
      });
    if (u.hostname === "www.wikidata.org")
      return respond({
        entities: {
          Q11660: {
            labels: {
              ar: { value: "ذكاء اصطناعي" },
              en: { value: "artificial intelligence" },
              fr: { value: "intelligence artificielle" },
            },
          },
        },
      });
    return r.abort();
  });
  await p.goto(
    base + "/search.html?q=" + encodeURIComponent("تاريخ الذكاء الاصطناعي"),
    { waitUntil: "domcontentloaded" },
  );
  const wait = () => p.waitForSelector(".retry:enabled", { timeout: 40000 });
  await wait();
  const summary = () => p.innerText("#meaning");
  console.log(await summary(), queries);
  assert.match(await summary(), /artificial intelligence/i);
  assert.ok(
    queries.some(
      (q) =>
        q.toLowerCase().includes("artificial intelligence") &&
        q.toLowerCase().includes("history"),
    ),
  );
  assert.deepEqual(await p.locator("#grid article strong").allTextContents(), [
    "History of artificial intelligence",
  ]);
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 375);
  await p.click("#editMeaning");
  assert.equal(await p.inputValue("#subject"), "الذكاء الاصطناعي");
  await p.fill("#synonyms", "Machine thought");
  await p.fill("#focus", "history");
  await p.click("#advanced .primaryAction");
  await wait();
  assert.deepEqual(await p.locator("#grid article strong").allTextContents(), [
    "Machine thought history",
  ]);
  await p.click("#remember");
  await p.waitForSelector("#remember:text('حفظ التغييرات')");
  await p.click("#saved");
  await p.click(".openSearch");
  assert.equal(await p.inputValue("#synonyms"), "Machine thought");
  await p.fill("#hero input", "ابن خلدون");
  assert.equal(await p.inputValue("#synonyms"), "");
  if (process.env.LIVE) {
    for (const [term, pattern] of [
      ["ابن خلدون", /Ibn Khaldun/i],
      ["أثر تغير المناخ على الزراعة", /agriculture/i],
      ["photosynthesis", /تركيب ضوئي/],
    ]) {
      await p.fill("#hero input", term);
      await p.press("#hero input", "Enter");
      await wait();
      console.log(await summary());
      assert.match(await summary(), pattern);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
