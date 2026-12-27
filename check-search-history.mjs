import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const root = process.env.APP_URL || "http://127.0.0.1:4190";
const key = "ear-recent-queries";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 320, height: 800 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(root).origin
      ? r.continue()
      : r.abort(),
  );
  // Exercise submission without running the unrelated archive ingestion suites.
  await p.addInitScript(() => {
    if (location.pathname !== "/") return;
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 16,
        font: "default",
        theme: "classic",
        engines: [{ name: "Crossref", kind: "crossref", enabled: true }],
      }),
    );
  });
  const panel = p.locator(".recentPanel");
  const rows = panel.locator(".recentGrid bdi");
  const stored = () =>
    p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const field = p.locator("#searchForm input, #query").first();
  async function open(path = "/") {
    await p.goto(new URL(path, root).href, { waitUntil: "domcontentloaded" });
    await panel.waitFor({ state: "attached" });
    assert.equal(await field.getAttribute("aria-expanded"), "false");
  }
  async function submit(term) {
    await field.fill(term);
    await field.press("Enter");
    assert.equal(await panel.isVisible(), false);
  }
  async function list(expected) {
    await field.click();
    await panel.waitFor();
    assert.deepEqual(await rows.allTextContents(), expected);
    assert.equal(await field.getAttribute("aria-expanded"), "true");
    assert.ok(
      await panel.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return (
          rect.left >= 0 &&
          rect.right <= innerWidth &&
          el.scrollWidth <= el.clientWidth
        );
      }),
    );
  }
  await open();
  await list([]);
  await p.locator("h1").first().click();
  assert.equal(await panel.isVisible(), false);
  const arabic = "إمارة الشارقة";
  await submit(arabic);
  await open("/research.html");
  await list([arabic]);
  await submit("Gulf History");
  await submit("  GULF   History  ");
  const english = "GULF History";
  assert.deepEqual(await stored(), {
    enabled: true,
    titles: [english, arabic],
  });
  await open("/?q=external");
  assert.equal(await field.inputValue(), "external");
  await list([english, arabic]);
  await field.fill("امارة");
  assert.deepEqual(await rows.allTextContents(), [arabic]);
  await field.press("ArrowDown");
  assert.ok(await field.getAttribute("aria-activedescendant"));
  await field.press("Escape");
  assert.equal(await field.inputValue(), "امارة");
  assert.equal(await panel.isVisible(), false);
  await field.press("ArrowDown");
  await field.press("ArrowUp");
  await field.press("Enter");
  assert.equal(await field.inputValue(), arabic);
  assert.deepEqual((await stored()).titles, [arabic, english]);
  await open("/research.html#q=inbound");
  assert.equal(await field.inputValue(), "inbound");
  await list([arabic, english]);
  await rows.nth(1).click();
  assert.equal(await field.inputValue(), english);
  assert.deepEqual((await stored()).titles, [english, arabic]);
  await list([english, arabic]);
  await panel.locator(".recentRemove").first().click();
  assert.deepEqual(await rows.allTextContents(), [arabic]);
  await panel.locator(".recentToggle").click();
  await open();
  await list([arabic]);
  assert.equal(
    await panel.locator(".recentToggle").getAttribute("aria-checked"),
    "false",
  );
  await submit("private");
  assert.deepEqual(await stored(), { enabled: false, titles: [arabic] });
  await list([arabic]);
  await panel.locator(".recentClear").click();
  assert.deepEqual(await stored(), { enabled: false, titles: [] });
  await panel.locator(".recentToggle").click();
  assert.equal(await stored(), null);

  const literal = "<img src=x onerror=alert(1)>";
  await p.evaluate(
    ([k, title]) =>
      localStorage.setItem(
        k,
        JSON.stringify({
          titles: [
            null,
            title,
            ...Array.from({ length: 45 }, (_, i) => String(i)),
          ],
        }),
      ),
    [key, literal],
  );
  // Positioned category icons must not cover the lower rows on small screens.
  await open();
  await field.focus();
  await panel.waitFor();
  await panel.scrollIntoViewIfNeeded();
  assert.ok(
    await panel.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      for (let y = rect.top + 15; y < rect.bottom - 15; y += 15) {
        for (let x = rect.left + 15; x < rect.right - 15; x += 15) {
          if (!el.contains(document.elementFromPoint(x, y))) return false;
        }
      }
      return true;
    }),
  );
  await open("/research.html");
  await field.focus();
  assert.equal(await rows.count(), 40);
  assert.equal(await rows.first().textContent(), literal);
  assert.equal(await panel.locator("img").count(), 0);
  await submit("كتاب");
  assert.equal((await stored()).titles.length, 40);
  await field.press("ArrowDown");
  await field.press("Shift+Delete");
  assert.equal((await stored()).titles[0], literal);
  await p.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
  });
  await open("/research.html");
  await submit(arabic);
  await list([arabic]);
  assert.match(await panel.locator("small").textContent(), /لهذه الصفحة فقط/);
  assert.deepEqual(errors, []);
  console.log(
    "Recent queries passed on both search pages, including mobile and storage fallback.",
  );
} finally {
  await browser.close();
}
