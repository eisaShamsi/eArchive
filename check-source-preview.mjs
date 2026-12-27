import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const root = process.env.APP_URL || "http://127.0.0.1:4190";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 820 },
  });
  const errors = [],
    requests = [];
  p.on("pageerror", (error) => errors.push(error.message));
  const sources = {
    Reader: "https://archive.org/details/item_1/page/n37/mode/1up",
    Restricted: "https://archive.org/details/item_2",
    Record: "https://papers.example.org/description",
    Image: "https://commons.wikimedia.org/wiki/File%3ABahla.png",
    Document: "https://files.example.org/file.pdf#page=7",
    Plain: "https://files.example.org/file.txt",
    Wrong: "https://files.example.org/wrong.pdf",
    Spoof: "https://archive.org.example.org/details/item",
  };
  const title = "eArchiveFixture";
  const ocr = "كلمات <img src=x onerror=alert()> في الصفحة";
  const headers = { "Access-Control-Allow-Origin": "*" };
  await p.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.origin === new URL(root).origin || u.protocol === "blob:")
      return r.continue();
    if (u.hostname === "index.example.org")
      return r.fulfill({
        headers,
        json: {
          results: Object.entries(sources).map(([key, url]) => ({
            title: title + " " + key,
            format: "records",
            url,
          })),
        },
      });
    requests.push(u.href);
    if (u.hostname === "archive.org" && u.pathname.startsWith("/metadata/")) {
      const id = u.pathname.split("/").pop();
      return r.fulfill({
        headers,
        json: {
          metadata: {
            identifier: id,
            "access-restricted-item": id === "item_2",
          },
          files: [
            {
              name: "file 1.pdf",
              format: "Image Container PDF",
              source: "original",
              size: "2500000",
            },
          ],
        },
      });
    }
    if (u.hostname === "archive.org" && u.pathname.startsWith("/embed/"))
      return r.fulfill({ contentType: "text/html", body: "<h1>Reader</h1>" });
    if (
      u.hostname === "commons.wikimedia.org" &&
      u.pathname === "/wiki/Special:FilePath/Bahla.png"
    )
      return r.fulfill({
        headers,
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          "base64",
        ),
      });
    if (u.pathname === "/file.pdf")
      return r.fulfill({
        headers,
        contentType: "application/pdf",
        body: "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF",
      });
    if (u.pathname === "/wrong.pdf")
      return r.fulfill({
        headers,
        contentType: "application/pdf",
        body: "<html>Unexpected content</html>",
      });
    if (u.pathname === "/file.txt")
      return r.fulfill({
        headers,
        contentType: "text/plain; charset=utf-8",
        body: ocr,
      });
    return r.abort();
  });
  await p.addInitScript(() => {
    if (window.top !== window) return;
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 16,
        theme: "classic",
        font: "default",
        engines: location.search.includes("case=pages")
          ? [{ kind: "qdl", enabled: true, name: "QDL" }]
          : [
              {
                kind: "json",
                enabled: true,
                name: "Test",
                url: "https://index.example.org/search?q={q}",
              },
            ],
      }),
    );
  });
  await p.goto(root);
  await p.fill("#searchForm input", title);
  await p.press("#searchForm input", "Enter");
  await p.locator("#online .retry:enabled").first().waitFor();
  const panel = p.locator("dialog .sourcePreview");
  const download = panel.locator(".sourceDownload");
  const original = panel.locator(".sourceOriginal");
  async function open(key, enabled = true) {
    await p
      .locator("article")
      .filter({ hasText: title + " " + key })
      .first()
      .locator(".item")
      .click();
    await p.locator("dialog").waitFor();
    if (!enabled) return;
    await panel.waitFor();
    assert.equal(await original.getAttribute("href"), sources[key]);
    assert.equal(await original.getAttribute("rel"), "noopener noreferrer");
    assert.ok(await original.evaluate((a) => !a.nextElementSibling));
    assert.ok(
      await p
        .locator("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
  }
  async function close() {
    await p.click("#close");
    await panel.waitFor({ state: "detached" });
  }
  await open("Reader");
  const iframe = panel.locator("iframe");
  assert.equal(
    await iframe.getAttribute("src"),
    "https://archive.org/embed/item_1/page/n37/mode/1up",
  );
  assert.equal(await iframe.getAttribute("referrerpolicy"), "no-referrer");
  assert.doesNotMatch(
    await iframe.getAttribute("sandbox"),
    /allow-popups|allow-top-navigation/,
  );
  assert.equal(
    await download.getAttribute("href"),
    "https://archive.org/download/item_1/file%201.pdf",
  );
  await p.click("dialog .save");
  assert.equal(await panel.count(), 1);
  await close();
  await open("Restricted");
  await panel.getByText(/لم نجد ملفات/).waitFor();
  assert.equal(await download.count(), 0);
  await close();
  for (const key of ["Record", "Spoof"]) {
    await open(key);
    assert.equal(
      await panel.locator("iframe, img, .sourceDownload").count(),
      0,
    );
    assert.ok(!requests.includes(sources[key]));
    await close();
  }
  await open("Image");
  await p.waitForFunction(
    () => document.querySelector(".sourceStage img")?.naturalWidth === 1,
  );
  assert.equal(
    await download.getAttribute("href"),
    "https://commons.wikimedia.org/wiki/Special:FilePath/Bahla.png",
  );
  await close();
  await open("Document");
  assert.match(await iframe.getAttribute("src"), /^blob:.+#page=7$/);
  assert.equal(await download.getAttribute("download"), "file.pdf");
  const file = p.waitForEvent("download");
  await download.click();
  assert.equal((await file).suggestedFilename(), "file.pdf");
  await close();
  await open("Plain");
  assert.equal(await panel.locator("pre").textContent(), ocr);
  assert.equal(await panel.locator("img").count(), 0);
  await close();
  await open("Wrong");
  await panel.getByText(/تعذّر عرض الملف/).waitFor();
  assert.equal(await iframe.count(), 0);
  assert.equal(await download.count(), 0);
  await close();
  await p.click("#settings");
  await p.uncheck("#sourcePreview");
  await p.click("#back");
  const before = requests.filter((url) =>
    url.startsWith("https://archive.org/"),
  ).length;
  await open("Reader", false);
  assert.equal(await panel.count(), 0);
  assert.ok(await p.locator('dialog a[href="' + sources.Reader + '"]').count());
  assert.equal(
    requests.filter((url) => url.startsWith("https://archive.org/")).length,
    before,
  );
  await p.click("#close");
  await p.goto(new URL("?case=pages", root).href);
  await p.fill("#searchForm input", "خور المدفق");
  await p.press("#searchForm input", "Enter");
  await p.locator("#online .retry:enabled").first().waitFor();
  await p.locator("article:has(.resultQuote) .item").first().click();
  assert.equal(
    await p
      .locator("dialog > .sourcePreview:has(+ .pageHits) .sourceOriginal")
      .getAttribute("href"),
    await p.locator(".pageHits li a").first().getAttribute("href"),
  );
  assert.equal(await panel.locator(".sourceStage").count(), 0);
  assert.equal(
    await panel.locator(".readVolume").textContent(),
    "فتح قارئ المجلد",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Opt-in/out, IA paging and downloads, public file previews and safe fallbacks passed.",
  );
} finally {
  await browser.close();
}
