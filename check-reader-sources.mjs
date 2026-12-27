import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { extractLayout } from "./djvu-layout.js";
import { publisherDownload } from "./local-ocr.js";
import { archiveLink, textSource } from "./reader-links.js";
const report = new URL(
  "https://tuvalufisheries.tv/?sdm_process_download=1&download_id=9091#page=2",
);
assert(publisherDownload(report));
report.hostname = "other.example.com";
assert(!publisherDownload(report));
const root = process.env.APP_URL || "http://127.0.0.1:4190";
const query = "eArchiveFixture";
const records = {
  Gulf: "https://agda.ae/ar/archives/TNA/FO/371/123456",
  Treaty: "https://history.state.gov/historicaldocuments/frus1969-76v24/d1",
  Magazine: "https://archive.org/details/test_reader",
};
const xml =
  '<DjVuXML><BODY><OBJECT width="400" height="600"/><OBJECT width="400" height="600"><LINE><WORD coords="20,80,105,60">' +
  query +
  "</WORD></LINE></OBJECT></BODY></DjVuXML>";
const bytes = Buffer.byteLength(xml);
assert.equal(archiveLink(records.Magazine + "/page/43").printed, true);
assert.equal(archiveLink(records.Magazine + "/page/n43").page, 44);
assert.equal(
  textSource(records.Gulf.replace(".ae/", ".ae.example.org/")),
  undefined,
);
assert.equal(textSource(records.Treaty + "/foo"), undefined);
assert.equal(
  archiveLink("https://user:pass@archive.org/details/test"),
  undefined,
);
assert.equal(
  (await extractLayout(new Blob([xml]).stream(), bytes, 2)).pages[0].page,
  2,
);
await assert.rejects(extractLayout(new Blob([xml]).stream(), bytes, 3));
await assert.rejects(extractLayout(new Blob([xml]).stream(), bytes + 1));
const unsafe = '<!DOCTYPE DjVuXML [<!ENTITY ex "test">]>' + xml;
await assert.rejects(
  extractLayout(new Blob([unsafe]).stream(), Buffer.byteLength(unsafe)),
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 800 },
  });
  const errors = [],
    requests = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const headers = { "access-control-allow-origin": "*" };
  await p.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.origin === new URL(root).origin) return r.continue();
    if (u.hostname === "index.example.org")
      return r.fulfill({
        headers,
        json: {
          results: Object.entries(records).map(([key, url]) => ({
            title: query + " " + key,
            format: "records",
            url,
          })),
        },
      });
    requests.push(u.href);
    if (u.href === textSource(records.Gulf).api)
      return r.fulfill({
        headers,
        json: {
          data: {
            isPublished: true,
            pieceId: "TNA-FO-371-123456",
            language: "ar",
            documentType: "file",
            pages: [
              { pageNumber: 1 },
              { pageNumber: 2, ocrToShow: "<b> " + query + " </b>" },
              { pageNumber: 4, ocrToShow: query },
            ],
          },
        },
      });
    if (u.href === textSource(records.Treaty).api)
      return r.fulfill({
        headers,
        body:
          '<TEI xmlns="http://www.tei-c.org/ns/1.0"><div type="document" xml:id="d2"><p>ignore ' +
          query +
          '</p></div><div type="document" xml:id="d1"><p>Document ' +
          query +
          "</p></div></TEI>",
      });
    if (u.pathname === "/embed/test_reader")
      return r.fulfill({ headers, contentType: "text/html", body: "Reader" });
    if (u.pathname === "/metadata/test_reader")
      return r.fulfill({
        headers,
        json: {
          metadata: { identifier: "test_reader" },
          files: [{ name: "sample_djvu.xml", size: bytes }],
        },
      });
    if (u.pathname === "/cors/test_reader/sample_djvu.xml")
      return r.fulfill({ headers, contentType: "application/xml", body: xml });
    if (u.pathname === "/download/test_reader/page/n1_w1600.jpg")
      return r.fulfill({
        headers,
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"/>',
      });
    return r.abort();
  });
  await p.addInitScript(() => {
    if (window === top)
      localStorage.setItem(
        "ear-settings",
        JSON.stringify({
          revision: 16,
          sourcePreview: true,
          theme: "classic",
          font: "default",
          engines: [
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
  await p.goto(root + "/search.html?q=" + query, {
    waitUntil: "domcontentloaded",
  });
  const panel = p.locator("dialog .sourcePreview"),
    open = async (key) => {
      await p
        .locator("article")
        .filter({ hasText: query + " " + key })
        .first()
        .locator(".item")
        .click();
      await panel.waitFor();
    };
  await open("Gulf");
  assert(!requests.includes(textSource(records.Gulf).api));
  await panel.locator(".readVolume").click();
  await panel.locator(".ocrPaper mark").waitFor();
  assert.equal(await panel.locator(".ocrPaper b").count(), 0);
  assert.equal(await p.locator("mark:not(.ocrPaper mark)").count(), 0);
  assert.equal(
    await panel.locator(".ocrOriginal").getAttribute("href"),
    records.Gulf + "?page=2",
  );
  await panel.locator(".hitNext").click();
  assert.equal(
    await panel.locator(".ocrOriginal").getAttribute("href"),
    records.Gulf + "?page=4",
  );
  await panel.locator(".pageNumber").selectOption("0");
  assert.equal(await panel.locator("mark").count(), 0);
  await panel.locator(".hitNext").click();
  await panel.locator(".ocrHide").click();
  assert.equal(await panel.locator(".ocrPlain").count(), 1);
  assert(
    await p
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await p.click("#close");
  await open("Treaty");
  await panel.locator(".readVolume").click();
  await panel.locator(".ocrPaper mark").waitFor();
  assert.equal(
    await panel.locator(".ocrPaper").textContent(),
    "Document " + query,
  );
  await p.click("#close");
  await open("Magazine");
  assert.match(
    await panel.locator(".nativeReader").textContent(),
    /فتح قارئ المجلد/,
  );
  assert(!requests.some((u) => u.endsWith("_djvu.xml")));
  await p.locator(".openMarks").click();
  await p.locator("#pvInk .pvCurrent").waitFor();
  assert.equal(await p.locator("#pvChoose").inputValue(), "2");
  assert.match(await p.locator("#pvOriginal").getAttribute("href"), /page\/n1/);
  // The search phase can consult name authorities. Reader requests must
  // identify only the edition/page and cannot disclose the query.
  const readerHosts = new Set([
    "agda.ae",
    "archive.org",
    "raw.githubusercontent.com",
  ]);
  assert(
    !requests.some(
      (u) => readerHosts.has(new URL(u).hostname) && u.includes(query),
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Text readers, page navigation and on-demand DjVu positions passed.",
  );
} finally {
  await browser.close();
}
