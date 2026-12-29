import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { citationRows } from "./citation-rows.js";
import { createFormatter } from "./citation-engine.js";
import { linkedDocx, previewRefresh, renderSheet } from "./refresh-docx.js";
import { openPackage } from "./refresh-package.js";

const assets = (keys, ext) =>
  Object.fromEntries(
    keys.map((k) => [
      k,
      readFileSync(new URL("./csl/" + k + "." + ext, import.meta.url), "utf8"),
    ]),
  );
const format = createFormatter(
  assets(["apa", "ieee", "notes"], "csl"),
  assets(["ar", "en"], "xml"),
);
const send = async ({ rows, style, lang, marks }) =>
  format(rows, style, lang, marks);
const file = (bytes) => new File([bytes], "locators.docx");
const article = {
  title: "Port records",
  author: "Rami, Ali",
  doi: "10.1234/test",
  year: "2020",
  format: "journal",
};
const scan = (page, folio) => ({
  format: "manuscript",
  title: "File 0255 Boundaries",
  source: "British Library",
  reference: "IOR/R/15/4/3",
  dateRange: "1934-1949",
  url: "https://example.org/scan/" + page,
  page,
  folio,
});
const first = scan(128, "64r"),
  second = scan(130, "65r");
const rows = citationRows([article, first, second]);
const mark = (value, label = "page") => ({ label, value });
const marks = [mark("٥٥"), mark(""), mark("12")];
const original = marks.map((m, i) => ({ title: rows[i].item.title, ...m }));
const sheet = await renderSheet(rows, marks, "apa", "ar", send);
const bytes = await linkedDocx(sheet, rows, marks, "apa");
const draft = file(bytes);
const initial = await previewRefresh(draft, rows, "", send);
assert.deepEqual(initial.locators, original);
assert.deepEqual(initial.changes, []);
assert.equal(initial.save, undefined);

// Changing an unused label still needs a review and a saved manifest. No
// synthetic fields should be written into the text or footnotes.
const labelOnly = [marks[0], mark("", "volume"), marks[2]];
const metadata = await previewRefresh(draft, rows, "", send, labelOnly);
assert.deepEqual(metadata.locators, original);
assert.deepEqual(metadata.changes, [
  {
    id: "locator-1",
    before: "",
    after: "",
    beforeLabel: "page",
    afterLabel: "volume",
  },
]);
const labeled = file(await metadata.save());
const before = await openPackage(draft);
const after = await openPackage(labeled);
assert.deepEqual(after.fields, before.fields);
assert.deepEqual(after.manifest.marks, labelOnly);
assert.deepEqual((await previewRefresh(labeled, rows, "", send)).changes, []);

// Reorder the source project and correct a title. The editor must still
// identify both leaves of a shared work by their original document slots.
const corrected = { ...article, title: "Port records, revised" };
const current = citationRows([second, corrected, first]);
const edits = [
  mark("  ٤  ", "chapter"),
  mark("٢٣", "paragraph"),
  mark("50–52", "section"),
];
const plan = await previewRefresh(draft, current, "ieee", send, edits);
assert.deepEqual(plan.locators, original);
assert.deepEqual(plan.issues, []);
assert.ok(!plan.changes.some(({ id }) => id.startsWith("locator-")));
edits[0].value = "999"; // The saved snapshot must be exactly the reviewed one.
const updated = file(await plan.save());
const doc = await openPackage(updated);
const expected = [mark("٤", "chapter"), edits[1], edits[2]];
assert.deepEqual(doc.manifest.marks, expected);
assert.deepEqual(doc.manifest.groups, [0, 1, 1]);
assert.equal(doc.manifest.style, "ieee");
const values = Object.fromEntries(doc.fields.map(({ id, text }) => [id, text]));
assert.equal(values["title-0"], corrected.title);
for (const prefix of ["inline-", "note-"]) {
  assert.match(values[prefix + "0"], /٤/);
  assert.match(values[prefix + "1"], /٢٣.*64r.*128/);
  assert.match(values[prefix + "2"], /50–52.*65r.*130/);
}
const repeated = await previewRefresh(updated, current, "", send, expected);
assert.deepEqual(
  repeated.locators,
  expected.map((m, i) => ({ title: values["title-" + i], ...m })),
);
assert.deepEqual(repeated.changes, []);
assert.equal(repeated.save, undefined);

// Clear one locator, without losing the source's own folio or image number.
const clear = await previewRefresh(updated, current, "", send, [
  expected[0],
  mark("   ", "paragraph"),
  expected[2],
]);
assert.deepEqual(clear.changes.map(({ id }) => id).sort(), [
  "inline-1",
  "note-1",
]);
for (const change of clear.changes) {
  assert.match(change.before, /٢٣/);
  assert.doesNotMatch(change.after, /٢٣/);
  assert.match(change.after, /64r.*128/);
}
const cleared = file(await clear.save());
const final = await previewRefresh(cleared, current, "", send);
assert.equal(final.locators[1].value, "");
assert.equal(final.locators[1].label, "paragraph");
assert.deepEqual(final.changes, []);

const never = () => assert.fail("Blocked plan reached the formatter");
for (const bad of [
  null,
  {},
  [],
  [...marks, marks[0]],
  Array(3),
  ...[
    null,
    "2",
    {},
    mark(2),
    mark("1", "constructor"),
    mark("x".repeat(91)),
    mark("2\u202e"),
    mark("3\u0000"),
    mark("\ud800"),
    mark("<tag>"),
    { ...marks[0], privateNote: "private" },
  ].map((m) => [m, marks[1], marks[2]]),
]) {
  await assert.rejects(
    previewRefresh(draft, current, "", never, bad),
    /invalid/,
  );
}

const parts = unzipSync(bytes);
const body = "word/document.xml";
parts[body] = strToU8(
  strFromU8(parts[body]).replace(article.title, "Manual intervention"),
);
for (const [source, project, reason] of [
  [file(zipSync(parts)), current, "edited"],
  [draft, [...current, current[1]], "ambiguous"],
  [draft, current.slice(1), "conflict"],
  [draft, [current[0], current[2]], "missing"],
]) {
  const blocked = await previewRefresh(source, project, "", never, expected);
  assert.ok(
    blocked.issues.some((issue) => issue.reason === reason),
    reason,
  );
  assert.ok(!blocked.locators?.length);
  assert.deepEqual(blocked.changes, []);
  assert.equal(blocked.save, undefined);
}
// Office may regenerate timestamps and document properties between reads.
// Use the latest properties, and refuse any intervening changes to the work.
const changedParts = unzipSync(bytes);
changedParts["docProps/core.xml"] = strToU8(
  "<properties>Author redacted</properties>",
);
const currentFile = file(zipSync(changedParts, { level: 0 }));
const newState = await plan.save(currentFile);
assert.equal(
  strFromU8(unzipSync(newState)["docProps/core.xml"]),
  "<properties>Author redacted</properties>",
);
const revised = file(zipSync(parts));
await assert.rejects(plan.save(revised), /stale/);
await assert.rejects(
  previewRefresh(revised, current, "", never, expected, draft),
  /stale/,
);
console.log(
  "Editable linked Word locators passed for reordered scans, Arabic CSL, clearing, label-only edits, re-review and blocked inputs.",
);
