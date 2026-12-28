import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 850 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  if (!process.env.LIVE) await p.route(/^https:/, (r) => r.abort());
  await p.goto(process.env.APP_URL || "http://localhost:4190");
  await p.waitForSelector("#discover button");
  await p.evaluate(async () => {
    await document.fonts.ready;
    for (const weight of [300, 400, 500, 700]) {
      const faces = await document.fonts.load(
        weight + " 20px Dubai",
        "أرشيف عيسى",
      );
      if (!faces.length || faces[0].status !== "loaded")
        throw Error("Dubai " + weight);
    }
    for (const selector of [
      "body",
      "#brand",
      "h1",
      "#searchForm input",
      "#scope",
    ]) {
      // The preceding currency face covers only three currency symbols.
      const family = getComputedStyle(
        document.querySelector(selector),
      ).fontFamily.replace(/^"?Archive Currency"?,\s*/, "");
      if (!family.startsWith("Dubai")) throw Error(selector);
    }
    await document.querySelector(".hero img").decode();
    const img = new Image();
    img.src = getComputedStyle(
      document.querySelector(".domains span"),
    ).backgroundImage.slice(5, -2);
    await img.decode();
  });
  const guide = "https://github.com/eisaShamsi/eArchive/blob/main/docs/guide.";
  assert.equal(
    await p
      .getByRole("link", { name: "دليل المستخدم", exact: true })
      .getAttribute("href"),
    guide + "ar.md",
  );
  await p.click("#about");
  assert.deepEqual(
    await p
      .locator('dialog .about a[href*="/docs/guide."]')
      .evaluateAll((links) => links.map((link) => link.href)),
    [guide + "ar.md", guide + "en.md"],
  );
  await p.click("#close");
  assert.equal(await p.locator(".domains button").count(), 6);
  await p.click("#showDomains");
  const extra = p.locator("#extraDomains button");
  assert.equal(
    await extra.count(),
    (await p.locator("#scope option").count()) - 6,
  );
  assert.equal(
    await extra.locator('svg[aria-hidden="true"]').count(),
    await extra.count(),
  );
  assert.ok(
    await extra.evaluateAll((buttons) =>
      buttons.every((b) => b.clientWidth >= b.scrollWidth),
    ),
  );

  for (const kind of [
    "manuscript",
    "records",
    "report",
    "translations",
    "book",
    "all",
  ]) {
    await p.click('[data-domain="' + kind + '"]');
    assert.equal(await p.inputValue("#scope"), kind);
    assert.ok(
      await p
        .locator("#searchForm input[type=search]")
        .evaluate((x) => document.activeElement === x),
    );
  }
  await p.selectOption("#scope", "manuscript");
  assert.equal(
    await p.getAttribute("[data-domain=manuscript]", "aria-pressed"),
    "true",
  );
  await p.click('nav a[href="#archives"]');
  await p.waitForSelector("#archives");
  await p.click('nav a[href="#indexing"]');
  await p.waitForSelector("#indexing");
  await p.click('nav [data-page="الرئيسة"]');
  await p.waitForSelector("#journeys");
  await p.click("#journeys a:first-child");
  await p.waitForSelector(".recordLink");
  const href = await p.locator(".recordLink").first().getAttribute("href");
  assert.match(href, /gadebate.un.org.*united-arab-emirates/);
  assert.equal(await p.locator("#discover").isVisible(), false);
  assert.deepEqual(errors, []);
  console.log("Search scopes, navigation, illustrations, UAE records", href);
} finally {
  await browser.close();
}
