import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 375, height: 800 },
  });
  p.setDefaultTimeout(45000);
  // The subject can have several translated aliases. Track every request,
  // and use one version of the same work for the whole batch.
  const requests = [];
  let edition = 1;
  await p.addInitScript(() =>
    localStorage.setItem(
      "ear-settings",
      JSON.stringify({
        revision: 16,
        theme: "classic",
        font: "default",
        engines: [{ kind: "library", name: "Open Library", enabled: true }],
      }),
    ),
  );
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route(/^https:/, (route) => {
    if (new URL(route.request().url()).hostname !== "openlibrary.org")
      return route.abort();
    requests.push(new URL(route.request().url()).searchParams.get("q"));
    return route.fulfill({
      json: {
        docs: [
          {
            title: "Duty " + edition,
            key: "/works/D" + edition,
            author_name: ["Writer"],
          },
        ],
      },
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await p.goto(process.env.APP_URL || "http://localhost:3000");
  await p.fill("#hero input", "Duty");
  await p.press("#hero input", "Enter");
  await p.waitForSelector(".retry:enabled");
  const initial = [...requests].sort();
  assert.ok(initial.includes("Duty"));
  assert.equal(new Set(initial).size, initial.length);
  await p.click("#remember");
  await p.getByText("تم الحفظ في المحفوظات").waitFor();
  await p.reload();
  await p.click("#saved");
  await p.click(".openSearch");
  assert.deepEqual([...requests].sort(), initial);
  assert.equal(
    await p.locator("article strong").first().textContent(),
    "Duty 1",
  );
  edition = 2;
  await p.click(".retry");
  await p.getByText("تم الحفظ في المحفوظات").waitFor();
  assert.deepEqual(requests.slice(initial.length).sort(), initial);
  assert.equal(
    await p.locator("article strong").first().textContent(),
    "Duty 2",
  );
  await p.click("#saved");
  await p.context().setOffline(true);
  await p.click("[data-update-search]");
  assert.equal(
    await p.locator("article strong").first().textContent(),
    "Duty 2",
  );
  assert.match(await p.locator("#online").innerText(), /احتفظنا/);
  assert.equal(requests.length, initial.length * 2);
  await p.click("#saved");
  p.on("dialog", (d) => d.accept());
  await p.click("[data-delete-search]");
  await p.waitForSelector(".historyEntry", { state: "detached" });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
