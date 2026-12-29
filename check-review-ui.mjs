import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate";
import { openPackage } from "./refresh-package.js";
import { refreshLabels } from "./ui-locales/refresh.js";
import { languages } from "./citation-sheet.js";

const root = (process.env.APP_URL || "http://127.0.0.1:4680").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage({
  viewport: { width: 320, height: 780 },
  serviceWorkers: "block",
});
p.setDefaultTimeout(90000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.routeWebSocket(/.*/, () => {});
const sdk = "https://appsforoffice.microsoft.com/lib/1/hosted/office.js";
p.on("request", (r) => {
  if (
    r.method() !== "GET" ||
    (/^https?:/.test(r.url()) &&
      r.url() !== sdk &&
      !r.url().startsWith(root + "/"))
  )
    errors.push(r.url());
});
const hostMock = () => {
  const ok = (value) => ({ status: "succeeded", value });
  window.testHost = { reads: 0, closes: 0, opens: [], syncs: 0 };
  const m = window.testHost;
  window.Office = {
    onReady: async () => ({ host: "Word" }),
    FileType: { Compressed: "compressed" },
    context: {
      displayLanguage: "en-US",
      requirements: {
        isSetSupported: (type, v) =>
          type === "WordApi"
            ? v === "1.1" || v === "1.3"
            : type === "File" || type === "CompressedFile",
      },
      document: {
        getFileAsync(type, { sliceSize }, cb) {
          if (type !== "compressed" || sliceSize !== 65536)
            throw Error("snapshot request");
          m.reads++;
          const data = Uint8Array.from(atob(m.doc), (c) => c.charCodeAt(0));
          const file = {
            size: data.length,
            sliceCount: 1,
            getSliceAsync(index, done) {
              done(ok({ index, size: data.length, data: Array.from(data) }));
            },
            closeAsync(done) {
              m.closes++;
              done(ok());
            },
          };
          if (m.pause) m.resume = () => cb(ok(file));
          else cb(ok(file));
        },
      },
    },
  };
  window.Word = {
    run: async (fn) =>
      fn({
        get document() {
          throw Error("No write to the active document");
        },
        application: {
          createDocument(bytes) {
            if (m.reject) throw Error("open failed");
            return {
              open() {
                m.opens.push(bytes);
              },
            };
          },
        },
        sync: async () => m.syncs++,
      }),
  };
};
await p.route(sdk, (r) =>
  r.fulfill({
    contentType: "application/javascript",
    body: "(" + hostMock.toString() + ")()",
  }),
);
const id = (key) => p.locator("#" + key);
const visible = async (key) => id(key).waitFor({ state: "visible" });
const hidden = async (key) => assert(await id(key).isHidden(), key);
const download = async (key) => {
  const [dl] = await Promise.all([p.waitForEvent("download"), id(key).click()]);
  return readFile(await dl.path());
};
const book = (title, isbn) =>
  "TY  - BOOK\nTI  - " +
  title +
  "\nAU  - Smith, Mary\nPY  - 2012\nSN  - " +
  isbn +
  "\nER  -\n";
const a = book("سرد الذات", "9789948168515"),
  b = book("Ports and trade", "9780262550420");
async function load(text) {
  await id("file").setInputFiles({
    name: "project.ris",
    mimeType: "text/plain",
    buffer: Buffer.from(text),
  });
  await visible("refreshTools");
  await p.locator("#open:enabled").waitFor();
}
const doc = (bytes) => openPackage(new File([bytes], "test.docx"));
const fields = (doc) =>
  Object.fromEntries(doc.fields.map(({ id, text }) => [id, text]));
async function review() {
  await id("reviewDoc").click();
  await p.locator("#reviewDoc:enabled").waitFor();
  return id("reviewStatus").innerText();
}
const file = (bytes) =>
  id("manuscript").setInputFiles({
    name: "input.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: bytes,
  });
const setActive = (bytes) =>
  p.evaluate((data) => {
    window.testHost.doc = data;
  }, Buffer.from(bytes).toString("base64"));
const hostData = () =>
  p.evaluate(() => {
    const { reads, closes, opens } = window.testHost;
    return { reads, closes, opens: opens.length };
  });
const setLocation = (value) => id("locatorValue").fill(value);
const toggle = () => p.locator("#locatorEditor summary").click();
try {
  await p.goto(root + "/word.html?lang=en");
  await load(a + b);
  await hidden("sourceRow");
  await id("all").click();
  await id("location").fill("25");
  await p.locator("#linkedExport summary").click();
  const original = await download("makeLinked");
  const originalData = await doc(original);
  await load(b + a);
  await file(original);
  assert.match(await review(), /up to date/);
  await hidden("saveDoc");
  await toggle();
  assert.equal(await id("locatorValue").inputValue(), "25");
  assert.match(
    await p.locator("#locatorRef option:checked").innerText(),
    /سرد الذات/,
  );
  await setLocation("<28>");
  await id("reviewDoc").click();
  assert(await id("locatorValue").evaluate((e) => !e.checkValidity()));
  await hidden("saveDoc");
  await setLocation("٢٨");
  await id("locatorRef").selectOption("1");
  await id("locatorKind").selectOption("chapter");
  await setLocation("3");
  await id("locatorRef").selectOption("0");
  assert.equal(await id("locatorValue").inputValue(), "٢٨");
  for (const lang of languages) {
    await id("language").selectOption(lang);
    for (const [key, labels] of Object.entries(refreshLabels))
      assert(labels[languages.indexOf(lang)]?.trim(), key);
    assert.equal(await id("locatorValue").inputValue(), "٢٨");
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      lang,
    );
  }
  await id("language").selectOption("en");
  await review();
  await visible("saveDoc");
  await hidden("openCopy");
  await setLocation("٣٠");
  await hidden("saveDoc");
  assert.equal(await p.locator("#reviewList article").count(), 0);
  await id("resetMarks").click();
  assert.equal(await id("locatorValue").inputValue(), "25");
  assert.match(await review(), /up to date/);
  await setLocation("28");
  await review();
  assert.equal(await p.locator("#reviewList article").count(), 2);
  const result = await doc(await download("saveDoc"));
  assert.equal(result.manifest.marks[0].value, "28");
  assert.match(fields(result)["inline-0"], /28/);
  assert.match(fields(result)["note-0"], /28/);
  for (const key of ["bib-0", "bib-1", "inline-1", "note-1"])
    assert.equal(fields(result)[key], fields(originalData)[key]);
  console.log(
    "Browser locator edits, reset, stale previews, document order and five mobile layouts passed.",
  );

  await p.goto(root + "/word.html?office=1&lang=en");
  await load(b + a);
  await visible("sourceRow");
  await setActive(original);
  await id("documentSource").selectOption("word");
  await hidden("fileRow");
  await hidden("locatorEditor");
  assert.deepEqual(await hostData(), { reads: 0, closes: 0, opens: 0 });
  assert.match(await review(), /up to date/);
  await toggle();
  await setLocation("28");
  await review();
  await visible("openCopy");
  assert.deepEqual(await hostData(), { reads: 2, closes: 2, opens: 0 });
  await id("openCopy").click();
  await id("reviewStatus")
    .filter({ hasText: /new copy opened/ })
    .waitFor();
  assert.deepEqual(await hostData(), { reads: 3, closes: 3, opens: 1 });
  const bytes = await p.evaluate(() => window.testHost.opens[0]);
  assert.deepEqual(
    (await doc(Buffer.from(bytes, "base64"))).fields,
    result.fields,
  );
  // Typing anywhere else in the document after review must also stop a stale copy.
  await review();
  const parts = unzipSync(original);
  parts["word/document.xml"] = strToU8(
    strFromU8(parts["word/document.xml"]).replace(
      "<w:body>",
      "<w:body><w:p><w:r><w:t>New paragraph</w:t></w:r></w:p>",
    ),
  );
  await setActive(zipSync(parts));
  await id("openCopy").click();
  await id("reviewStatus")
    .filter({ hasText: /document changed/ })
    .waitFor();
  await hidden("saveDoc");
  await hidden("locatorEditor");
  assert.equal((await hostData()).opens, 1);
  await review();
  await toggle();
  await setLocation("29");
  await setActive(original);
  assert.match(await review(), /document changed/);
  await hidden("saveDoc");
  await id("updateStyle").selectOption("mla");
  await review();
  await p.evaluate(() => {
    window.testHost.reject = true;
  });
  await id("openCopy").click();
  await id("reviewStatus")
    .filter({ hasText: /Could not open/ })
    .waitFor();
  await review();
  assert.equal((await doc(await download("saveDoc"))).manifest.style, "mla");
  await p.evaluate(() => {
    window.testHost.pause = true;
  });
  await id("reviewDoc").click();
  await p.waitForFunction(() => window.testHost.resume);
  await id("documentSource").selectOption("file");
  await p.evaluate(() => window.testHost.resume());
  await hidden("saveDoc");
  await hidden("locatorEditor");
  await p.waitForFunction(
    () => window.testHost.reads === window.testHost.closes,
  );
  assert.equal((await hostData()).opens, 1);
  assert.deepEqual(errors, []);
  console.log(
    "Mocked Word active-document review, opening a new copy, stale snapshots, download fallback and cancellation passed.",
  );
} catch (error) {
  console.error(
    errors,
    await p.locator("#reviewStatus, #status, #exportStatus").allInnerTexts(),
  );
  throw error;
} finally {
  await browser.close();
}
