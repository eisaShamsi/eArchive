import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 780 },
  });
  p.setDefaultTimeout(16000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const live = process.env.LIVE;
  if (!live)
    await p.route(/^https:/, (route) => {
      const u = new URL(route.request().url());
      if (u.hostname !== "www.qdl.qa") return route.abort();
      if (u.searchParams.get("f[0]") !== "source_content_type:Manuscript")
        return route.abort();
      return route.fulfill({
        contentType: "text/html",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: '<ol id="search-results-list"><li class="search-result"><h3><a href="/en/archive/qnlhc/10667">Canon of Medicine</a></h3></li><li class="search-result"><h3><a href="https://example.org/not-qdl">untrusted</a></h3></li></ol>',
      });
    });
  const base = process.env.APP_URL || "http://localhost:4190";
  await p.goto(base + "#archives");
  await p.waitForSelector(".archiveCard");
  await p.waitForFunction(
    () => document.querySelector("#archiveCountry").options.length > 190,
  );
  assert.equal(await p.locator(".archiveCard").count(), 36);
  assert.equal(
    await p.locator(".archiveCard a").first().getAttribute("href"),
    "https://agda.ae/",
  );
  assert.equal(
    await p
      .locator(".archiveCard")
      .first()
      .locator("a")
      .last()
      .getAttribute("href"),
    "https://agda.ae/ar/archives",
  );
  await p.locator(".pinArchive").first().click();
  await p.waitForSelector("#editor");
  assert.equal(
    await p.inputValue("[name=url]"),
    "https://agda.ae/ar/archives?search={q}",
  );
  await p.click("#cancel");
  await p.click("#preferences .directoryLink[href='#archives']");
  await p.selectOption("#archiveCountry", "OM");
  assert.match(await p.locator("#archiveList").innerText(), /هيئة الوثائق/);
  await p.selectOption("#archiveCountry", "");
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 360);
  await p.fill("#archiveFilter", "بومباي");
  // Bombay also matches scholarly journals. Check the official archive and
  // make sure unrelated institutions have been filtered out.
  const bombay = p
    .locator(".archiveCard")
    .filter({ hasText: "Maharashtra State Archives" });
  assert.equal(await bombay.count(), 1);
  assert.equal(
    await bombay.getByText("فتح الموقع").getAttribute("href"),
    "https://mahaarchives.org/en/online-services/access-to-records/",
  );
  const names = await p.locator(".archiveCard h3").allTextContents();
  assert.ok(names.includes("مجلة فرع بومباي للجمعية الآسيوية الملكية"));
  assert.ok(names.includes("أعمال الجمعية الجغرافية لبومباي · 1836–1846"));
  assert.ok(!names.some((n) => n.includes("AGDA")));

  // Alternate names are local directory filters only. Hold one old
  // request while a second filter resolves, then release it out of order.
  const requests = [];
  function observe(request) {
    if (["fetch", "xhr"].includes(request.resourceType()))
      requests.push(new URL(request.url()));
  }
  p.on("request", observe);
  const filter = p.locator("#archiveFilter");
  const note = p.locator("#archiveAliases");
  const ready = () =>
    p.waitForSelector('#archiveList[aria-busy="false"]', { state: "attached" });
  await filter.fill("");
  const shard = "**/indices/name-authority/names-*.bin";
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await p.route(
    shard,
    async (route) => {
      await gate;
      await route.continue();
    },
    { times: 1 },
  );
  const old = p.waitForRequest(shard);
  await filter.fill("Peking");
  await old;
  await filter.fill("Bombay");
  await bombay.waitFor();
  release();
  const wiki = note.locator('a[href="https://www.wikidata.org/wiki/Q1156"]');
  await wiki.waitFor();
  assert.match(await note.innerText(), /مومباي|بومباي/);
  assert.equal(await bombay.count(), 1);
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 360);
  await p.selectOption("#archiveCountry", "JP");
  assert.equal(await p.locator(".archiveCard").count(), 0);
  assert.ok(await note.isHidden());
  await p.selectOption("#archiveCountry", "IN");
  await p.selectOption("#archiveMode", "integrated");
  assert.equal(await bombay.count(), 1);
  assert.equal(await wiki.count(), 1);
  await p.selectOption("#archiveMode", "countries");
  assert.equal(await bombay.count(), 0);
  await p.selectOption("#archiveMode", "all");
  await p.selectOption("#archiveCountry", "");
  for (const q of ["Bombay", "Mumbai", "मुंबई", "مومباي"]) {
    await filter.fill(q);
    await wiki.waitFor();
    assert.equal(await bombay.count(), 1);
    assert.deepEqual(
      (await p.locator(".archiveCard h3").allTextContents()).sort(),
      [...names].sort(),
      q,
    );
  }
  // Cape Town Etc is a literal hit. It should precede an earlier featured
  // entry matched through the Arabic alias, with no duplicate cards.
  await filter.fill("Cape Town");
  await note.waitFor();
  assert.match(
    await p.locator(".archiveCard h3").first().innerText(),
    /Cape Town Etc/,
  );
  assert.match(await p.innerText("#archiveList"), /جامعة كيب تاون/);
  for (const [q, source, title] of [
    [
      "京都",
      "https://www.geonames.org/1857910/",
      "Kyoto City Library of Historical Documents",
    ],
    [
      "كيوتو",
      "https://www.wikidata.org/wiki/Q34600",
      "Kyoto City Library of Historical Documents",
    ],
    [
      "Peking",
      "https://www.wikidata.org/wiki/Q956",
      "Beijing Municipal Archives",
    ],
    [
      "بكين",
      "https://www.wikidata.org/wiki/Q956",
      "Beijing Municipal Archives",
    ],
    [
      "Leningrad",
      "https://www.wikidata.org/wiki/Q656",
      "Saint-Petersburg central State archives",
    ],
    ["Ceylon", "https://www.geonames.org/1227603/", "Daily News"],
  ]) {
    await filter.fill(q);
    await note.locator(`a[href="${source}"]`).waitFor();
    assert.ok((await p.innerText("#archiveList")).includes(title), q);
    if (source.includes("geonames.org"))
      assert.ok(
        await note
          .locator('a[href="https://creativecommons.org/licenses/by/4.0/"]')
          .isVisible(),
      );
  }
  await p.fill("#archiveTerm", "documents & maps");
  const originalQuery = await p
    .locator('.archiveCard a[href*="search.html?"]')
    .first()
    .getAttribute("href");
  assert.equal(
    new URL(originalQuery, base).searchParams.get("q"),
    "documents & maps",
  );
  await filter.fill("Espagne");
  assert.match(
    await p.innerText("#archiveList"),
    /Biblioteca Nacional de España/,
  );
  await filter.fill("عمان");
  await ready();
  assert.ok(await note.isHidden());
  const before = requests.length;
  for (const q of ['"Bombay"', "«Bombay»", "Bombay | Kyoto", "Bombay مومباي"]) {
    await filter.fill(q);
    assert.equal(await p.getAttribute("#archiveList", "aria-busy"), "false");
    assert.equal(await bombay.count(), 0, q);
    assert.ok(await note.isHidden());
  }
  assert.equal(requests.length, before);
  p.off("request", observe);
  for (const url of requests) {
    assert.equal(url.origin, new URL(base).origin);
    assert.match(
      url.pathname,
      /\/indices\/(?:name-authority|world-places)\/(?:names|items|places)-\d+\.bin$/,
    );
    assert.equal(url.search, "");
  }
  await p.fill("#archiveFilter", "المكتبة البريطانية");
  await p.fill("#archiveTerm", "عمان & Muscat");
  assert.equal(
    new URL(
      await p
        .locator('.archiveCard a[href*="q="]')
        .first()
        .getAttribute("href"),
    ).searchParams.get("q"),
    "عمان & Muscat",
  );
  await p.click("#newArchive");
  await p.fill("[name=label]", "اختبار مومبايات");
  await p.fill("[name=url]", "https://example.org/");
  await p.click("#editor button:first-child");
  await p.click("#preferences .directoryLink[href='#archives']");
  await p.selectOption("#archiveMode", "custom");
  assert.equal(
    await p.locator(".archiveCard a").getAttribute("href"),
    "https://example.org/",
  );
  await filter.fill("Bombay");
  await ready();
  assert.equal(
    await p.locator(".archiveCard").count(),
    0,
    "no partial aliases",
  );
  await p.click("#archives [data-page]");
  await p.selectOption("#scope", "manuscript");
  await p.fill("#hero input", "medicine");
  await p.press("#hero input", "Enter");
  await p.waitForSelector(".retry:enabled", { timeout: 60000 });
  console.log(
    "QDL",
    await p.locator("article").filter({ hasText: "مكتبة قطر الرقمية" }).count(),
    await p.locator("#online .row").innerText(),
  );
  await p
    .locator("article")
    .filter({ hasText: "مكتبة قطر الرقمية" })
    .first()
    .locator(".item")
    .click();
  assert.match(
    await p.locator("dialog a").first().getAttribute("href"),
    /^https:\/\/www.qdl.qa\/en\//,
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
