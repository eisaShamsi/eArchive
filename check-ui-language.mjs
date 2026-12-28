import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { locales, translations } from "./ui-language.js";

const slots = (text) => [...text.matchAll(/\{\d+\}/g)].map((m) => m[0]).sort();
assert.equal(
  new Set(translations.map((row) => row[0].trim().replace(/\s+/gu, " "))).size,
  translations.length,
  "Duplicate interface messages",
);
for (const row of translations) {
  assert.equal(row.length, locales.length, row[0]);
  for (const text of row) {
    assert(text.trim(), row[0]);
    assert.deepEqual(slots(text), slots(row[0]), row[0]);
  }
}
const root = process.env.APP_URL || "http://127.0.0.1:4190";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const context = await browser.newContext({
    serviceWorkers: "block",
    viewport: { width: 390, height: 820 },
  });
  const errors = [];
  context.on("page", (page) =>
    page.on("pageerror", (e) => errors.push(e.message)),
  );
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === new URL(root).origin
      ? route.continue()
      : route.abort(),
  );
  const p = await context.newPage();
  p.setDefaultTimeout(45000);
  await p.goto(root + "/", { waitUntil: "domcontentloaded" });
  const pick = async (code) => p.selectOption("#uiLanguage", code);
  const first = async () => p.locator("nav button").first().innerText();
  // The brand stays in Arabic, including when the page direction is LTR.
  const checkBrand = async (selector = "header .brand") => {
    const mark = p.locator(selector);
    const shape = await mark.evaluate(async (el) => {
      await document.fonts.ready;
      const icon = el.querySelector("img");
      await icon.decode();
      const label = el.querySelector("span"),
        sub = el.querySelector("small");
      return {
        name: label.firstChild.textContent.trim(),
        subtitle: sub.innerText,
        dir: getComputedStyle(el).direction,
        locale: el.lang,
        quillRight:
          icon.getBoundingClientRect().left >=
          label.getBoundingClientRect().right - 1,
        stacked:
          sub.getBoundingClientRect().height > 0 &&
          sub.getBoundingClientRect().top > label.getBoundingClientRect().top,
      };
    });
    assert.deepEqual(shape, {
      name: "أرشيف عيسى",
      subtitle: "eArchive",
      dir: "rtl",
      locale: "ar",
      quillRight: true,
      stacked: true,
    });
    assert.match(await p.title(), /أرشيف عيسى/);
    assert.match(await p.innerText("footer"), /أرشيف عيسى/);
  };
  const userTerm = "الكتب";
  await p.waitForSelector("#uiLanguage");
  assert.equal(await first(), "الرئيسة");
  await p.selectOption("#language", "ara");
  await p.fill("#searchForm input", userTerm);
  const checkWidth = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "Horizontal overflow at " + JSON.stringify(p.viewportSize()),
    );
  for (const [code, home, width] of [
    ["en", "Home", 1360],
    ["fr", "Accueil", 390],
    ["zh", "首页", 320],
    ["es", "Inicio", 375],
    ["ar", "الرئيسة", 320],
  ]) {
    await p.setViewportSize({ width, height: 830 });
    await pick(code);
    assert.equal(await first(), home);
    assert.equal(
      await p.getAttribute("html", "dir"),
      code === "ar" ? "rtl" : "ltr",
    );
    assert.equal((await p.getAttribute("html", "lang")).split("-")[0], code);
    assert.equal(await p.inputValue("#settingsLanguage"), code);
    assert.equal(await p.inputValue("#language"), "ara");
    assert.equal(await p.inputValue("#searchForm input"), userTerm);
    if (code !== "ar")
      assert.doesNotMatch(await p.textContent("#scope"), /[ء-ي]/);
    await checkBrand();
    await checkWidth();
  }
  await pick("fr");
  await p.click("#about");
  await checkBrand(".aboutBrand");
  assert.equal(await p.innerHTML("#brand"), await p.innerHTML(".aboutBrand"));
  await p.click("#close");
  await p.click("#toggleAdvanced");
  await p.fill("#countriesBox input[type=search]", "Allemagne");
  const country = p.locator('#countriesBox input[value="DE"]');
  await country.check();
  assert.match(await p.innerText("#countriesBox .chips"), /Allemagne/);
  await pick("es");
  assert.match(await p.innerText("#countriesBox .chips"), /Alemania/);
  assert(await country.isChecked());
  await p.click("#settings");
  await p.selectOption("#settingsLanguage", "en");
  assert.equal(await p.inputValue("#uiLanguage"), "en");
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.waitForSelector("#uiLanguage");
  assert.equal(await first(), "Home");
  await p.goto(root + "/research.html", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#uiLanguage");
  assert.equal(await p.inputValue("#uiLanguage"), "en");
  const query = "خور المدفق";
  await p.fill("#query", query);
  await p.click("#question button");
  await p.locator(".seePositions").first().waitFor();
  const title = await p.locator(".resultTitle").first().textContent();
  for (const code of ["fr", "es", "zh", "ar", "en"]) {
    await pick(code);
    assert.equal(await p.inputValue("#query"), query);
    assert.equal(
      await p.locator(".searchScope strong").first().textContent(),
      query,
    );
    assert.equal(await p.locator(".resultTitle").first().textContent(), title);
    if (code !== "ar") {
      assert.doesNotMatch(await p.textContent("#status"), /[ء-ي]/);
      assert.doesNotMatch(await p.textContent("#digest"), /بدائل/);
      assert.doesNotMatch(
        await p.locator(".seePositions").first().textContent(),
        /[ء-ي]/,
      );
    }
    await checkBrand();
    await checkWidth();
  }
  await p.locator(".seePositions").first().click();
  await p.waitForSelector(".pvCurrent");
  assert.doesNotMatch(
    (await p.getAttribute("#pvClose", "aria-label")) || "",
    /[ء-ي]/,
  );
  assert.deepEqual(errors, []);
  console.log(
    locales.join(", "),
    translations.length,
    "translation rows, fixed bilingual identity, mobile/desktop, query, filters, storage, results and viewer passed",
  );
} finally {
  await browser.close();
}
