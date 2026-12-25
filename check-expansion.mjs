import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({ serviceWorkers: "block" });
  p.setDefaultTimeout(50000);
  const url = new URL(
    "search.html",
    (process.env.APP_URL || "http://localhost:4190").replace(/\/?$/, "/"),
  );
  for (const [scope, archives, q, expected] of [
    [
      "manuscript",
      "arabicmanuscriptsbyu,mss-muslim-world,muslim-world-manuscripts",
      "القرآن",
      "https://archive.org/details/",
    ],
    [
      "records",
      "bombay",
      "بغداد",
      "https://archive.org/details/india.history.resource.",
    ],
    ["records", "blIndex", "مسقط", "https://searcharchives.bl.uk/catalog/"],
  ]) {
    url.search = new URLSearchParams({ scope, archives, q });
    await p.goto(url.href, { waitUntil: "domcontentloaded" });
    await p.waitForSelector(".retry:enabled");
    const refs = await p
      .locator(".recordLink")
      .evaluateAll((a) => a.map((x) => x.href));
    console.log(
      q,
      refs.length,
      refs.slice(0, 2),
      (await p.locator(".federationBar li").allTextContents())
        .join(" ")
        .slice(0, 240),
    );
    if (q === "القرآن") assert.ok(refs.length > 2);
    if (archives === "bombay")
      assert.ok(refs.some((ref) => ref.includes("/page/n")));
    assert.ok(refs.some((ref) => ref.startsWith(expected)));
  }
} finally {
  await browser.close();
}
