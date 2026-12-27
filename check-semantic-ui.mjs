import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const root = process.env.APP_URL || "http://127.0.0.1:4190";
const app = root + "/research.html";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await b.newPage({
    serviceWorkers: "block",
    viewport: { width: 375, height: 812 },
  });
  page.setDefaultTimeout(60000);
  const errors = [];
  let checkingPageSearch = false;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== new URL(root).origin || u.searchParams.has("q")) {
      if (checkingPageSearch || u.searchParams.has("q")) errors.push(u.href);
      return r.abort();
    }
    return r.continue();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data) => {
        window.shared = data;
      },
    });
  });
  await page.goto(root + "/#about");
  const modal = page.locator("dialog:has(.about)");
  await modal.waitFor();
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 845 });
    await page.evaluate(() => document.fonts.ready);
    assert(await modal.evaluate((e) => e.scrollWidth <= e.clientWidth));
  }
  for (const lang of ["ar", "en"]) {
    const links = modal.locator('.aboutGuide[lang="' + lang + '"] a');
    assert.deepEqual(await links.allInnerTexts(), ["PDF", "Word", "Markdown"]);
    for (const [i, ext] of ["pdf", "docx", "md"].entries()) {
      const file = "guide." + lang + "." + ext;
      const href = await links.nth(i).getAttribute("href");
      if (ext === "md") {
        assert.equal(
          href,
          "https://github.com/eisaShamsi/eArchive/blob/main/docs/" + file,
        );
        continue;
      }
      const res = await page.request.get(new URL(href, root).href);
      assert.equal(res.status(), 200);
      assert((await res.body()).equals(await readFile("docs/" + file)));
    }
  }
  await page.click("#shareArchive");
  assert.equal(
    await page.evaluate(() => window.shared.url),
    "https://earchive.ae/",
  );
  await page.evaluate(() => {
    delete navigator.share;
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (url) => {
          window.copied = url;
        },
      },
    });
  });
  await page.click("#shareArchive");
  assert.equal(
    await page.evaluate(() => window.copied),
    "https://earchive.ae/",
  );
  await page.click("#close");
  console.log("About, guides and sharing passed");

  const query = "اين تنتشر قبيلة آل بوشامس؟";
  const open = async (text) => {
    await page.goto(app + "#q=" + encodeURIComponent(text));
    await page.waitForFunction(
      () => document.querySelector("#status")?.textContent,
    );
  };
  checkingPageSearch = true;
  await open(query);
  assert.equal(await page.innerText("#resultScope strong"), query);
  assert.equal(await page.locator("mark").count(), 0);
  const status = await page.innerText("#status");
  console.log(status);
  assert.match(status, /الصفحات 12 .*الصفحات 21 .*الملفات 4/);
  assert.equal(await page.inputValue("#questionFocus"), "geography");
  assert.equal(await page.inputValue("#groups input"), "آل بوشامس");
  assert.match(await page.inputValue("#groups textarea"), /Al Bu Shamis/);
  assert.match(await page.innerText("#groups .origin"), /Āl Bū Shāmis/);
  assert.equal(
    await page.locator("#results .resultTitle[href*='/n1378/']").count(),
    1,
  );
  assert(await page.locator(".context").count());
  await page.selectOption("#questionFocus", "origin");
  await page.click(".apply");
  await page.waitForFunction(
    () => document.querySelector("#status")?.textContent,
  );
  assert.equal(await page.innerText("#status"), status);
  assert.equal(await page.inputValue("#questionFocus"), "origin");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.click("#similar summary");
  await page.waitForSelector("#suggestions a");
  assert.equal(await page.innerText("#status"), status);
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log("Related pages", await page.locator("#suggestions a").count());
  const next = async (q) => {
    await page.fill("#query", q);
    await page.click("#question button");
    await page.waitForFunction(
      () => document.querySelector("#status")?.textContent,
    );
  };
  await next("«آل بوشامس»");
  assert.match(await page.innerText("#status"), /الصفحات 4 /);
  assert(await page.isHidden("#similar"));
  await page.route("**/indices/semantic/history.bin", (r) => r.abort());
  await next("History of agriculture");
  assert.equal(await page.inputValue("#questionFocus"), "history");
  assert.match(await page.innerText("#feedback"), /الترتيب الدلالي/);
  assert(await page.locator("#results article").count());
  assert.deepEqual(errors, []);
  console.log("Intent, evidence, exact mode and semantic fallback passed");
} finally {
  await b.close();
}
