import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { literatureRequest, searchIntent } from "./search-intent.js";
import { decompose, discover } from "./discovery.js";
import { readingPlan, readingEngines, qualify } from "./reading.js";
import { analyze } from "./pilot-intent.js";
import { referencesFor } from "./planning-references.js";
import { normalize } from "./sources.js";

const question =
  "احصر لي الكتب والمراجع التي تناقش موضوع التخطيط الوطني الإستراتيجي";
const term = "التخطيط الوطني الإستراتيجي";
const english = "national strategic planning";
for (const [text, expected] of [
  [question, term],
  ["احصر لي الكتب فقط عن التجارة البحرية", "التجارة البحرية"],
  ["اكتب لي قائمة بالكتب التي تتناول موضوع الطاقة", "الطاقة"],
  ["قائمة الكتب والمراجع في مجال التخطيط الإستراتيجي", "التخطيط الإستراتيجي"],
  ["أَحْصِ لي الكُتُب والمراجع التي تتناول موضوع تغير المناخ؟", "تغير المناخ"],
  ["أعطني قائمة بالكتب والأبحاث حول الذكاء الاصطناعي", "الذكاء الاصطناعي"],
  ["كتب ومراجع تتحدث عن تاريخ اللؤلؤ", "تاريخ اللؤلؤ"],
  [
    "اعرض لي الدراسات التي تناقش إدارة المياه في المغرب",
    "إدارة المياه في المغرب",
  ],
  [
    "List books and references that discuss the topic of water security",
    "water security",
  ],
  [
    "Find papers on national development planning",
    "national development planning",
  ],
]) {
  assert.equal(literatureRequest(text)?.subject, expected, text);
  assert.equal(readingPlan(text).names[0], expected);
  assert.equal(searchIntent(text).subject, expected);
}
for (const text of [
  "ما هي مصادر المياه في الإمارات؟",
  "مصادر الطاقة المتجددة",
  "بحث عن الخوارزمي",
  "«كتب عن النخيل»",
  "reports and magazines about archaeology",
  "احصر لي الكتب والمراجع",
  "الكتب",
])
  assert.equal(literatureRequest(text), null, text);
const info = await discover(question, "");
assert.equal(info.subject, term);
assert.ok(info.aliases.includes(english));
const pilot = await analyze(question);
assert.equal(pilot.groups.length, 1);
assert.equal(pilot.groups[0].term, term);
assert.ok(pilot.groups[0].aliases.includes(english));
assert.deepEqual(pilot.types, ["book", "report", "magazine"]);
const exact = "احصر لي الكتب التي تناقش «التخطيط الوطني الإستراتيجي»";
assert.equal(decompose(exact).exact, true);
assert.deepEqual((await analyze(exact)).groups[0].aliases, []);
const narrow = readingPlan("كتب عن تغير المناخ");
assert.equal(
  qualify({ format: "report", title: "تغير المناخ" }, narrow, "crossref"),
  null,
);
assert.ok(qualify({ type: "الكتب", title: "تغير المناخ" }, narrow, "local"));
assert.ok(
  qualify({ format: "records", title: "تغير المناخ" }, narrow, "libraryIndex"),
);
for (const text of ["كتب عن مصر", "تقارير عن مصر"]) {
  assert.equal(
    qualify(
      { format: "records", category: "خطاب", title: "كلمة وفد مصر" },
      readingPlan(text),
      "globalDocs",
    ),
    null,
  );
}
const plan = {
  ...readingPlan(question),
  names: [info.subject, ...info.aliases],
};
const engines = readingEngines(
  ["library", "globalDocs", "crossref", "libraryIndex", "fulltext"].map(
    (kind) => ({ kind }),
  ),
  plan,
  "all",
  () => false,
  null,
);
assert.ok(engines.some((e) => e.kind === "crossref" && e.lookup === english));
assert.ok(
  engines.some((e) => e.kind === "libraryIndex" && e.lookups.includes(english)),
);
assert.ok(engines.every((e) => !e.lookup.includes("احصر")));
assert.ok(qualify({ format: "report", title: english }, plan, "globalDocs"));
assert.equal(
  qualify(
    { format: "report", title: "Corporate strategic planning" },
    plan,
    "globalDocs",
  ),
  null,
);
const selected = referencesFor(term);
assert.equal(selected.length, 10);
assert.equal(new Set(selected.map((r) => r.url)).size, selected.length);
assert.ok(selected.every((r) => normalize(r)?.refs[0][1] === r.url));
assert.equal(referencesFor("التخطيط الاستراتيجي الوطني"), selected);
assert.equal(referencesFor(english), selected);
assert.ok(
  referencesFor("national development planning").length < selected.length,
);
for (const text of [
  "التخطيط الاستراتيجي للشركات",
  term + " في الإمارات",
  "التخطيط",
  "التخطيط الاستراتيجي",
  "",
])
  assert.deepEqual(referencesFor(text), []);

const root = process.env.APP_URL || "http://127.0.0.1:4190";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 840 },
    serviceWorkers: "block",
  });
  const errors = [],
    external = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(root).origin) return route.continue();
    external.push([...url.searchParams.values()].join(" "));
    return route.abort();
  });
  await page.addInitScript(() =>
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
  const q = encodeURIComponent(question);
  const refs = page
    .locator("#grid article")
    .filter({ hasText: "مرجع مختار للموضوع" });
  const open = async (path) => {
    await page.goto(root + path, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#resultScope:not(:empty)");
    assert.ok(
      (await page.locator("#resultScope").innerText()).includes(question),
    );
  };
  await open("/?q=" + q);
  await refs.first().waitFor();
  assert.equal(await refs.count(), selected.length);
  assert.ok((await page.locator("#meaning").innerText()).includes(english));
  await page.waitForSelector(".retry:enabled");
  assert.ok(external.some((x) => x.includes(english)));
  assert.ok(external.every((x) => !x.includes("احصر")));
  await open("/search.html?q=" + q + "&language=ara&from=1965&to=1970");
  await refs.first().waitFor();
  assert.deepEqual(await refs.locator("strong").allTextContents(), [
    "أسس ومبادئ التخطيط القومي",
  ]);
  await open("/search.html?q=" + q + "&scope=book");
  await refs.first().waitFor();
  assert.equal(
    await refs.count(),
    selected.filter((r) => r.format === "book").length,
  );
  external.length = 0;
  await open("/research.html#q=" + q);
  await page.waitForSelector(".readingList a");
  assert.equal(await page.locator(".readingList a").count(), selected.length);
  assert.equal(await page.locator(".readingList .match").count(), 0);
  assert.match(await page.locator("#status").innerText(), /عدد الصفحات [1-9]/);
  assert.equal(
    await page
      .locator("#digest")
      .innerText()
      .then((s) => s.includes("احصر")),
    false,
  );
  await page.click(".readingList summary");
  assert.equal(
    await page.locator(".readingList a:visible").count(),
    selected.length,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log(
    "Literature requests, scoped catalogue, selected references and page matches passed.",
  );
} finally {
  await browser.close();
}
