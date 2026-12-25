import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { measure } from "./activity.js";
const through = 10 * 86400;
const result = measure({
  through,
  batches: [
    [through - 2 * 86400, { IA: 5 }],
    [through - 86400, { BL: 10 }],
    [through - 86399, { IA: 11 }],
    [through, { BL: 4 }],
  ],
});
assert.deepEqual(result.totals.slice(0, 3), [15, 10, 5]);
assert.equal(result.complete, 2);
assert.throws(() => measure({ through, batches: [[through, { BL: -1 }]] }));
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({
    viewport: { width: 360, height: 780 },
    serviceWorkers: "block",
  });
  const base = process.env.APP_URL || "http://localhost:4242";
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  if (!process.env.LIVE)
    await p.route("**/*", (r) =>
      new URL(r.request().url()).origin === new URL(base).origin
        ? r.continue()
        : r.abort(),
    );
  await p.goto(base + "/#indexing", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#activity progress", { timeout: 35000 });
  console.log(await p.innerText("#activity"));
  assert.ok(
    (await p.locator("#activity .activityValue bdi").innerText()).length,
  );
  await p.click("#activity summary");
  assert.ok((await p.locator("#activity li").count()) > 0);
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 360);
  await p.goto(base + "/#archives");
  await p.waitForSelector("#archiveTerm");
  assert.equal(
    await p.getAttribute("#archiveTerm", "placeholder"),
    "الشارقة أو الشارجة أو Sharjah أو Sharga",
  );
  for (const w of [360, 1024, 1440]) {
    await p.setViewportSize({ width: w, height: 780 });
    console.log(
      w,
      await p.locator("#archiveTerm").evaluate((el) => {
        const style = getComputedStyle(el, "::placeholder"),
          c = document.createElement("canvas").getContext("2d");
        c.font = style.fontSize + " " + style.fontFamily;
        return [el.clientWidth - 20, c.measureText(el.placeholder).width];
      }),
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
