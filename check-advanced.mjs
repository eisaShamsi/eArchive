import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { matches } from "./advanced.js";
import { keyFor } from "./search-history.js";
import { endpoint } from "./research.js";
assert.ok(
  matches(
    { dateRange: "21 يوليو 1903 - 12 نوفمبر 1904", language: "Arabic" },
    { language: "ara", from: "1904", to: "1904" },
  ),
);
assert.ok(!matches({ dateRange: "1960 - 1961" }, { to: "1959" }));
for (const [language, name] of Object.entries({
  dut: "Dutch",
  pol: "Polish",
  vie: "Vietnamese",
  tam: "Tamil",
  ind: "Indonesian",
  heb: "Hebrew",
})) {
  assert.ok(matches({ language: name }, { language }));
  assert.ok(!matches({ language: "English" }, { language }));
}
assert.notEqual(
  keyFor({ q: "x", language: "ara", scope: "all" }),
  keyFor({ q: "x", language: "eng", scope: "all" }),
);
assert.match(
  new URL(
    endpoint("archive", "India", "India", {
      scope: "records",
      page: 1,
      language: "eng",
      from: "1800",
      to: "1900",
    }),
  ).searchParams.get("q"),
  /year:\[1800 TO 1900\] AND language:eng/,
);
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 360, height: 800 },
    serviceWorkers: "block",
  });
  p.setDefaultTimeout(60000);
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  const url = process.env.APP_URL || "http://localhost:4190";
  if (!process.env.LIVE) await p.route(/^https:/, (r) => r.abort());
  await p.goto(url + "#indexing");
  await p.waitForSelector("#indexing tbody tr");
  await p.waitForSelector("#reloadIndex:enabled");
  console.log(await p.innerText("#metrics"), await p.innerText("#freshness"));
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 360);
  await p.fill("#indexQuery", "المكتبة البريطانية");
  assert.match(await p.innerText("#indexing tbody"), /2,431,178/);
  await p.fill("#indexQuery", "مكغيل");
  assert.match(await p.innerText("#indexing tbody"), /100%/);
  await p.fill("#indexQuery", "");
  await p.selectOption("#indexMode", "link");
  // External links have no completion percentage. The daily meter stays visible.
  assert.equal(await p.locator("#indexing tbody progress").count(), 0);
  assert.equal(await p.locator("#activity progress").count(), 1);
  await p.setViewportSize({ width: 1280, height: 850 });
  await p.click("#indexing [data-page]");
  await p.selectOption("#scope", "records");
  await p.selectOption("#language", "ger");
  await p.fill("#hero input", "Schiel");
  await p.click("#toggleAdvanced");
  await p.fill("#from", "١٩٠٣");
  await p.fill("#to", "١٩٠٢");
  await p.click("#advanced .primaryAction");
  assert.match(await p.innerText("#filterError"), /البداية/);
  await p.fill("#from", "١٩٠٢");
  await p.fill("#author", "Schiel");
  await p.click("#advanced .primaryAction");
  await p.waitForSelector(
    '.recordLink[href="https://archive.org/details/23jahresturmunds00schi_0"]',
  );
  console.log(await p.innerText(".conditions"));
  if (!process.env.LIVE) {
    await p.waitForSelector(".retry:enabled");
    await p.click("#remember");
    await p.waitForSelector("#remember:text('حفظ التغييرات')");
    await p.click("#saved");
    await p.click(".openSearch");
    assert.equal(await p.inputValue("#from"), "1902");
    assert.equal(await p.inputValue("#language"), "ger");
    await p.click("#clearAdvanced");
    assert.equal(await p.inputValue("#from"), "");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
