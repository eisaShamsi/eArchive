import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import {
  positionInventory,
  publishedLayouts,
  renderPositions,
  scanInventory,
} from "./position-coverage.js";
import { textParts } from "./local-ocr.js";

const rows = [
  ["news", "scans.1", "N", "1904", 6],
  ["magazine", "scans.2", "M", "1921", 9],
];
const text = {
  checked: {},
  parts: [
    {
      updated: "2026-01-02",
      name: "fixture",
      volumes: [
        ...rows,
        ["bombay", "scans.1", "Another title", "1904", 6],
        ["frUS", "frus1", "FRUS", "1930", 10],
        [
          "publisher",
          "pdf",
          "Report",
          "2000",
          8,
          "https://example.com/file.pdf",
          "publisher",
        ],
        ["news", "/bad", "Bad", "1915", 4],
        ["news", "absent", "Empty", "1915", 0],
      ],
    },
  ],
};
const scan = scanInventory([{ volumes: [...text.parts[0].volumes, null] }]);
const entry = [
  "1234567890abcdef12345678",
  5000,
  6,
  41,
  [
    [0, 2],
    [4, 5],
  ],
];
const positions = {
  version: 1,
  pages: 6,
  words: 82,
  volumes: { "scans.1": entry, "layout-only": entry },
};
const published = publishedLayouts(positions);
assert.deepEqual(positionInventory(scan, published), {
  texts: 2,
  ready: 1,
  pending: 1,
  images: 15,
  pendingImages: 9,
  pages: 3,
  words: 41,
  unmarked: 3,
});
assert.throws(() => publishedLayouts({ ...positions, words: 41 }));
assert.throws(() =>
  publishedLayouts({
    ...positions,
    volumes: {
      a: [
        ...entry.slice(0, 4),
        [
          [0, 2],
          [1, 5],
        ],
      ],
    },
  }),
);
assert.throws(() =>
  scanInventory([{ volumes: [rows[0], ["test", "scans.1", "bad", "", 8]] }]),
);
const mismatch = new Map([["scans.1", 22]]);
assert.throws(() => positionInventory(mismatch, published));
for (const [input, index, sample] of [
  [mismatch, published, false],
  [null, published, false],
  [scan, published, true],
  [scan, null, false],
]) {
  const view = {};
  renderPositions(view, input, index, sample);
  assert.match(view.innerHTML, /تعذّرت المقارنة/);
  assert.doesNotMatch(view.innerHTML, /مواد تنتظر/);
}
console.log(
  "Distinct OCR materials, edition alignment, ranges and offline fallback passed.",
);

if (process.env.APP_URL) {
  const base = new URL(process.env.APP_URL);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const p = await browser.newPage({
      serviceWorkers: "block",
      viewport: { width: 360, height: 850 },
    });
    const errors = [],
      reads = [];
    p.on("pageerror", (e) => errors.push(e.message));
    let offline = false;
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin === base.origin) return r.continue();
      const headers = { "access-control-allow-origin": "*" };
      if (u.pathname.endsWith("/text-index/text.json"))
        return r.fulfill({ json: text, headers });
      if (u.pathname.endsWith("/layout-index/positions.json")) {
        reads.push(u.href);
        if (!offline) return r.fulfill({ json: positions, headers });
      }
      return r.abort();
    });
    await p.goto(new URL("#indexing", base).href, {
      waitUntil: "domcontentloaded",
    });
    const panel = p.locator("#boxCounts");
    await panel.locator("dl").waitFor();
    const available = scanInventory(textParts(text.parts));
    assert.deepEqual(
      await panel.locator("dd:first-of-type").allTextContents(),
      [available.size, 1, available.size - 1].map((v) =>
        v.toLocaleString("en-US"),
      ),
    );
    assert.match(await panel.textContent(), /41 موضع كلمة/);
    for (const width of [360, 768, 1440]) {
      await p.setViewportSize({ width, height: 850 });
      assert(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth));
    }
    assert.equal(reads.length, 1);
    offline = true;
    await p.click("#reloadIndex");
    await panel.getByText(/عيّنة الإحداثيات المرفقة/).waitFor();
    assert.equal(await panel.locator("dd").count(), 0);
    assert.equal(reads.length, 2);
    assert.deepEqual(errors, []);
    console.log(
      "Responsive coverage panel, single manifest request and offline sample labels passed.",
    );
  } finally {
    await browser.close();
  }
}
