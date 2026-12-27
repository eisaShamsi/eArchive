import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chromium } from "playwright-core";
import { markedExcerpt, searchHeading } from "./position-links.js";

const root = process.env.APP_URL || "http://127.0.0.1:4190";
const question = "اين تنتشر قبيلة آل بوشامس؟";
assert.match(searchHeading("<mark>اسم</mark>"), /&lt;mark&gt;/);
assert.match(
  markedExcerpt("Āl Bū\nShāmis and Āl Morrah", ["Al Bu Shamis"]),
  /<mark[^>]+>Āl Bū\nShāmis<\/mark> and Āl Morrah$/,
);

// The page hit comes from the packaged full-text index. Build a small
// local coordinate file so no scan, layout or network is required in CI.
const id = "in.ernet.dli.2015.206962";
const xml =
  "<BODY>" +
  '<OBJECT width="3769" height="5311"/>'.repeat(958) +
  `<OBJECT width="3769" height="5311">
    <LINE><WORD coords="787,731,3120,665">context</WORD>
    <WORD coords="3228,731,3310,665">Āl</WORD><WORD coords="3340,731,3449,665">Bū</WORD></LINE>
    <LINE><WORD coords="787,866,1079,800">Shāmis</WORD>
    <WORD coords="1110,866,2510,800">context</WORD>
    <WORD coords="2573,866,2650,800">Al</WORD><WORD coords="2670,866,2850,800">Morrah</WORD></LINE>
    </OBJECT></BODY>`;
function fixture(input) {
  const built = spawnSync(
    "python3",
    [
      "-c",
      "import sys,word_layout;sys.stdout.buffer.write(word_layout.extract(sys.stdin.buffer.read(),959)[0])",
    ],
    { input },
  );
  assert.equal(built.status, 0, String(built.stderr));
  const geometry = built.stdout;
  const key = createHash("sha256").update(geometry).digest("hex").slice(0, 24);

  return { key, geometry };
}
const good = fixture(xml);
const bad = fixture(xml.replace('height="5311">', 'height="3769">'));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 1280, height: 950 },
  });
  p.setDefaultTimeout(60000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    if (window.top !== window) return;
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 16,
        sourcePreview: true,
        theme: "classic",
        font: "default",
        engines: [{ kind: "fulltext", name: "fulltext", enabled: true }],
      }),
    );
  });
  let layout = good;
  await p.route("**/*", async (route) => {
    const { key, geometry } = layout;
    const u = new URL(route.request().url());
    if (u.pathname.endsWith("/indices/pilot/locations.json"))
      return route.fulfill({
        json: { volumes: { [id]: [key, geometry.length, 959] } },
      });
    if (u.origin === new URL(root).origin || u.protocol === "blob:")
      return route.continue();
    if (u.pathname.endsWith("/" + key + ".bin"))
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        body: geometry,
      });
    if (u.pathname.endsWith("/" + id + "/page/n958_w1600.jpg"))
      return route.fulfill({
        contentType: "image/svg+xml",
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="3769" height="5311"/>`,
      });
    if (u.pathname.startsWith("/embed/"))
      return route.fulfill({ contentType: "text/html", body: "Reader" });
    return route.abort();
  });
  await p.goto(root);
  await p.fill("#searchForm input", question);
  await p.press("#searchForm input", "Enter");
  const item = p
    .locator("article")
    .filter({ hasText: "صورة 959" })
    .first()
    .locator(".item");
  await item.waitFor();
  // Changing the draft input must not change the submitted question.
  await p.fill("#searchForm input", "سؤال آخر");
  await item.click();
  const marks = p.locator(".inlineInk .pvCurrent");
  await marks.first().waitFor();
  async function plainHeading(selector) {
    const heading = p.locator(selector + " .searchScope strong");
    assert.equal(await heading.textContent(), question);
    assert(
      await heading.evaluate(
        (e) =>
          parseFloat(getComputedStyle(e).fontSize) >= 22 &&
          parseInt(getComputedStyle(e).fontWeight) >= 700,
      ),
    );
    assert.equal(
      await p.locator("mark, .pvMark:not(.inlineInk > *, #pvInk > *)").count(),
      0,
    );
  }
  await plainHeading("#resultScope");
  await plainHeading("dialog[open]");
  assert.match(await p.innerText(".inlineCaption"), /Al Bu Shamis/);
  for (const width of [1280, 375]) {
    await p.setViewportSize({ width, height: 850 });
    assert(
      await p
        .locator("dialog[open]")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    const boxes = await marks.evaluateAll((nodes) =>
      nodes.map((n) => {
        const sheet = n.parentElement.getBoundingClientRect(),
          rect = n.getBoundingClientRect();
        return [
          (rect.x - sheet.x) / sheet.width,
          (rect.y - sheet.y) / sheet.height,
          rect.width / sheet.width,
        ];
      }),
    );
    assert.equal(boxes.length, 2);
    for (const [i, x, y] of [
      [0, 3228, 665],
      [1, 787, 800],
    ]) {
      assert(Math.abs(boxes[i][0] - x / 3769) < 0.01);
      assert(Math.abs(boxes[i][1] - y / 5311) < 0.01);
      assert(boxes[i][2] < 0.1);
    }
  }
  await p.click(".inlineTools .toggle");
  assert.equal(await marks.first().isVisible(), false);
  await p.click(".inlineTools .toggle");
  await p.click(".scanSwitch");
  await p.locator(".sourceStage iframe").waitFor();
  assert.equal(await marks.count(), 0);
  await p.click(".scanSwitch");
  await marks.first().waitFor();
  await p.click(".openMarks");
  await p.waitForSelector("#pvInk:not([hidden]) .pvCurrent");
  await plainHeading("#pvScope");
  assert.equal(await p.locator("#pvInk .pvCurrent").count(), 2);
  assert.equal(await p.innerText("#pvCursor"), "1 / 1");
  await p.click("#pvClose");
  await p.click("#close");
  layout = bad;
  await item.click();
  await p.locator(".sourceStage iframe").waitFor();
  assert.match(await p.innerText(".scanState"), /دون تأشير/);
  assert.equal(await p.locator(".pvMark,mark").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Document-only marks, wrapped scan, plain headings and fallback passed",
  );
} finally {
  await browser.close();
}
