import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { matchingRanges, rangeMatcher } from "./position-links.js";
import { textSource } from "./reader-links.js";

assert.deepEqual(
  [...rangeMatcher(["البحرين"], "phrase")("والبحرين، بالبحرين")],
  [],
);
assert.equal([...rangeMatcher(["البحرين"])("والبحرين، بالبحرين")].length, 2);
function excerpts(text, labels) {
  return matchingRanges(text, labels).map(({ start, end }) =>
    text.slice(start, end),
  );
}
assert.deepEqual(
  excerpts("🗂 وَآل بُو شَامِس في السجل. لآل بو شامس، وآل سعيد", ["آل بو شامس"]),
  ["آل بُو شَامِس", "آل بو شامس"],
);
assert.deepEqual(
  excerpts("الــتَّخطيط في تُونس وبيروت ولندن", [
    "التخطيط",
    "تونس",
    "بيروت",
    "لندن",
  ]),
  ["الــتَّخطيط", "تُونس", "بيروت", "لندن"],
);
assert.deepEqual(
  excerpts("للإمارات، فالعراق، وباقي الدول", ["الإمارات", "العراق"]),
  ["للإمارات", "العراق"],
);
assert.deepEqual(excerpts("موطن، لوطن، وطن", ["وطن"]), ["وطن"]);
assert.deepEqual(
  excerpts("本中國人、中 國。中，國 東京の港", ["中國", "東京"]),
  ["中國", "中 國", "東京"],
);
assert.deepEqual(excerpts("🇦🇪 Dubai Dubaians preDubai Dubaï", ["dubai"]), [
  "Dubai",
  "Dubaï",
]);
assert.deepEqual(
  excerpts("Āl-Bū Shā-\r\nmis, Al Bu Sha\u00admis.", ["al bu shamis", "Al Bu"]),
  ["Āl-Bū Shā-\r\nmis", "Al Bu Sha\u00admis"],
);
assert.deepEqual(
  excerpts("New York, New York City. New\n\nYork. New\fYork.", [
    "New York",
    "New York City",
  ]),
  ["New York", "New York City"],
);
assert.deepEqual(
  excerpts("National\nstrategic planning and strategic national planning", [
    "national strategic planning",
  ]),
  ["National\nstrategic planning"],
);
assert.deepEqual(
  excerpts("Dubai Dubai Pearl", ["Dubai Dubai", "Dubai Pearl"]),
  ["Dubai Dubai"],
);
assert.deepEqual(matchingRanges("Dubai", ["Dubai"], 0), []);
assert.equal(matchingRanges("A ".repeat(3100), ["A"]).length, 3000);
assert.equal([...rangeMatcher(["A"])("A ".repeat(3100))].length, 3100);
console.log(
  "Source offsets, Arabic clitics, diacritics, CJK, line wraps, overlaps and boundaries passed",
);

if (process.env.APP_URL) {
  const root = process.env.APP_URL;
  const query = "eArchiveFixture",
    doc = "https://agda.ae/ar/archives/TNA/FO/371/123456";
  const source = textSource(doc);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({
      serviceWorkers: "block",
      viewport: { width: 320, height: 720 },
    });
    const errors = [],
      headers = { "access-control-allow-origin": "*" };
    let fetched = 0;
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(root).origin) return route.continue();
      if (url.hostname === "index.example.org")
        return route.fulfill({
          headers,
          json: { results: [{ title: query, format: "records", url: doc }] },
        });
      if (url.href === source.api) {
        fetched++;
        return route.fulfill({
          headers,
          json: {
            data: {
              isPublished: true,
              pieceId: source.id,
              language: "ar",
              documentType: "file",
              pages: [
                {
                  pageNumber: 1,
                  ocrToShow: (query + " ").repeat(3001) + "آل بو",
                },
                { pageNumber: 4, ocrToShow: "شامس" },
                {
                  pageNumber: 8,
                  ocrToShow: "<b> " + query + " </b> آل بُو شَامِس",
                },
              ],
            },
          },
        });
      }
      return route.abort();
    });
    await page.addInitScript(() =>
      localStorage.setItem(
        "ear-settings",
        JSON.stringify({
          revision: 16,
          sourcePreview: true,
          theme: "classic",
          font: "default",
          engines: [
            {
              name: "Test",
              kind: "json",
              url: "https://index.example.org/search?q={q}",
              enabled: true,
            },
          ],
        }),
      ),
    );
    await page.goto(root + "/search.html?q=" + query, {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("article")
      .filter({ hasText: query })
      .first()
      .locator(".item")
      .click();
    const panel = page.locator("dialog .sourcePreview");
    await panel.locator(".readVolume").click();
    const reader = panel.locator(".ocrVolume");
    const current = reader.locator("mark[aria-current]");
    await current.waitFor();
    assert.match(await reader.locator(".ocrStatus").innerText(), /1 من 3002/);
    assert.equal(await reader.locator("mark").count(), 1024);
    const jump = reader.locator(".ocrJump input");
    await jump.fill("3001");
    await jump.press("Enter");
    assert.match(
      await reader.locator(".ocrStatus").innerText(),
      /3001 من 3002/,
    );
    await reader.locator(".hitNext").click();
    assert.equal(
      await reader.locator(".ocrOriginal").getAttribute("href"),
      doc + "?page=8",
    );
    assert.equal(await reader.locator("b").count(), 0);
    await reader.locator(".hlTools summary").click();
    const term = reader.locator(".hlTerm");
    await term.fill("آل بو شامس");
    await term.press("Enter");
    assert.equal(await current.innerText(), "آل بُو شَامِس");
    assert.equal(
      await reader.locator(".ocrStatus").innerText(),
      "الموضع 1 من 1",
    );
    await reader.locator(".hlMode").selectOption("words");
    assert.match(await reader.locator(".ocrStatus").innerText(), /من 6/);
    await reader.locator(".hlSingle").check();
    assert.equal(
      await reader
        .locator("mark:not([aria-current])")
        .first()
        .evaluate((e) => getComputedStyle(e).backgroundColor),
      "rgba(0, 0, 0, 0)",
    );
    await reader.locator(".hlReset").click();
    assert.equal(await current.innerText(), query);
    assert.equal(await page.locator("mark:not(.ocrPaper mark)").count(), 0);
    assert.equal(fetched, 1);
    assert(
      await page
        .locator("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    assert.deepEqual(errors, []);
    console.log(
      "Page isolation, navigation past the 3,000th occurrence, local changes, reset and mobile width passed",
    );
  } finally {
    await browser.close();
  }
}
