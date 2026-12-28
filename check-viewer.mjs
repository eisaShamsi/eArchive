import assert from "node:assert/strict";
import { textSource } from "./reader-links.js";
import { chromium } from "playwright-core";
const host = process.env.APP_URL || "http://127.0.0.1:4190";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 1280, height: 960 },
});
p.setDefaultTimeout(60000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("requestfailed", (r) =>
  console.log(r.url().slice(0, 125), r.failure()?.errorText),
);
p.on("console", (e) => {
  if (
    /Content Security Policy/i.test(e.text()) &&
    !/static.cloudflareinsights.com/.test(e.text())
  )
    errors.push(e.text());
});
const go = async (q) => {
  await p.goto(host + "/research.html#q=" + encodeURIComponent(q));
  await p.locator(".seePositions").first().waitFor();
};
const open = async (id) => {
  const a = p.locator('.actions a[href*="' + id + '"]').first();
  if (!(await a.isVisible())) {
    for (const s of await p.locator("article summary").all()) await s.click();
  }
  await a.locator("..").locator(".seePositions").click();
};
const photo = async (name) => {
  await p.locator("#pvInk:not([hidden]) .pvCurrent").waitFor();
  console.log(
    name,
    await p.innerText("#pvTitlePage"),
    await p.innerText("#pvStats"),
    await p.innerText("#pvCaption"),
  );
  if (process.env.CAPTURE)
    await p.screenshot({ path: process.env.CAPTURE + "/" + name + ".png" });
};
try {
  await go("خور المدفق");
  await open("vdc_100025675356.0x00008b");
  await photo("madfaq");
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    p.click("#pvDownloadPage"),
  ]);
  assert.match(download.suggestedFilename(), /138.jpg$/);
  assert.equal(await download.failure(), null);
  assert.match(
    await p.getAttribute(".pvFoot #pvOriginal", "href"),
    /0x00008b$/,
  );
  assert.match(await p.innerText("#pvTitlePage"), /138/);
  assert.equal(await p.locator("#pvInk .pvMark").count(), 2);
  await p.fill("#pvJump", "4");
  await p.press("#pvJump", "Enter");
  assert.equal(await p.innerText("#pvCursor"), "4 / 5");
  await p.fill("#pvJump", "9");
  await p.press("#pvJump", "Enter");
  assert.equal(await p.inputValue("#pvJump"), "4");
  await p.click("#pvPrev");
  await p.click("#pvFit");
  await p.click("#pvDraw");
  await p.locator("#pvSheet").scrollIntoViewIfNeeded();
  const b = await p.locator("#pvCurrent, .pvCurrent").boundingBox();
  await p.mouse.move(b.x - 2, b.y - 2);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width + 2, b.y + b.height + 2, { steps: 5 });
  await p.mouse.up();
  await p.waitForFunction(
    () => document.getElementById("pvCursor").textContent === "1 / 1",
  );
  await p.click("#pvClear");
  await p.waitForFunction(
    () => document.getElementById("pvCursor").textContent === "1 / 2",
  );
  await p.click("#pvNext");
  assert.equal(await p.innerText("#pvCursor"), "2 / 2");
  await p.click("#pvToggle");
  assert.equal(await p.locator(".pvMark").count(), 0);
  await p.click("#pvToggle");
  await p.fill("#pvQuery", "Madfaq");
  await p.press("#pvQuery", "Enter");
  await p.waitForFunction(
    () => document.getElementById("pvNames").textContent === "Madfaq",
  );
  assert.equal(await p.innerText("#pvScope strong"), "Madfaq");
  assert.equal(await p.locator("mark").count(), 0);
  await p.setViewportSize({ width: 360, height: 780 });
  await p.click("#pvFocus");
  assert(
    await p
      .locator(".positionView")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await photo("madfaq-mobile");
  // The research page has its own CSP. Verify the reader can request the
  // exact public page, without disclosing the query, even if no scan follows.
  const qdlPage =
    "https://www.qdl.qa/en/archive/81055/vdc_100025675356.0x00008b";
  let requested = false;
  await p.route(qdlPage, (r) => {
    requested = true;
    return r.fulfill({
      headers: { "access-control-allow-origin": "*" },
      body: "<html></html>",
    });
  });
  await p.click("#pvNote .readVolume");
  await p.waitForFunction(() =>
    document
      .querySelector("#pvNote .qdlReader .ocrStatus")
      ?.textContent.includes("تعذّر"),
  );
  assert(requested);
  await p.keyboard.press("Escape");
  await p.locator(".positionView").waitFor({ state: "detached" });
  await p
    .locator(".seePositions")
    .filter({ hasText: "مواضع النص" })
    .first()
    .click();
  await p.waitForSelector("#pvNote p bdi");
  assert.equal(await p.locator("mark").count(), 0);
  assert.match(await p.innerText("#pvNote"), /الكلم/);
  const source = textSource(await p.getAttribute("#pvOriginal", "href"));
  assert.equal(source.kind, "agda");
  await p.route(source.api, (r) =>
    r.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        data: {
          isPublished: true,
          pieceId: source.id,
          language: source.lang,
          documentType: "file",
          pages: [
            { pageNumber: source.page || 1, ocrToShow: "Madfaq خور المدفق" },
          ],
        },
      },
    }),
  );
  await p.click("#pvNote .readVolume");
  await p.locator("#pvNote .ocrPaper mark").first().waitFor({ timeout: 8000 });
  assert.equal(await p.locator("mark:not(.ocrPaper mark)").count(), 0);
  await p.click("#pvClose");
  if (process.env.TEST_EXTERNAL) {
    await p.setViewportSize({ width: 1280, height: 960 });
    await go("صحف عن بيروت وإسطنبول من 1925 إلى 1935");
    await p.locator("article .resultTitle").first().click();
    await photo("press");
    await p.click("#pvDownloads summary");
    const file = p.locator("#pvFiles a").first();
    await file.waitFor();
    assert.equal(
      await file.getAttribute("href"),
      "https://archive.org/download/NPCM19320226/NPCM19320226.pdf",
    );
    if (process.env.CAPTURE)
      await p.screenshot({ path: process.env.CAPTURE + "/download.png" });
    await p.click("#pvDownloads summary");
    assert.match(await p.innerText("#pvList"), /Beyrouth/i);
    assert.match(await p.innerText("#pvList"), /Stamboul/i);
    await p.click("#pvNext");
    await p.fill("#pvQuery", "steamers");
    await p.press("#pvQuery", "Enter");
    await p.waitForFunction(
      () => document.getElementById("pvNames").textContent === "steamers",
    );
    await photo("steamers");
  }
  assert.deepEqual(errors, []);
  console.log("Viewer checks passed");
} catch (e) {
  console.log(
    errors,
    await p
      .locator("#pvStatus,#pvMessage,#pvNames,#pvStats,#feedback")
      .allTextContents(),
  );
  if (process.env.CAPTURE)
    await p.screenshot({ path: process.env.CAPTURE + "/viewer-check.png" });
  throw e;
} finally {
  await browser.close();
}
