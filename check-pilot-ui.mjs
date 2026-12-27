import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const host = process.env.APP_URL || "http://127.0.0.1:4190";
const url = host + "/research.html";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const errors = [];
let p;
try {
  p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 1280, height: 950 },
  });
  p.setDefaultTimeout(45000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (
      m.type() === "error" &&
      /Content Security Policy|violates/i.test(m.text())
    )
      errors.push(m.text());
  });
  await p.route("**/*", (r) => {
    const uri = new URL(r.request().url());
    if (uri.origin !== new URL(host).origin || uri.searchParams.has("q")) {
      errors.push(uri.href);
      return r.abort();
    }
    return r.continue();
  });
  const capture = async (label) => {
    if (process.env.CAPTURE)
      await p.screenshot({ path: process.env.CAPTURE + "/" + label + ".png" });
  };
  const ready = async () => {
    await p.waitForFunction(
      () =>
        document.querySelector("#status")?.textContent ||
        document.querySelector("#feedback")?.textContent.includes("تعذّر"),
    );
    console.log(await p.innerText("#status"), await p.innerText("#feedback"));
    assert.equal(await p.innerText("#feedback"), "");
  };
  const search = async (q) => {
    await p.fill("#query", q);
    await p.click("#question button");
    await ready();
  };
  const fits = async (width) => {
    await p.setViewportSize({ width, height: 840 });
    await p.evaluate(() => document.fonts.ready);
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
  };
  await p.goto(url);
  await p.locator("#counts b").first().waitFor();
  assert.match(await p.innerText("#counts"), /100,000/);
  await capture("welcome");
  await p.click('[data-query^="صحف"]');
  await ready();
  await capture("result");
  const first = p.locator("article").first();
  const expected = "https://archive.org/details/NPCM19320226/page/n8/mode/1up";
  assert.equal(await p.locator("article").count(), 2);
  assert.equal(
    await first.locator(".actions a").first().getAttribute("href"),
    expected,
  );
  assert.match(await first.innerText(), /Beyrouth.*Stamboul/);
  assert.equal(await p.inputValue("#from"), "1925");
  assert.equal(await p.inputValue("#to"), "1935");
  assert.deepEqual(
    await p
      .locator("#types :checked")
      .evaluateAll((es) => es.map((e) => e.value)),
    ["newspaper"],
  );
  const download = async (control) => {
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      control.click(),
    ]);
    return readFile(await file.path(), "utf8");
  };
  assert.ok(
    (await download(first.locator("[data-ris]").first())).includes(
      "UR  - " + expected,
    ),
  );
  const json = JSON.parse(await download(p.locator("#save")));
  assert.equal(json.items[0].pages[0].url, expected);
  assert.equal(json.plan.groups.length, 2);
  assert.equal(new URL(p.url()).hash, "");
  await p.fill("#within", "NPCM19320226");
  await p.click(".apply");
  await ready();
  assert.equal(await p.locator("article").count(), 1);
  assert.equal(
    await first.locator(".actions a").first().getAttribute("href"),
    expected,
  );
  await p.fill("#within", "");
  await p.fill("#from", "١٩٣٣");
  await p.click(".apply");
  await ready();
  assert.equal(await p.locator("article").count(), 0);
  assert.match(await p.innerText("#results"), /لم نجد/);
  await p.click("#reset");
  await ready();
  assert.equal(await p.locator("article").count(), 2);
  await search("ابن سينا في المراجع الطبية الإنجليزية عام 1819");
  assert.equal(
    await first.locator(".actions a").first().getAttribute("href"),
    "https://archive.org/details/b21963599/page/n84/mode/1up",
  );
  await p.locator(".group textarea").first().fill("");
  await p.click(".apply");
  await ready();
  assert.equal(await p.locator("article").count(), 0);
  await fits(390);
  await search("خور المدفق");
  await capture("mobile");
  assert.match(await p.innerText("#results"), /ملحق وثائق الخليج/);
  assert.equal(await p.locator("article").count(), 10);
  await first.locator("summary").click();
  await p
    .locator('a[href*="vdc_100025675356.0x00008b"]')
    .first()
    .waitFor({ state: "attached" });
  await fits(320);
  await p.click("#expand");
  await fits(320);
  await search("عمان");
  assert.match(await p.innerText("#notes"), /سلطنة/);
  await fits(320);
  await p.route("**/indices/pilot/*.bin", (r) => r.abort());
  await p.goto(url + "#q=" + encodeURIComponent("صحف بيروت"));
  await p.reload();
  await p.waitForFunction(() =>
    document.querySelector("#feedback")?.textContent.includes("تعذّر"),
  );
  assert.match(await p.innerText("#status"), /غير متاحة/);
  assert.ok(await p.isDisabled("#save"));
  assert.deepEqual(errors, []);
  console.log("Research pilot UI passed.");
} catch (err) {
  console.error(errors);
  if (p) console.error((await p.innerText("body")).slice(0, 1300));
  throw err;
} finally {
  await browser.close();
}
