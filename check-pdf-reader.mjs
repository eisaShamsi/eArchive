import assert from "node:assert/strict";
import { createServer } from "node:http";
import { build } from "vite";
import { chromium } from "playwright-core";
import config from "./vite.config.js";

// Exercise Vite's production worker URLs from an isolated in-memory build.
// Keep samples local and generate them with Chromium's PDF print engine.
const base = config();
const { output } = await build({
  logLevel: "error",
  configFile: false,
  publicDir: false,
  plugins: base.plugins.filter((p) => p.name === "earchive-pdf-support"),
  define: base.define,
  build: {
    write: false,
    rolldownOptions: {
      input: "pdf-reader.js",
      preserveEntrySignatures: "strict",
      output: { entryFileNames: "reader.js" },
    },
  },
});
const files = new Map(
  output.map((x) => ["/" + x.fileName, x.code ?? x.source]),
);
assert.ok(files.has("/pdf-support/build/pdf.worker.min.mjs"));
const css = [...files.keys()]
  .filter((name) => name.endsWith(".css"))
  .map((name) => `<link rel="stylesheet" href="${name}">`)
  .join("");
files.set(
  "/",
  `<!doctype html><meta charset="utf-8">${css}<body dir="rtl"></body>`,
);
const server = createServer((req, res) => {
  const path = req.url;
  if (!files.has(path)) return res.writeHead(404).end();
  const type =
    path === "/"
      ? "text/html"
      : path.endsWith(".css")
        ? "text/css"
        : path.endsWith(".wasm")
          ? "application/wasm"
          : /\.m?js$/.test(path)
            ? "text/javascript"
            : "application/octet-stream";
  res.writeHead(200, { "Content-Type": type }).end(files.get(path));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const root = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({ viewport: { width: 790, height: 820 } });
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("request", (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== root)
      errors.push(req.url());
  });
  await p.setContent(
    `<meta charset=utf-8><style>@page{margin:0;size:500px 600px}body{margin:0;font:22px/1.6 DejaVu Sans}.one{height:32px;break-after:page;background:#fc0}.two{padding:86px 42px;break-after:page}</style><div class="one"></div><div class="two">Place name Āl Bū<br>Shāmis in this paragraph.<br>Other name Al Morrah<br>Then Al Bu Shamis.</div>
      <div class="two" dir="rtl">آل بوشامس</div>
      <div class="two" dir="rtl">أين تنتشر قبيلة آل<br>بوشامس؟</div>
      <div class="two">First inter-<br>national meeting.<br><span style="margin-right:150px;">Middle</span>East<br>United<br><br><br><br>States</div>
      <div class="two" style="font-size:6px">${"Archive ".repeat(520)}</div>`,
  );
  const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
  await p.setContent(`<meta charset=utf-8><style>@page{margin:0;size:500px 600px}p{break-after:page}</style>
    ${Array.from({ length: 22 }, (_, i) => "<p>" + (i === 21 ? "Al Bu Shamis" : i === 1 ? "Second page" : "Page " + (i + 1)) + "</p>").join("")}`);
  const longPdf = await p.pdf({ preferCSSPageSize: true });
  await p.goto(root);
  await p.evaluate(
    async (files) => {
      const { createPdfReader } = await import("/reader.js");
      const urls = files.map((bytes) =>
        URL.createObjectURL(
          new Blob([Uint8Array.from(atob(bytes), (ch) => ch.charCodeAt(0))], {
            type: "application/pdf",
          }),
        ),
      );
      window.openReader = async (page, file = 0) => {
        window.controller?.abort();
        window.controller = new AbortController();
        const pane = await createPdfReader({
          url: urls[file],
          page,
          labels: ["Al Bu Shamis", "آل بوشامس"],
          signal: window.controller.signal,
        });
        document.body.replaceChildren(pane);
      };
      await window.openReader();
    },
    [pdf.toString("base64"), longPdf.toString("base64")],
  );
  const at = async (n) =>
    p.waitForFunction(
      (num) =>
        document.querySelector(".pdfNumber:not(:disabled)")?.value ===
        String(num),
      n,
    );
  const active = () => p.locator("mark.pdfCurrent").allTextContents();
  await at(2);
  assert.match((await active()).join(" "), /Āl Bū\s+Shāmis/);
  assert.equal(await p.locator("mark:not(.pdfText mark)").count(), 0);
  assert.doesNotMatch(
    (await p.locator("mark").allTextContents()).join(" "),
    /Morrah/,
  );
  const markedX = () =>
    p
      .locator("mark.pdfCurrent")
      .first()
      .evaluate((m) => {
        const a = m.getBoundingClientRect(),
          c = document.querySelector("canvas").getBoundingClientRect();
        return (a.x - c.x) / c.width;
      });
  assert((await markedX()) > 0.31 && (await markedX()) < 0.38);
  const before = await markedX();
  await p.click(".pdfPlus");
  assert(Math.abs((await markedX()) - before) < 0.005);
  await p.click(".pdfToggle");
  assert.equal(await p.getAttribute(".pdfToggle", "aria-pressed"), "false");
  await p.click(".pdfToggle");
  await p.click(".pdfFind");
  assert.match((await active()).join(" "), /Al Bu Shamis/);
  await p.click(".pdfFind");
  await at(3);
  await p.click(".pdfFindPrev");
  await at(2);
  assert.match((await active()).join(" "), /Al Bu Shamis/);
  await p.click(".pdfFindPrev");
  assert.match((await active()).join(" "), /Āl Bū\s+Shāmis/);
  await p.click(".pdfNext");
  await at(3);
  assert.equal((await active()).join("").normalize("NFKC"), "آلبوشامس");
  await p.click(".pdfFind");
  await at(4);
  assert.equal((await active()).join("").normalize("NFKC"), "آلبوشامس");
  assert.match(await p.innerText(".pdfStatus"), /الموضع 1 من 1/);
  await p.setViewportSize({ width: 320, height: 780 });
  await p.click(".pdfMinus");
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  // Re-query the existing text layer; no reload, canvas replacement,
  // or marks outside the actual document.
  await p.click(".hlTools summary");
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.selectOption(".hlVariant", "0");
  assert.equal(await p.locator("mark").count(), 0);
  await p.selectOption(".hlVariant", "1");
  assert.equal((await active()).join("").normalize("NFKC"), "آلبوشامس");
  const find = async (text) => {
    await p.fill(".hlTerm", text);
    await p.press(".hlTerm", "Enter");
  };
  await p.click(".pdfNext");
  await at(5);
  await p.evaluate(() => {
    window.currentCanvas = document.querySelector("canvas");
  });
  await find("Middle East");
  assert.equal(await p.locator("mark").count(), 0);
  await p.selectOption(".hlMode", "words");
  assert.deepEqual(await p.locator("mark").allTextContents(), [
    "Middle",
    "East",
  ]);
  await p.selectOption(".hlColor", "cyan");
  await p.check(".hlSingle");
  const color = (selector) =>
    p
      .locator(selector)
      .first()
      .evaluate((m) => getComputedStyle(m).backgroundColor);
  const clear = "rgba(0, 0, 0, 0)";
  assert.notEqual(await color("mark.pdfCurrent"), clear);
  assert.equal(await color("mark:not(.pdfCurrent)"), clear);
  await p.click(".pdfToggle");
  assert.equal(await color("mark.pdfCurrent"), clear);
  await p.click(".pdfToggle");
  await p.click(".pdfFind");
  assert.deepEqual(await active(), ["East"]);
  await p.selectOption(".hlMode", "phrase");
  await find("United States");
  assert.equal(await p.locator("mark").count(), 0);
  await find("international meeting");
  assert.deepEqual(await active(), ["inter-", "national meeting"]);
  assert(
    await p.evaluate(
      () => window.currentCanvas === document.querySelector("canvas"),
    ),
  );
  await p.click(".hlReset");
  assert.equal(await p.locator("mark").count(), 0);
  await p.click(".pdfFindPrev");
  await at(4);
  assert.equal((await active()).join("").normalize("NFKC"), "آلبوشامس");
  await p.evaluate(() => window.openReader(1));
  await at(1);
  assert.equal(await p.locator("mark").count(), 0);
  assert.match(await p.innerText(".pdfStatus"), /لا يتوفر نص/);
  await p.click(".pdfFind");
  await at(2);
  await p.click(".hlTools summary");
  await find("Archive");
  await p.click(".pdfFindPrev");
  await at(6);
  assert.match(await p.innerText(".pdfStatus"), /520 من 520/);
  assert.equal(await p.locator("mark").count(), 20);
  await p.click(".pdfFind");
  await at(6);
  assert.match(await p.innerText(".pdfStatus"), /1 من 520/);
  assert.equal(await p.locator("mark").count(), 500);
  await find("No such phrase");
  await p.click(".pdfFind");
  await at(6);
  assert.match(await p.innerText(".pdfStatus"), /تعذّر فحص نصها 1 من 6/);
  assert.equal(await p.locator("mark").count(), 0);
  // Continue after the 20-page scan budget. A direction or term change
  // must start from the current image and discard the old continuation.
  await p.evaluate(() => window.openReader(1, 1));
  const firstBatch = async () => {
    await p.click(".pdfFind");
    await at(1);
    assert.match(await p.innerText(".pdfStatus"), /لمتابعة البحث/);
  };
  const restart = async () => {
    await p.fill(".pdfNumber", "1");
    await p.press(".pdfNumber", "Enter");
    await at(1);
  };
  await firstBatch();
  await p.click(".pdfFind");
  await at(22);
  assert.deepEqual(await active(), ["Al Bu Shamis"]);
  await restart();
  await firstBatch();
  await p.click(".pdfFindPrev");
  await at(22);
  await restart();
  await firstBatch();
  await p.click(".hlTools summary");
  await find("Second page");
  await p.click(".pdfFind");
  await at(2);
  assert.deepEqual(await active(), ["Second page"]);
  assert.equal(await p.locator("mark[aria-current]").count(), 1);
  await p.evaluate(() => window.controller.abort());
  assert.deepEqual(errors, []);
  console.log(
    "PDF overlays, RTL wraps, column boundaries, custom modes, 520 hits, two-way paging and image-only fallback passed",
  );
} finally {
  await browser.close();
  server.close();
}
