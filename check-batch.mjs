import assert from "node:assert/strict";
import {
  bibliographyCollector,
  parseBatchIds,
  readBatchFile,
  extractBibliography,
  lookupBatch,
  lookupLimit,
  nextLookups,
} from "./batch-records.js";
import { cleanRecord, referenceIndex } from "./library-records.js";
import { labels } from "./ui-locales/batch.js";

for (const values of Object.values(labels)) {
  assert.equal(values.length, 5);
  assert.ok(values.every((label) => label.trim()));
}
const ids = await readBatchFile(
  new Blob(['id\r\n"10.1234/ABC"\nPMID: ١٢٣٤٥٦٧٨\n0-306-40615-2\ninvalid']),
);
assert.deepEqual(
  ids.map((x) => x.id?.value),
  ["10.1234/abc", "12345678", "9780306406157", undefined],
);
assert.equal(ids[3].invalid, "invalid");
assert.throws(() => parseBatchIds("123\n".repeat(1001)), /batchLimit/);
assert.throws(() => parseBatchIds("\0"), /invalidText/);
await assert.rejects(
  readBatchFile(new Blob(["a".repeat(1024 * 1024 + 1)])),
  /batchLimit/,
);
await assert.rejects(extractBibliography(new Blob(["INVALID"])), /pdfInvalid/);
await assert.rejects(
  extractBibliography(new Blob(["INVALID"]), { signal: AbortSignal.abort() }),
  { name: "AbortError" },
);

const scan = bibliographyCollector();
scan.page(
  [
    "Body mentions references",
    "DOI 10.1234/not-a-reference",
    "References",
    "[1] Vega, J. (2011). Harbour studies. https://doi.org/10.1234/abc.",
    "[2] سالم، علي. (٢٠٢٠). تاريخ",
  ],
  4,
);
scan.page(
  [
    "المدن. دار النشر.",
    "5",
    "[3] Third study. PMID 31452104. DOI 10.1234/extra",
    "Appendix",
    "[4] Not a reference.",
  ],
  5,
);
const rows = scan.finish();
assert.equal(rows.length, 3);
assert.equal(rows[0].id.value, "10.1234/abc");
assert.equal(rows[0].data.title, "Harbour studies");
assert.equal(rows[1].data.title, "تاريخ المدن");
assert.equal(rows[1].data.year, "2020");
assert.equal(rows[1].page, 4);
assert.equal(rows[2].ids.length, 2);
assert.equal(rows[2].id, undefined);
assert.ok(!rows[2].data.doi);
const local = cleanRecord(rows[1].data);
assert.equal(local.rawReference, rows[1].data.rawReference);
assert.ok(referenceIndex([local]).has(cleanRecord(local)));

const manual = bibliographyCollector(true);
manual.page(
  [
    "Klein, K. (2005). Article.",
    "Smith, A. (2006). Second article.",
    "DOI 10.1111/other",
  ],
  7,
);
const manualRows = manual.finish();
assert.equal(manualRows.length, 2);
assert.equal(manualRows[1].id.value, "10.1111/other");
for (const [heading, title] of [
  ["References", "Sard al-Dhat"],
  ["المراجع", "سرد الذات"],
]) {
  const guide = bibliographyCollector();
  guide.page(
    [heading, title, "ISBN: 9789948168515", "DOI: 10.1038/nature12373"],
    2,
  );
  guide.page(["PMID: 31452104", "A later book", "ISBN: 0-306-40615-2"], 3);
  const list = guide.finish();
  assert.deepEqual(
    list.map((row) => row.id?.value),
    ["9789948168515", "10.1038/nature12373", "31452104", "9780306406157"],
  );
  assert.deepEqual(
    list.map((row) => row.data.title),
    [title, "", "", "A later book"],
  );
  assert.equal(list[0].data.rawReference, title + " ISBN: 9789948168515");
  assert.equal(list[2].page, 3);
}
for (const lines of [
  ["[1] A journal paper", "DOI: 10.1038/nature12373", "PMID: 31452104"],
  ["A journal paper", "DOI: 10.1038/nature12373 PMID: 31452104"],
]) {
  const mixed = bibliographyCollector(true);
  mixed.page(lines, 1);
  const list = mixed.finish();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, undefined);
  assert.equal(list[0].ids.length, 2);
}
const waiting = parseBatchIds(
  Array.from({ length: 107 }, (_, n) => "10.1111/test" + n).join("\n"),
);
for (const n of [0, 1]) {
  for (const offset of [0, 50, 100]) {
    const run = nextLookups(waiting);
    assert.deepEqual(run, waiting.slice(offset, offset + 50));
    for (const r of run) {
      r.attempts = n + 1;
      r.error = "notFound";
    }
  }
}
const arabic = bibliographyCollector();
arabic.page(
  [
    "قائمة المصادر والمراجع",
    "١- أحمد. (٢٠٢٠). المجلد الأول.",
    "٢- عيسى. (٢٠٢٢). كتاب.",
    "الملاحق",
    "٣- صورة.",
  ],
  1,
);
assert.equal(arabic.finish().length, 2);
assert.throws(() => bibliographyCollector().finish(), /noLayer/);
const missing = bibliographyCollector();
missing.page(["Introduction"], 1);
assert.throws(() => missing.finish(), /noList/);
assert.throws(
  () => bibliographyCollector(true).page(["x".repeat(3001)], 1),
  /batchLimit/,
);

const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (url) =>
    url.endsWith("abc")
      ? Response.json({
          message: {
            DOI: "10.1234/abc",
            title: ["Catalogue"],
            type: "journal-article",
          },
        })
      : new Response("", { status: 404 });
  const task = new AbortController();
  const queue = [rows[0], ...parseBatchIds("10.1111/other\n".repeat(60))];
  const rawReference = rows[0].data.rawReference;
  await assert.rejects(
    lookupBatch(queue, task.signal, (row, n, total) => {
      assert.equal(total, lookupLimit);
      if (n === 2) task.abort();
    }),
    { name: "AbortError" },
  );
  assert.equal(queue[0].data.title, "Catalogue");
  assert.equal(queue[0].data.rawReference, rawReference);
  assert.equal(queue[1].error, "notFound");
  assert.equal(queue[1].attempts, 1);
  assert.equal(nextLookups(queue)[0], queue[2]);
  assert.equal(queue[2].error, undefined);
} finally {
  globalThis.fetch = originalFetch;
}
console.log(
  "Batch parsing, validation, multilingual references, controlled lookup passed",
);
