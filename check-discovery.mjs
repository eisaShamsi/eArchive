import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { decompose, discover } from "./discovery.js";
const question = "ما أصل قبيلة آل بوشامس؟";
for (const [input, subject, angle] of [
  [question, "آل بوشامس", "origin"],
  ["Where did the Al Bu Shamis tribe live?", "Al Bu Shamis", "geography"],
  ["متى تأسست شركة الهند الشرقية؟", "شركة الهند الشرقية", "chronology"],
  ["ما تاريخ مدينة أبوظبي؟", "أبوظبي", "history"],
]) {
  const parsed = decompose(input);
  assert.equal(parsed.subject, subject);
  assert.equal(parsed.questionFocus, angle);
}
assert.equal(decompose("كيف أثر تغير المناخ على الزراعة؟").focus, "الزراعة");
assert.equal(decompose("ما العلاقة بين بريطانيا والهند؟").focus, "الهند");
assert.deepEqual((await discover(question)).aliases, [
  "آل بو شامس",
  "Al Bu Shamis",
]);
assert.deepEqual((await discover("«آل بوشامس»")).aliases, []);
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
    queries = [],
    concepts = [];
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
    if (/\.(wikipedia|wikidata)\.org$/.test(u.hostname))
      concepts.push(
        u.searchParams.get("titles") || u.searchParams.get("search"),
      );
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
            "Archive of Al Bu Shamis",
            "Origins of Al Bu Shamis",
            "Al Bu unrelated Shamis",
            "Agriculture and climate change",
            "Impact of climate change on farming",
            "Effects of climate change on agriculture",
            "Effects of climate change",
            "Impact of agriculture",
            "نتائج تغير المناخ على الزراعة",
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
  await p.goto(base + "/", { waitUntil: "domcontentloaded" });
  queries.length = concepts.length = 0;
  await p.fill("#hero input", question);
  const pilot = "./research.html#q=" + encodeURIComponent(question);
  assert.equal(await p.getAttribute(".pilotLink", "href"), pilot);
  await p.press("#hero input", "Enter");
  await wait();
  assert.match(await summary(), /الأصول والنشأة/);
  assert.match(await summary(), /Al Bu Shamis/);
  assert.equal(await p.getAttribute("#searchTexts", "href"), pilot);
  assert.deepEqual(concepts, []);
  assert.ok(queries.includes("Al Bu Shamis"));
  assert.ok(!queries.includes(question));
  assert.deepEqual(await p.locator("#grid article strong").allTextContents(), [
    "Origins of Al Bu Shamis",
    "Archive of Al Bu Shamis",
  ]);
  assert.deepEqual(await p.locator("#grid .contextNote").allTextContents(), [
    "سياق السؤال في العنوان · Origins",
  ]);
  queries.length = 0;
  await p.fill("#hero input", "كيف أثر تغير المناخ على الزراعة؟");
  await p.press("#hero input", "Enter");
  await wait();
  assert.ok(queries.includes("climate change agriculture"));
  assert.ok(queries.every((q) => !q.includes("كيف")));
  const ordered = await p.locator("#grid article strong").allTextContents();
  assert.equal(ordered.length, 4);
  assert.equal(ordered.at(-1), "Agriculture and climate change");
  assert.equal(await p.locator("#grid .contextNote").count(), 3);
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 375);
  assert.deepEqual(concepts, []);
  queries.length = 0;
  await p.fill("#hero input", "«آل بوشامس»");
  await p.press("#hero input", "Enter");
  await wait();
  assert.deepEqual(queries, ["آل بوشامس"]);
  assert.doesNotMatch(await summary(), /Al Bu Shamis/);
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
