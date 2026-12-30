import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { localSummary, translateSummary, chunks } from "./summary-language.js";
import { locales } from "./ui-language.js";
import editorial from "./ui-locales/summaries.js";
import notices from "./ui-locales/summary-notices.js";
import genealogy, {
  arabicDescriptions,
} from "./ui-locales/genealogy-summaries.js";
import records from "./genealogy/records.js";
import { referencesFor } from "./planning-references.js";
import { normalize } from "./sources.js";

const topic = "التخطيط الوطني الإستراتيجي";
const references = referencesFor(topic);
const signal = new AbortController().signal;
const fill = (text) =>
  text.replaceAll("{0}", "373").replaceAll("{1}", "FO 123");
for (const [index, locale] of locales.entries()) {
  for (const row of [...editorial, ...notices, ...genealogy]) {
    assert.equal(row.length, locales.length);
    assert(row[index]?.trim());
    const expected = (index === 0 && arabicDescriptions[row[0]]) || row[index];
    assert.equal(
      localSummary({ summary: fill(row[0]) }, locale),
      fill(expected),
    );
  }
  for (const { reference, description } of records) {
    const summary = [description, reference].filter(Boolean).join(" · ");
    if (!summary) continue;
    const output = localSummary(
      { reference, summary, format: "genealogy" },
      locale,
    );
    assert.ok(output, summary);
    if (reference) assert(output.endsWith(reference));
  }
  for (const ref of references) assert(localSummary(ref, locale)?.trim());
}
const long = "نص عربي. 中文。 Latin text 🗺️ ".repeat(1000);
assert.equal(chunks(long).join(""), long);
assert.ok(chunks(long).every((x) => encodeURIComponent(x).length <= 4100));
const summary = "The project studies records from the public archive.";
const book = Object.freeze({
  summary,
  language: "ar",
  title: "Original title",
  url: "https://example.org",
  publicSummary: true,
});
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = () => {
    throw Error("Unexpected translation request");
  };
  assert.equal(normalize(book, "json").publicSummary, undefined);
  assert.equal(normalize(book, "crossref").publicSummary, true);
  assert.equal(
    await translateSummary(normalize(book, "json"), "fr", true, signal),
    undefined,
  );
  assert.equal(await translateSummary(book, "ar", false, signal), undefined);
  assert.equal(
    (await translateSummary(book, "en", false, signal)).text,
    summary,
  );
  for (const text of [
    "Contact: user@domain.org",
    "Read https://example.org/book",
    "Read HTTPS://EXAMPLE.ORG",
    "www.example.org",
  ])
    assert.equal(
      await translateSummary({ ...book, summary: text }, "fr", true, signal),
      undefined,
    );
  let destroyed = 0;
  globalThis.LanguageDetector = {
    availability: async () => "available",
    create: async () => ({
      detect: async () => [{ confidence: 0.95, detectedLanguage: "en" }],
      destroy() {
        destroyed++;
      },
    }),
  };
  globalThis.Translator = {
    availability: async () => "available",
    create: async (opts) => {
      assert.equal(opts.sourceLanguage, "en");
      assert.equal(opts.targetLanguage, "ar");
      return {
        translate: async () => "يدرس المشروع سجلات من الأرشيف العام.",
        destroy() {
          destroyed++;
        },
      };
    },
  };
  const translated = await translateSummary(book, "ar", true, signal);
  assert.equal(translated.machine, true);
  assert.match(translated.text, /الأرشيف/);
  assert.equal(destroyed, 2);
  assert.equal(book.summary, summary);
  globalThis.LanguageDetector.create = async () => ({
    detect: async () => [{ confidence: 0.999, detectedLanguage: "pt" }],
  });
  delete globalThis.Translator;
  assert.equal(
    await translateSummary(
      { summary: "Esta pesquisa sobre cidades brasileiras." },
      "es",
      false,
      signal,
    ),
    undefined,
  );
} finally {
  globalThis.fetch = originalFetch;
  delete globalThis.Translator;
  delete globalThis.LanguageDetector;
}
const root = process.env.APP_URL || "http://127.0.0.1:4190";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 390, height: 840 },
  });
  const errors = [],
    requests = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    Object.defineProperty(globalThis, "LanguageDetector", {
      value: undefined,
      configurable: true,
    });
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
  const translations = {
    ar: "يدرس المشروع سجلات من الأرشيف العام.",
    fr: "Le projet étudie des documents des archives publiques.",
    es: "El proyecto estudia registros del archivo público.",
    "zh-CN": "该项目研究公共档案馆的记录。",
  };
  const headers = { "access-control-allow-origin": "*" };
  let fail = true;
  let abstract = summary;
  await p.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (u.origin === new URL(root).origin) return r.continue();
    if (u.hostname === "api.crossref.org")
      return r.fulfill({
        json: {
          message: {
            "total-results": 1,
            items: [
              {
                title: [book.title],
                author: [{ given: "A", family: "B" }],
                DOI: "10.1234/abcd",
                type: "journal-article",
                language: "ar",
                abstract,
              },
            ],
          },
        },
        headers,
      });
    if (u.hostname !== "translate.googleapis.com") return r.abort();
    const target = u.searchParams.get("tl");
    requests.push([
      u.searchParams.get("q"),
      target,
      r.request().headers().referer,
    ]);
    if (target === "fr")
      await new Promise((resolve) => setTimeout(resolve, 350));
    if (target === "es" && fail) return r.fulfill({ status: 503, headers });
    return r.fulfill({
      json: [[[translations[target], summary]], null, "en"],
      headers,
    });
  });
  const change = (locale) =>
    p.evaluate(
      (locale) =>
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: "ear-ui-language",
            newValue: locale,
          }),
        ),
      locale,
    );
  await p.goto(root + "/?q=Original%20title", {
    waitUntil: "domcontentloaded",
  });
  await p.locator(".item").filter({ hasText: book.title }).first().click();
  const box = p.locator("#recordSummary");
  const content = box.locator(":scope > p");
  const overview = box.locator(".summaryText");
  await content.getByText(translations.ar, { exact: true }).waitFor();
  assert.equal(await box.locator("details p").textContent(), summary);
  assert.match(await box.locator("small").textContent(), /ترجمة/);
  await change("en");
  await content.getByText(summary, { exact: true }).waitFor();
  assert.equal(await box.locator("small").count(), 0);
  const pending = p.waitForRequest((r) => r.url().includes("tl=fr"));
  await change("fr");
  await pending;
  assert.equal(await box.getAttribute("data-summary-kind"), "catalogue");
  assert.match(await overview.textContent(), /fiche|notice|catalogue/i);
  // A local fallback must remain visible during network translation.
  await change("en");
  await content.getByText(summary, { exact: true }).waitFor();
  await p.waitForTimeout(400);
  assert.equal(await overview.textContent(), summary);
  await change("zh");
  await content.getByText(translations["zh-CN"], { exact: true }).waitFor();
  await p.waitForTimeout(450);
  assert.equal(await content.textContent(), translations["zh-CN"]);
  await change("es");
  await box.getByRole("button", { name: "Reintentar" }).waitFor();
  assert.equal(await box.getAttribute("data-summary-kind"), "catalogue");
  assert.match(await overview.textContent(), /ficha|catálogo/i);
  fail = false;
  await box.locator("button").click();
  await content.getByText(translations.es, { exact: true }).waitFor();
  assert.equal(await box.getAttribute("dir"), "ltr");
  assert((await p.innerText("#recordTitle")).includes(book.title));
  assert(requests.every(([q, , referrer]) => q === summary && !referrer));
  const count = requests.length;
  await p.evaluate(() =>
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "ear-settings",
        newValue: JSON.stringify({ onlineSummaries: false }),
      }),
    ),
  );
  await box.locator("button").waitFor();
  await change("ar");
  await box.locator("details summary").click();
  assert.equal(await box.locator("details p").innerText(), summary);
  assert.equal(requests.length, count);
  abstract = [
    "تبحث هذه الدراسة في السجلات المتاحة في الأرشيف.",
    ...Array(16).fill("أُرفقت بالبحث فهارس للأسماء والمناطق."),
    "تظهر النتائج اختلافًا بين السجلات المنشورة وصور الأصول.",
  ].join(" ");
  await p.goto(root + "/?q=Original%20title", {
    waitUntil: "domcontentloaded",
  });
  await p.locator(".item").filter({ hasText: book.title }).first().click();
  await box.locator("details summary").waitFor();
  assert.equal(await box.getAttribute("data-summary-kind"), "abstract");
  assert.match(await overview.textContent(), /تبحث.* … .*النتائج/);
  await box.locator("details summary").click();
  assert.equal(await box.locator("details p").innerText(), abstract);
  assert.equal(requests.length, count);
  await p.goto(
    root +
      "/research.html#q=" +
      encodeURIComponent("احصر لي الكتب والمراجع التي تناقش موضوع " + topic),
    { waitUntil: "domcontentloaded" },
  );
  const list = p.locator(".readingList .referenceSummary");
  await list.first().waitFor();
  for (const locale of locales) {
    await change(locale);
    await p.waitForFunction(
      (lang) => document.querySelector(".referenceSummary")?.lang === lang,
      locale,
    );
    assert.deepEqual(
      await list.locator(".summaryText").allTextContents(),
      references.map((r) => localSummary(r, locale)),
    );
  }
  assert.equal(requests.length, count);
  assert.deepEqual(errors, []);
  console.log(
    "Summary localisation passed for five interface languages, offline, retry, privacy and rapid switching",
  );
} finally {
  await browser.close();
}
