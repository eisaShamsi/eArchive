import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { measure, baseline } from "./activity.js";
import { completionLabel, pace } from "./pace.js";
assert.equal(completionLabel((96071 / 96072) * 100), ">99.99%");
assert.equal(completionLabel(100), "100%");
assert.equal(completionLabel(99.6386), "99.64%");
assert.equal(completionLabel(0.001), "<0.01%");
assert.equal(completionLabel(0), "0%");
assert.equal(
  pace({ kind: "subset", scanFinished: true, total: 96072, count: 96071 }).eta,
  "انتهى المسح",
);
const through = 10 * 86400;
const result = measure(
  {
    through,
    batches: [
      [through - 2 * 86400, { IA: 5 }],
      [through - 86400, { BL: 10 }],
      [through - 86399, { IA: 11 }],
      [through, { BL: 4 }],
    ],
  },
  through - 2 * 86400 - 1,
);
assert.deepEqual(result.totals.slice(0, 3), [15, 10, 5]);
assert.equal(result.complete, 2);
assert.throws(() => measure({ through, batches: [[through, { BL: -1 }]] }));
const firstDay = measure({
  through: baseline + 3600,
  batches: [
    [baseline - 10, { BL: 90 }],
    [baseline, { IA: 10 }],
    [baseline + 1, { BL: 5 }],
  ],
});
assert.equal(firstDay.totals[0], 5);
assert.equal(firstDay.excluded, 100);
assert.equal(firstDay.complete, 0);
assert.equal(firstDay.current.has("IA"), false);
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
  assert.match(await p.innerText("#activity"), /أول لقطة للعدّاد/);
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
