import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { messages } from "./ui-locales/library.js";

const root = (process.env.APP_URL || "http://127.0.0.1:4190").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const errors = [];
try {
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 840 },
  });
  page.setDefaultTimeout(45000);
  page.on("pageerror", (e) => errors.push(e.message));
  const openAlex = "https://openalex.org/W1";
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(root).origin) return route.continue();
    if (url.hostname !== "api.openalex.org") return route.abort();
    // Saving a citation must not require an abstract.
    return route.fulfill({
      json: {
        meta: { count: 1 },
        results: [
          { id: openAlex, title: "An affiliated work", publication_year: 2023 },
        ],
      },
      headers: { "access-control-allow-origin": "*" },
    });
  });

  const project = "المصادر الأكاديمية والوثائق";
  const dialog = page.locator("dialog.libDialog[open]");
  const save = async (container, first = false) => {
    await container.locator(".librarySave").click();
    if (first) await dialog.locator("input[name=name]").fill(project);
    await dialog.locator("button[type=submit]").click();
    assert.equal(
      await dialog.locator(".libSuccess").innerText(),
      messages.saved[0],
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };

  // One book in two syllabi has two independent locators.
  await page.goto(root + "/#academic?tab=works&q=978-0-262-55042-0");
  const readings = page.locator("#academicResults .academicWork section");
  await readings.nth(1).waitFor();
  await save(readings.first(), true);
  await save(readings.nth(1));

  await page.goto(root + "/#academic?tab=works&org=ndc-ae&year=2025");
  const downloads = readings.locator(".academicDownloads a");
  await downloads.nth(1).waitFor();
  const pdfURLs = await downloads.evaluateAll((links) =>
    links.map((a) => a.href),
  );
  await save(readings);

  await page.goto(root + "/#academic?tab=journals&q=2812-5509");
  const journal = page.locator("#academicResults .journalCard");
  assert.equal(await journal.locator("h3").innerText(), "Arcades of Medicine");
  await save(journal);
  await page.goto(root + "/#academic?q=" + encodeURIComponent("شرطة دبي"));
  await page
    .locator('[data-org="dubai-police"] .academicResearch summary')
    .click();
  await save(page.locator(".affiliatedWork"));

  await page.goto(root + "/research.html");
  await page.locator('[data-query^="صحف"]').click();
  const firstPage = page.locator("#results .card .actions").first();
  const pageURL = await firstPage.locator("a").getAttribute("href");
  await save(firstPage);

  // Actions for later matches are created only when the reader expands them.
  const search = async (query) => {
    await page.fill("#query", query);
    await page.click("#question button");
    await page.locator("#status:not(:empty)").waitFor({ timeout: 120000 });
    assert.equal(await page.innerText("#feedback"), "");
  };
  await search("خور المدفق");
  const more = page.locator("#results .card .morePages").first();
  await more.locator("summary").click();
  const laterPage = more.locator(".actions").first();
  const laterURL = await laterPage.locator("a").getAttribute("href");
  await save(laterPage);
  await search(
    "احصر لي الكتب والمراجع التي تناقش موضوع التخطيط الوطني الإستراتيجي",
  );
  const reference = page.locator(".readingList li").first();
  const referenceURL = await reference
    .locator("a")
    .first()
    .getAttribute("href");
  await save(reference);

  // Verify the persisted fields across both pages via the user's own backup.
  await page.goto(root + "/#library");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#library button.libBackup").click(),
  ]);
  const { projects } = JSON.parse(await readFile(await file.path(), "utf8"));
  assert.equal(projects.length, 1);
  assert.equal(projects[0].name, project);
  const records = projects[0].items.map(({ record }) => record);
  assert.equal(records.length, 8);
  const courses = records.filter((r) => r.isbn === "9780262550420");
  assert.equal(courses.length, 2);
  assert.notEqual(courses[0].locator, courses[1].locator);
  assert(courses.every((r) => r.year === "" && r.brief.length === 5));
  const issue = records.find((r) =>
    r.refs.some(([, url]) => url === pdfURLs[0]),
  );
  assert.equal(issue.year, "2025");
  assert(issue.refs.some(([, url]) => url === pdfURLs[1]));
  const serial = records.find((r) => r.title === "Arcades of Medicine");
  assert(serial.issn.includes("2812-5509"));
  assert.equal(serial.brief.length, 5);
  assert.equal(records.find((r) => r.url === openAlex)?.year, "2023");
  assert.equal(records.find((r) => r.url === pageURL)?.page, "9");
  assert(records.find((r) => r.url === laterURL)?.page);
  assert(records.some((r) => r.url === referenceURL));
  assert.deepEqual(errors, []);
  console.log(
    "Library saves from academic and full-text research results passed.",
  );
} catch (error) {
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
