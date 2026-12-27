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
    `<meta charset=utf-8><style>@page{margin:0;size:500px 600px}body{margin:0;font:22px/1.6 DejaVu Sans}.one{height:32px;break-after:page;background:#fc0}.two{padding:86px 42px;break-after:page}</style><div class="one"></div><div class="two">Place name Āl Bū<br>Shāmis in this paragraph.<br>Other name Al Morrah<br>Then Al Bu Shamis.</div><div class="two" dir="rtl">آل بوشامس</div>`,
  );
  const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
  await p.goto(root);
  await p.evaluate(async (bytes) => {
    const { createPdfReader } = await import("/reader.js");
    const url = URL.createObjectURL(
      new Blob([Uint8Array.from(atob(bytes), (ch) => ch.charCodeAt(0))], {
        type: "application/pdf",
      }),
    );
    window.openReader = async (page) => {
      window.controller?.abort();
      window.controller = new AbortController();
      const pane = await createPdfReader({
        url,
        page,
        labels: ["Al Bu Shamis", "آل بوشامس"],
        signal: window.controller.signal,
      });
      document.body.replaceChildren(pane);
    };
    await window.openReader();
  }, pdf.toString("base64"));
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
  await p.click(".pdfNext");
  await at(3);
  assert.equal((await active()).join("").normalize("NFKC"), "آلبوشامس");
  await p.setViewportSize({ width: 340, height: 780 });
  await p.click(".pdfMinus");
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.evaluate(() => window.openReader(1));
  await at(1);
  assert.equal(await p.locator("mark").count(), 0);
  assert.match(await p.innerText(".pdfStatus"), /لا يتوفر نص/);
  await p.click(".pdfFind");
  await at(2);
  await p.evaluate(() => window.controller.abort());
  assert.deepEqual(errors, []);
  console.log(
    "Digital PDF, wrapped aliases, Arabic, page anchors and image-only fallback passed",
  );
} finally {
  await browser.close();
  server.close();
}
