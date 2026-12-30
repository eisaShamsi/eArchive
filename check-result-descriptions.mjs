import assert from "node:assert/strict";
import { describeResult, translateSummary } from "./summary-language.js";
import { shorten } from "./result-description.js";
import { extractOverview } from "./summary-extract.js";
import { locales } from "./ui-language.js";
import { normalize } from "./sources.js";
import { searchPages } from "./gulf-pages.js";
import gulfBriefs from "./ui-locales/gulf-briefs.js";
import gulfFiles from "./gulf-pages.json" with { type: "json" };
import notices from "./ui-locales/summary-notices.js";
import catalog from "./catalog.json" with { type: "json" };

const archive = Object.freeze({
  title: "Memorandum on Gulf shipping",
  author: "FO 371/140133",
  format: "records",
  source: "AGDA",
  dateRange: "1903–1907",
  language: "en",
  url: "https://example.org/fo/371",
});
const normalized = Object.freeze(normalize(archive, "agda"));
const original = JSON.stringify(normalized);
const brief = [
  "كتاب يتناول تاريخ التجارة في الخليج.",
  "A study of trade in the Gulf.",
  "Une étude du commerce dans le Golfe.",
  "Un estudio del comercio en el Golfo.",
  "关于海湾贸易史的研究。",
];
const raw = [
  [
    "التجارة البحرية",
    "تدرس هذه المقالة وثائق الموانئ وتطوّر التجارة البحرية في الخليج.",
    "تظهر النتائج زيادة عدد السفن خلال النصف الثاني من القرن.",
    "تتضمن الملحقات صورا من السجلات القديمة.",
  ],
  [
    "Maritime trade",
    "This paper examines the history of maritime trade in the Gulf.",
    "The findings show that local shipbuilding increased during the second half of the century.",
    "Reproductions from the general collection appear in an appendix.",
  ],
  [
    "Commerce maritime",
    "Cette étude analyse le commerce maritime dans le Golfe.",
    "Les résultats montrent une augmentation du nombre de navires au cours du siècle.",
    "Des copies de documents anciens figurent en annexe.",
  ],
  [
    "Comercio marítimo",
    "Este estudio analiza el comercio marítimo en el Golfo.",
    "Los resultados muestran un aumento de la producción de barcos durante el siglo.",
    "El apéndice contiene una selección de reproducciones.",
  ],
  [
    "海上贸易",
    "这项研究分析了海湾地区海上贸易的变化。",
    "结果表明当地造船业在十九世纪下半叶有所增长。",
    "附录收录了一些历史文件复制品。",
  ],
];

for (const [i, locale] of locales.entries()) {
  const compact = describeResult(normalized, locale, true);
  assert.equal(compact.kind, "catalogue");
  assert(
    compact.text.includes("FO 371/140133") &&
      compact.text.includes("1903–1907"),
  );
  assert(!compact.text.includes(archive.title));
  const detail = describeResult(normalized, locale);
  assert(detail.text.includes(archive.title) && detail.text.includes("AGDA"));
  assert.equal(detail.pending, undefined);
  const topics = describeResult(
    { ...archive, subjects: ["Pearls", "Ships", "Pearls", null] },
    locale,
    true,
  );
  assert(topics.text.includes("Pearls") && topics.text.includes("Ships"));
  assert.equal(topics.text.match(/Pearls/g).length, 1);
  for (const book of catalog) {
    for (const compact of [true, false]) {
      const card = describeResult(book, locale, compact);
      assert(card.text.trim() && card.text.length <= (compact ? 185 : 620));
      assert(!card.text.includes("undefined"));
      assert(!card.pending);
    }
  }
  const curated = describeResult({ ...archive, brief }, locale, true);
  assert.equal(curated.kind, "editorial");
  assert.equal(curated.text, brief[i]);
  const notice = notices.at(-3);
  assert.equal(
    describeResult({ ...archive, brief, summaryNotice: notice[0] }, locale)
      .note,
    notice[i],
  );
  const used = describeResult(
    {
      title: "Archive",
      condition: "used",
      offers: [["Bookends", 10, "", "", "", false, "كالجديدة"]],
    },
    locale,
    true,
  );
  assert(used.text.includes("Bookends") && used.text.includes("Archive"));
  const [title, scope, result, other] = raw[i];
  const summary = [scope, ...Array(18).fill(other), result].join(" ");
  const record = {
    title,
    summary,
    summaryKind: "abstract",
    publicSummary: true,
  };
  const selected = describeResult(record, locale);
  assert.equal(selected.kind, "abstract");
  assert.equal(selected.text, scope + " … " + result, locale);
  assert.equal(selected.full, summary);
  assert(summary.includes(describeResult(record, locale, true).text));
  const asDescription = describeResult(
    { ...record, summaryKind: "description" },
    locale,
  );
  assert.equal(asDescription.kind, "description");
  assert.equal(asDescription.text, selected.text);
  assert.equal(asDescription.full, summary);
  const note = notices[6];
  const quote = describeResult(
    { ...archive, summary: note[0], passages: [{ excerpt: scope }] },
    locale,
  );
  assert.equal(quote.kind, "excerpt");
  assert.equal(quote.note, note[i]);
  assert.equal(quote.text, scope);
  for (const summary of [
    "",
    null,
    "   ",
    archive.title,
    "https://example.org/shelf",
    "1234",
    note[0],
  ]) {
    const record = describeResult({ ...archive, summary }, locale);
    assert.equal(record.kind, "catalogue");
    assert.equal(record.pending, undefined);
    assert(record.text.trim());
  }
}
assert.equal(JSON.stringify(normalized), original);
assert.equal(
  new Set(locales.map((l) => describeResult(normalized, l).text)).size,
  locales.length,
);
const excerpt = raw[1][1];
const note = notices[6][0];
const privateRecord = {
  ...archive,
  excerpt,
  publicSummary: true,
  notes: "Private project",
};
const network = globalThis.fetch;
let count = 0;
try {
  globalThis.fetch = () => {
    count++;
    throw Error("Unexpected network");
  };
  for (const [summary, summaryKind] of [
    [note, "notice"],
    ["Historic shipping · Gulf", "metadata"],
    [excerpt, "extract"],
  ]) {
    const row = { ...privateRecord, summary, summaryKind };
    const card = describeResult(row, "ar", true);
    assert.equal(card.kind, "catalogue");
    assert(!card.pending);
    const detail = describeResult(row, "ar");
    assert(detail.pending && !detail.pending.input.publicSummary);
    assert(!JSON.stringify(detail).includes(privateRecord.notes));
    await translateSummary(row, "ar", true, new AbortController().signal);
  }
  assert.equal(count, 0);
} finally {
  globalThis.fetch = network;
}
const boundary = searchPages(["qdl"], ["Khaur al Madfaq"], {}).items.find(
  (r) => r.title === "File 0255 Boundaries",
);
assert(boundary);
for (const [ref, summaries] of Object.entries(gulfBriefs)) {
  assert(
    gulfFiles
      .find((f) => f.reference === ref)
      ?.pages.some((p) => p.text || p.quote),
  );
  assert.equal(summaries.length, locales.length);
  assert(summaries.every((s) => s.trim() && s.length <= 185));
}
const results = searchPages(
  ["agda", "qdl"],
  ["Khaur al Madfaq", "Khor Madfaq", "Khor al Madfaq", "Khor Midfaq"],
  {},
).items;
assert.equal(results.length, 10);
for (const [index, locale] of locales.entries()) {
  for (const result of results) {
    for (const compact of [true, false]) {
      const summary = describeResult(result, locale, compact);
      assert.equal(summary.kind, "editorial");
      assert.equal(summary.text, gulfBriefs[result.author][index]);
      assert(!summary.pending);
    }
    assert(!result.summary);
  }
  // A shelfmark at a different archive is never evidence for this brief.
  const match = describeResult(
    {
      ...boundary,
      refs: [["another archive", "https://www.qdl.qa.example.org/"]],
      fullTextQuery: "A different alias",
      excerpt: "",
      passages: boundary.passages.map(({ page, term }) => ({ page, term })),
    },
    locale,
    true,
  );
  assert.equal(match.kind, "matches");
  assert.match(match.text, /Khaur al Madfaq/);
  assert.match(match.text, /3.*128.*130.*138/);
  assert(!match.text.includes("A different alias"));
  const unknown = describeResult(
    {
      ...archive,
      passages: [{ page: 2 }, { page: 2 }, { page: 1 }],
      fullTextQuery: "Inferred",
    },
    locale,
  );
  assert(!unknown.text.includes("Inferred"));
  assert.match(unknown.text, /2.*1.*2/);
}
const first = "The original passage describes the port in detail.";
const other = "The second section describes trade between the islands.";
const pageHits = {
  ...archive,
  excerpt: first,
  passages: [
    { page: 1, excerpt: first },
    { page: 2, excerpt: other },
  ],
};
assert.equal(describeResult(pageHits, "en", true).text, other);
assert.equal(describeResult(pageHits, "en").text, first);
assert.equal(
  describeResult(
    { ...pageHits, passages: pageHits.passages.slice(0, 1) },
    "en",
    true,
  ).kind,
  "matches",
);
assert.equal(
  describeResult(pageHits, "ar").pending.input.publicSummary,
  undefined,
);
assert.equal(
  describeResult({ ...pageHits, subjects: ["الملاحة"] }, "ar", true).kind,
  "catalogue",
);
const repeated = "Word ".repeat(200);
assert(extractOverview(repeated, {}, "en").length <= 480);
assert(shorten("a".repeat(183) + "🧭abc", 185).isWellFormed());
console.log(
  "Five-language source overviews, ordered excerpts, notices, sparse catalogue cards, privacy and unchanged records passed",
);
