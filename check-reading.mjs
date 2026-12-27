import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readingPlan, readingEngines, qualify } from "./reading.js";
const plan = {
  mode: "topic",
  names: ["printing press"],
  focus: ["history"],
  phrases: ["history of the printing press"],
};
const phrase = plan.phrases[0];
const ranks = [
  { title: phrase },
  { title: "A short " + phrase },
  { alternate: phrase },
  { excerpt: phrase },
  { summary: phrase },
].map((b) => qualify(b, plan, "crossref").readingRank);
assert.deepEqual(ranks, [0, 1, 2, 3, 5]);
const research = { mode: "topic", names: ["تغير المناخ"], focus: ["الزراعة"] };
assert.ok(
  qualify({ summary: "أثر تغير المناخ على الزراعة" }, research, "crossref"),
);
assert.equal(
  qualify(
    { summary: "تغير المناخ " + "كلمة ".repeat(90) + "الزراعة" },
    research,
    "crossref",
  ),
  null,
);
const gulf = readingPlan("عروبة بحر الخليج");
assert.ok(gulf.preset);
assert.equal(
  qualify({ format: "book", title: "تاريخ الخليج العربي" }, gulf, "archive"),
  null,
);
assert.equal(
  qualify(
    {
      format: "journal",
      title: "Persian Gulf War and American national identity",
    },
    gulf,
    "crossref",
  ),
  null,
);
assert.ok(
  qualify(
    { format: "journal", title: "Persian Gulf naming dispute" },
    gulf,
    "crossref",
  ),
);
assert.equal(
  qualify(
    { title: "قلعة بهلا", summary: "عمان" },
    readingPlan("قلعة بهلا", { within: "body" }),
    "crossref",
  ),
  null,
);
assert.ok(
  qualify(
    { summary: "The history of the Persian Gulf and Arab identity" },
    readingPlan("الخليج", {
      within: "summary",
      synonyms: "Persian Gulf",
      focus: "Arab identity",
    }),
    "crossref",
  ),
);
const geographic = readingPlan("كيوتو", {
  within: "topic",
  synonyms: "京都 | Kyoto | Kioto | 京師 | Киото | 교토",
});
const indexed = [
  "international",
  "holdings",
  "community",
  "globalDocs",
  "agda",
  "british",
  "guides",
  "libraryIndex",
  "fulltext",
  "lawText",
];
const remote = ["gulfText", "qdl"];
const channels = readingEngines(
  [...indexed, ...remote].map((kind) => ({ kind })),
  geographic,
  "all",
  () => false,
);
for (const kind of indexed) {
  const matches = channels.filter((e) => e.kind === kind);
  assert.equal(matches.length, 1);
  assert.deepEqual(matches[0].lookups, geographic.names);
}
for (const kind of remote)
  assert.deepEqual(
    channels.filter((e) => e.kind === kind).map((e) => e.lookup),
    geographic.names.slice(0, 3),
  );
assert.ok(qualify({ title: "近代京都の歴史" }, geographic, "crossref"));
assert.equal(qualify({ title: "Kyotography" }, geographic, "crossref"), null);
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 820 },
  });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  const base = process.env.APP_URL || "http://localhost:4242";
  if (!process.env.LIVE) await p.route(/^https:/, (r) => r.abort());
  await p.goto(
    base +
      "/search.html?q=" +
      encodeURIComponent("عروبة بحر الخليج") +
      "&within=literature",
    { waitUntil: "domcontentloaded" },
  );
  p.setDefaultTimeout(55000);
  await p.waitForSelector(".retry:enabled");
  const grid = p.locator("#grid");
  const titles = await grid.locator("article strong").allTextContents();
  console.log(titles.length, titles.slice(0, 6));
  const matches = grid.locator('a[href*="2000_20250917/page/n7/"]');
  assert.ok(await matches.count());
  assert.ok(
    await grid.locator('a[href*="20230723_20230723_1551/page/n12/"]').count(),
  );
  assert.ok(await grid.locator('a[href*="10.1093/cjcl/cxae010"]').count());
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
  await p.selectOption("#scope", "book");
  await p.selectOption("#within", "body");
  await p.press("#hero input", "Enter");
  await p.waitForSelector(".retry:enabled");
  assert.ok(await matches.count());
  assert.equal(
    await grid
      .locator('a[href*="10.1093/"],a[href*="20230723_20230723_1551"]')
      .count(),
    0,
  );
  await p.click("#remember");
  await p.waitForSelector('#remember:text("حفظ التغييرات")');
  await p.click("#saved");
  await p.click(".openSearch");
  assert.equal(await p.inputValue("#within"), "body");
  assert.ok(await matches.count());
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
