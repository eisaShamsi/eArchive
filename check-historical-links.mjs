import { pageWitnesses } from "./cross-pages.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { evidenceFor } from "./cross-evidence.js";
import { historicalLinks } from "./historical-links.js";
import { byVolume, createPilot, volumeRows } from "./pilot-search.js";
import { analyze } from "./pilot-intent.js";
import { gulfSupplement } from "./pilot-gulf.js";
import { discover } from "./discovery.js";
import { comparisonSubject } from "./comparison-subject.js";
import { historicalComparison } from "./historical-comparison.js";
import { assessment } from "./cross-review.js";

const url = "https://archive.org/details/relation";
const source = {
  url,
  title: "Meeting notes",
  year: "2005",
  source: "archive.org",
};
const pair = (x, y) => [{ term: x }, { term: y }];
const groups = pair("Hasan", "Dubai");
function review(records, topics = groups, event) {
  const data = evidenceFor(
    records.map((r) => ({ ...source, ...r })),
    [topics[0].term, ...(topics[0].aliases || [])],
    true,
  );
  data.history = historicalComparison(data.items);
  const before = assessment(data, new Map());
  const result = historicalLinks(data.items, topics, event);
  assert.deepEqual(before, assessment(data, new Map()));
  return result?.rows;
}
function sample(text, a, b) {
  const [row] = review([{ excerpt: text }], pair(a, b));
  assert.equal(row?.sentence, text);
  return row;
}
for (const [text, a, b, event, year] of [
  ["زار حسن دبي عام ١٩٥٥.", "حسن", "دبي", "visit", 1955],
  ["وصل حسن إلى دبي عام ١٣٤١هـ.", "حسن", "دبي", "arrival", 1341],
  [
    "وقّع حسن على معاهدة جدة في سنة ١٩٢٧.",
    "حسن",
    "معاهدة جدة",
    "signature",
    1927,
  ],
  ["ولد حسن في دبي سنة 1940.", "حسن", "دبي", "birth", 1940],
  ["Hasan was born in Dubai in 1940.", "Hasan", "Dubai", "birth", 1940],
  [
    "Ibn Battuta travelled to India in 1333 CE.",
    "Ibn Battuta",
    "India",
    "travel",
    1333,
  ],
  ["Hasan met Hamad in 1970.", "Hasan", "Hamad", "meeting", 1970],
  ["Hasan died in Dubai in 1989.", "Hasan", "Dubai", "death", 1989],
  ["Hassan a visité Paris en 1971.", "Hassan", "Paris", "visit", 1971],
  ["Hasan vivió en Madrid en 1981.", "Hasan", "Madrid", "residence", 1981],
  ["1985年张伟访问了北京。", "张伟", "北京", "visit", 1985],
  [
    "The Shaikh of Sharjah claims sovereignty over Abu Musa.",
    "Shaikh of Sharjah",
    "Abu Musa",
    "claim",
  ],
  ["Visit of King Faisal to Dubai", "King Faisal", "Dubai", "visit"],
  ["زيارة الملك فيصل إلى دبي", "الملك فيصل", "دبي", "visit"],
]) {
  const result = sample(text, a, b);
  assert.equal(result.event, event, text);
  assert.equal(result.year, year, text);
  assert.equal(result.recordYear, "2005");
  if (year === 1341) assert.equal(result.calendar, "AH");
}
for (const [text, polarity] of [
  ["Hasan did not visit Dubai in 1945.", "negated"],
  ["Did Hasan visit Dubai in 1945?", "uncertain"],
  ["Hasan reportedly visited Dubai in 1945.", "uncertain"],
  ["لم يزر حسن دبي في عام ١٩٤٥.", "negated"],
]) {
  const [a, b] = text.startsWith("لم") ? ["حسن", "دبي"] : ["Hasan", "Dubai"];
  const result = sample(text, a, b);
  if (result.event) assert.equal(result.polarity, polarity, text);
}
for (const text of [
  "Hasan visited Dubai in 1940–1944.",
  "Hasan visited Dubai in 1420.",
  "Hasan visited Dubai in 1960 or 1962.",
  "Hasan visited Dubai.",
]) {
  assert.equal(sample(text, "Hasan", "Dubai").year, undefined);
}
for (const text of [
  "Hasan’s son visited Dubai in 1970.",
  "Hasan was mentioned alongside Dubai.",
  "Hasan said that Hamad visited Dubai in 1980.",
])
  assert.equal(sample(text, "Hasan", "Dubai").event, undefined);
for (const records of [
  [{ title: "Hasan", alternate: "Dubai" }],
  [{ title: "Hasan", summary: "Dubai" }],
  [{ excerpt: "Hasan departed. Dubai was his destination." }],
  [{ excerpt: "Hasan visited Dubai in 1990.", unattributed: true }],
  [{ excerpt: "Hasan arrived." }, { excerpt: "Dubai in 1938." }],
  [
    {
      passages: [
        { page: 1, labels: ["Hasan"] },
        { page: 2, labels: ["Dubai"] },
      ],
    },
  ],
  [
    {
      passages: [
        { page: 1, labels: ["Hasan", "Dubai"], url: "javascript:alert(1)" },
      ],
    },
  ],
  [{ excerpt: "Hasanabad is in Dubai." }],
])
  assert.deepEqual(review(records), []);
assert.equal(
  review([{ excerpt: "Dubai Creek" }], pair("Dubai Creek", "Dubai")).length,
  0,
);
assert.equal(
  review(
    [{ excerpt: "Hasan visited Dubai." }],
    [{ term: "Hasan", ambiguous: true }, { term: "Dubai" }],
  )[0].event,
  undefined,
);
assert.equal(
  review([{ excerpt: "Hasan visited Dubai." }], pair("Hasan", "Hasan")),
  undefined,
);
const byPage = (n) => url + "/page/n" + n;
const passages = [
  { page: 1, excerpt: "Hasan visited Dubai in 1968.", url: byPage(1) },
  { page: 2, excerpt: "Hasan visited Dubai in 1943.", url: byPage(2) },
  { page: 3, excerpt: "Hasan lived in Dubai in 1940.", url: byPage(3) },
  { page: 4, labels: ["Dubai", "Hasan"], url: byPage(4) },
];
const rows = review([{ passages }, { passages }], groups, "visit");
assert.deepEqual(
  rows.map((r) => r.page),
  [2, 1, 3, 4],
);
assert.equal(rows[0].url, byPage(2));
assert.equal(rows[3].kind, "index");
assert.equal(rows[3].year, undefined);
assert.equal(rows[3].sentence, undefined);
const network = globalThis.fetch;
try {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: false,
  });
  globalThis.fetch = async (path) => {
    assert.match(path, /^\.\/indices\//);
    return new Response(
      await readFile(new URL("./public/" + path, import.meta.url)),
    );
  };
  const pilot = createPilot();
  let ids;
  for (const q of [
    "ما العلاقة بين سلطان بن سالم ورأس الخيمة؟",
    "What is the relationship between Sultan bin Salim and Ras al Khaimah?",
  ]) {
    const plan = await analyze(q);
    assert.equal(plan.groups.length, 2);
    assert.deepEqual(comparisonSubject(plan.groups[0]).linkedTerms, []);
    const [hits, extra] = await Promise.all([
      pilot.search(plan),
      gulfSupplement({ ...plan, supplement: true }),
    ]);
    const records = volumeRows(byVolume([...hits, ...extra.hits]));
    const matches = review(records, plan.groups);
    const urls = matches.map((r) => r.url).sort();
    if (ids) assert.deepEqual(urls, ids);
    ids = urls;
    const expanded = await pageWitnesses(
      [plan.groups[0].term, ...plan.groups[0].aliases],
      ["agda", "qdl", "archive"],
      new AbortController().signal,
      plan.groups,
    );
    assert.deepEqual(
      review(expanded.rows, plan.groups)
        .map((r) => r.url)
        .sort(),
      urls,
    );
    const subset = await pageWitnesses(
      [plan.groups[0].term],
      ["qdl"],
      new AbortController().signal,
      plan.groups,
    );
    assert.ok(subset.rows.length);
    assert.ok(
      subset.rows.every((r) => new URL(r.url).hostname === "www.qdl.qa"),
    );
    const [first] = matches;
    assert.equal(first.event, "role");
    assert.equal(first.kind, "excerpt");
    assert.equal(first.year, 1937);
    assert.equal(first.page, 77);
    assert.match(first.recordYear, /1953/);
    assert.match(first.url, /vdc_100023807432.0x00004e/);
    assert.match(
      first.sentence,
      /Sultan bin Salim, Ruler of Ras al Khaimah, in 1937/,
    );
    assert.ok(
      matches
        .filter((r) => r.kind === "index")
        .every((r) => !r.event && !r.year),
    );
  }
  const literal = await analyze("ما العلاقة بين «سلطان بن سالم» ورأس الخيمة؟");
  assert.deepEqual(literal.groups[0].aliases, []);
  const visit = await discover(
    "متى زار الملك فيصل دبي؟",
    "",
    new AbortController().signal,
  );
  assert.equal(visit.event, "visit");
  assert.ok(visit.aliases.includes("King Faisal"));
  assert.ok(!visit.authorityAliases.includes("King Faisal"));
  console.log(
    "Two-subject context, time, scope and attribution passed.",
    ids.length,
    "locations across both languages.",
  );
} finally {
  globalThis.fetch = network;
  delete navigator.onLine;
}
