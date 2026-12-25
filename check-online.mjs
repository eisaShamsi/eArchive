import { defaults } from "./sources.js";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 820 },
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const title = "ExampleZq98 <b>Book</b>";
  const google = {
    items: [
      {
        volumeInfo: {
          title,
          authors: ["Writer"],
          infoLink: "https://books.google.com/example",
          industryIdentifiers: [
            { type: "ISBN_13", identifier: "9780000000001" },
          ],
        },
        saleInfo: {
          isEbook: true,
          retailPrice: { amount: 6, currencyCode: "USD" },
        },
      },
    ],
  };
  const apple = {
    results: [
      {
        trackName: title,
        artistName: "Writer",
        trackViewUrl: "https://books.apple.com/example",
        price: 8,
        currency: "USD",
      },
    ],
  };
  const custom = {
    results: [
      {
        title,
        author: "Writer",
        format: "ebook",
        url: "https://example.org/book",
        price: 4,
        currency: "AED",
      },
    ],
  };
  await page.route(/^https:/, (route) => {
    const host = new URL(route.request().url()).hostname;
    const json = {
      "www.googleapis.com": google,
      "itunes.apple.com": apple,
      "example.org": custom,
      "raw.githubusercontent.com": {},
    }[host];
    return json
      ? route.fulfill({
          body: JSON.stringify(json),
          contentType: "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
        })
      : route.abort();
  });
  await page.goto(process.env.APP_URL || "http://localhost:3000");
  await page.click("#settings");
  assert.equal(await page.inputValue("#currency"), "AED");
  assert.match(
    await page.locator("#currency option:checked").textContent(),
    /\u20c3/,
  );
  assert.match(
    await page.locator("#currency option[value=SAR]").textContent(),
    /\u20c1/,
  );
  assert.ok(
    await page.evaluate(
      async () =>
        (await document.fonts.load('16px "Archive Currency"', "\u20c3\u20c1"))
          .length > 0,
    ),
  );
  for (const [code, sign] of Object.entries({
    OMR: "\u20c4",
    BHD: "د.ب.",
    KWD: "د.ك.",
    QAR: "ر.ق.",
  })) {
    assert.ok(
      (
        await page.locator("#currency option[value=" + code + "]").textContent()
      ).includes(sign),
    );
  }
  await page.selectOption("#currency", "USD");
  await page.selectOption("#font", "system");
  await page.selectOption("#theme", "night");
  await page.click("#add");
  await page.fill("[name=label]", "Test");
  await page.selectOption("[name=kind]", "json");
  await page.fill("[name=url]", "https://example.org/search?q={q}");
  await page.click("#editor button:first-child");
  await page.click(`[data-edit="${defaults.length}"]`);
  await page.fill("[name=label]", "Bookstore");
  await page.click("#editor button:first-child");
  await page.reload();
  assert.equal(await page.inputValue("#currency"), "USD");
  assert.equal(await page.inputValue("#theme"), "night");
  assert.equal(await page.inputValue("#font"), "system");
  assert.equal(await page.locator(".engine").count(), defaults.length + 1);
  await page.click("#back");
  await page.fill("#hero input", "ExampleZq98");
  await page.press("#hero input", "Enter");
  await page.getByText(/نتائج الإنترنت/).waitFor({ timeout: 20000 });
  assert.equal(await page.locator("article").count(), 1);
  assert.equal(await page.locator("article strong").textContent(), title);
  await page.click(".item");
  assert.deepEqual(await page.locator("dialog a b").allTextContents(), [
    "$ 1.09",
    "$ 6",
    "$ 8",
  ]);
  assert.equal(await page.locator("dialog a small").count(), 1);
  await page.click("dialog .save");
  await page.reload();
  await page.click("#saved");
  assert.equal(await page.locator("article strong").textContent(), title);
  await page.click("#settings");
  page.on("dialog", (d) => d.accept());
  await page.click(`[data-del="${defaults.length}"]`);
  assert.equal(await page.locator(".engine").count(), defaults.length);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#download"),
  ]);
  await page.setInputFiles("#file", await file.path());
  await page.waitForFunction(
    (size) =>
      document.querySelectorAll(".engine input:checked").length === 0 &&
      document.querySelectorAll(".engine").length === size,
    defaults.length,
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
