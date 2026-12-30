import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const root = process.env.APP_URL || "http://127.0.0.1:4190";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 840 },
  });
  p.setDefaultTimeout(60000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (route) =>
    new URL(route.request().url()).origin === new URL(root).origin
      ? route.continue()
      : route.abort(),
  );
  await p.goto(root + "/#about", { waitUntil: "domcontentloaded" });
  const info = await p.evaluate(
    async () => await (await fetch("./version.json")).json(),
  );
  const label = await p.getAttribute(".buildLabel", "title");
  await p.click(".buildLabel summary");
  const visible = await p.innerText(".buildLabel");
  for (const s of [info.version, info.build, info.builtAt.slice(0, 10)])
    assert(visible.includes(s));
  assert.equal(
    await p.getAttribute(".buildLabel time", "datetime"),
    info.builtAt,
  );
  assert(
    label.includes(info.build) &&
      label.includes(info.version) &&
      label.includes(info.builtAt),
  );
  console.log(label);
  await p.click("#close");
  await p.click("#settings");
  const box = p.locator("#sourcePreview");
  assert(await box.isChecked());
  await box.uncheck();
  await p.reload();
  await box.waitFor();
  assert(!(await box.isChecked()));
  const pilot = root + "/research.html#q=" + encodeURIComponent("خور المدفق");
  await p.goto(pilot);
  await p.locator(".seePositions").first().waitFor();
  assert.equal(await p.locator("#appVersion").textContent(), label);
  const card = p.locator("article").filter({ hasText: "IOR/R/15/4/3" }).first();
  await card.locator(".match").first().click();
  assert.equal(await p.locator(".positionView").count(), 0);
  assert.equal(await p.locator("body.clickToPreview").count(), 0);
  await card.locator(".seePositions").first().click();
  await p.waitForSelector(".pvCurrent");
  await p.click("#pvClose");
  await p.goto(root + "/#settings");
  await box.check();
  await p.goto(pilot);
  await card.locator(".resultTitle").click();
  await p.waitForSelector("#pvInk:not([hidden]) .pvCurrent");
  assert.equal(await p.locator(".positionView").count(), 1);
  await p.click("#pvClose");
  assert.deepEqual(errors, []);
  console.log(
    "Release label and source preference passed across both search pages",
  );
} finally {
  await browser.close();
}
