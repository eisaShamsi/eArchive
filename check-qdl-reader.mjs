import assert from "node:assert/strict";
import { build } from "vite";
import { chromium } from "playwright-core";

// No outside requests, real scans or archival text in this fixture.
const { output } = await build({
  logLevel: "error",
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    rolldownOptions: {
      input: "qdl-reader.js",
      preserveEntrySignatures: "strict",
      output: { entryFileNames: "reader.js" },
    },
  },
});
const files = new Map(
  output.map((x) => ["/" + x.fileName, x.code ?? x.source]),
);
const css = [...files.keys()]
  .filter((n) => n.endsWith(".css"))
  .map((n) => '<link rel="stylesheet" href="' + n + '">')
  .join("");
files.set(
  "/",
  '<!doctype html><meta charset="utf-8">' +
    css +
    '<body dir="rtl"><section class="sourcePreview"></section>',
);
const path = "/81055/vdc_100000000000.0x000001";
const parent = "/81055/vdc_130000000000.0x000002";
const domain = "https://www.qdl.qa";
const nav = ["1", "2", "3", "4"].map((n) => ({
  urlPath: path.slice(0, -1) + n,
  imagePath: "81055/vdc_130000000000.0x000002/EXAMPLE_" + n + ".jp2",
}));
nav[2].imagePath = "https://invalid.test/image.jp2";
const html =
  "<script>QDL.filmstrip.navItems = " +
  JSON.stringify(nav) +
  "; alert(0)</script>";
const catalogue = nav
  .slice(0, 2)
  .map(
    ({ imagePath, urlPath }, i) =>
      '<a class="catalogue-nav-item-img" href="/en/archive' +
      urlPath +
      '"><img ' +
      (i ? "data-original" : "src") +
      '="https://iiif.qdl.qa/iiif/images/' +
      imagePath +
      '/full/!200,300/0/default.jpg"></a>',
  )
  .join("");
const layout =
  '<div id="transcription-document" style="width:400px;height:600px"><p>' +
  [40, 400]
    .map(
      (y) =>
        '<span class="alto-text" style="top:' +
        y +
        'px;left:70px;width:50px;height:20px">MÁP</span><span class="alto-text" style="top:' +
        y +
        'px;left:130px;width:90px;height:20px">Collection</span><br>',
    )
    .join("") +
  '</p><script>window.injected=true</script><img src="https://invalid.test/"></div>';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({ viewport: { width: 380, height: 600 } });
  const errors = [],
    requests = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (e) => {
    if (e.text().includes("Content Security Policy")) errors.push(e.text());
  });
  page.setDefaultTimeout(15000);
  const headers = { "access-control-allow-origin": "*" };
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "https://example.test" && files.has(u.pathname))
      return route.fulfill({
        headers: { "Content-Security-Policy": "style-src 'self'" },
        body: files.get(u.pathname),
        contentType:
          u.pathname === "/"
            ? "text/html"
            : u.pathname.endsWith(".css")
              ? "text/css"
              : "text/javascript",
      });
    requests.push(u.href);
    if (route.request().headers().referer) errors.push("referrer");
    if (u.href === domain + "/en/archive" + parent)
      return route.fulfill({ body: catalogue, headers });
    if (u.href === domain + "/en/archive" + path)
      return route.fulfill({ body: html, headers });
    if (u.href.startsWith(domain + "/get-transcription-page-layout/"))
      return route.fulfill({
        body: u.pathname.endsWith("4") ? "" : layout,
        headers,
      });
    if (u.origin === "https://iiif.qdl.qa") {
      const width = u.pathname.includes("_2.jp2") ? 700 : 400;
      return route.fulfill({
        contentType: "image/svg+xml",
        body:
          '<svg xmlns="http://www.w3.org/2000/svg" width="' +
          width +
          '" height="600"/>',
      });
    }
    errors.push(u.href);
    return route.abort();
  });
  await page.goto("https://example.test/?private");
  await page.evaluate(
    async ({ path, domain }) => {
      const { addQdlReader } = await import("/reader.js");
      const host = document.querySelector("section");
      window.controller = new AbortController();
      for (const url of [
        "https://www.qdl.qa.example.com/en/archive" + path,
        domain + "/en/archive" + path + "/../evil",
        domain + "/search?q=abc",
        "http://www.qdl.qa/en/archive" + path,
      ])
        if (addQdlReader(host, url, ["test"])) throw Error("Unsafe URL");
      addQdlReader(
        host,
        domain + "/ar/archive" + path + "?secret#private",
        ["map collection"],
        controller.signal,
      );
    },
    { domain, path },
  );
  assert.deepEqual(requests, []);
  const button = page.locator(".readVolume"),
    status = page.locator('[role="status"]');
  assert.equal(
    await page.locator(".nativeReader").getAttribute("href"),
    domain + "/en/universal-viewer" + path,
  );
  await button.click();
  await page.waitForSelector(".pvCurrent");
  assert.equal(await page.locator(".qdlSheet .inlineInk .pvMark").count(), 2);
  assert.equal(await page.locator("mark,.pvMark").count(), 2);
  assert.equal(
    await page.locator(".pvCurrent").evaluate((node) => node.style.left),
    "16.75%",
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    380,
  );
  await page.getByText("الموضع التالي").click();
  assert.ok(
    await page
      .locator(".pvCurrent")
      .evaluate((node) => parseFloat(node.style.top) > 65),
  );
  await page.getByText("الموضع السابق").click();
  assert.equal(
    await page.locator(".pvCurrent").evaluate((n) => n.style.left),
    "16.75%",
  );
  await page.click(".hlTools > summary");
  await page.selectOption(".hlMode", "words");
  await page.waitForFunction(
    () => document.querySelectorAll(".pvMark").length === 4,
  );
  await page.check(".hlSingle");
  assert.equal(await page.locator(".pvMark:visible").count(), 1);
  await page.fill(".hlTerm", "nonexistent");
  await page.click(".hlApply");
  await status.filter({ hasText: "لم نطابق" }).waitFor();
  assert.equal(await page.locator(".pvMark").count(), 0);
  await page.click(".hlReset");
  await page.locator(".pvCurrent").waitFor();
  assert.equal(await page.locator(".pvMark:visible").count(), 2);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    380,
  );
  await page.getByText("تكبير الصورة").click();
  assert.ok(
    await page
      .locator(".qdlViewport")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
  );
  await page.getByText("إخفاء التأشير").click();
  assert.ok(await page.locator(".inlineInk").isHidden());
  await page.getByText("التالي", { exact: true }).click();
  await status.filter({ hasText: "إحداثيات" }).waitFor();
  assert.equal(await page.locator(".pvMark").count(), 0);
  assert.ok(await page.locator(".qdlSheet img").isVisible());
  await page.getByText("التالي", { exact: true }).click();
  await status.filter({ hasText: "تعذّر" }).waitFor();
  assert.ok(await page.locator(".nativeReader").isVisible());
  assert.equal(requests.length, 5);
  await page.getByText("التالي", { exact: true }).click();
  await status.filter({ hasText: "إحداثيات" }).waitFor();
  assert.ok(await page.locator(".qdlSheet img").isVisible());
  await button.click();
  assert.ok(await page.locator(".qdlReader").isHidden());
  await page.evaluate(
    async ({ parent, domain }) => {
      controller.abort();
      const host = document.querySelector("section");
      host.replaceChildren();
      const { addQdlReader } = await import("/reader.js");
      addQdlReader(host, domain + "/en/archive" + parent, []);
    },
    { domain, parent },
  );
  await button.click();
  await page.locator(".qdlSheet img").waitFor();
  assert.equal(await page.locator("option").count(), 2);
  await page.getByText("التالي", { exact: true }).click();
  await page.locator('.qdlSheet img[src*="_2.jp2"]').waitFor();
  // Images may be reused from Chromium’s decoded resource cache.
  assert.equal(
    requests.filter((url) => url.includes("/get-transcription-page-layout/"))
      .length,
    3,
  );
  assert.equal(await page.evaluate(() => window.injected), undefined);
  assert.ok(requests.every((u) => !/[?#]|map|collection/i.test(u)));
  assert.deepEqual(errors, []);
  console.log(
    "QDL: local highlighting, private terms, navigation, image-only and invalid-page fallbacks passed",
  );
} finally {
  await browser.close();
}
