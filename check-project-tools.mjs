import assert from "node:assert/strict";
import { cleanRecord, libraryRIS } from "./library-records.js";
import { reduceLibrary } from "./library-store.js";
import { referenceIndex } from "./library-records.js";
import { mergedItem, duplicatePairs } from "./library-duplicates.js";
import { validateMarks, storedFiles } from "./library-files.js";
import { projectLabels } from "./ui-locales/projects.js";

for (const row of Object.values(projectLabels))
  assert(row.length === 5 && row.every((s) => s.trim()));
const author = "ريم أحمد";
const a = {
  title: "أرشيف الساحل",
  author,
  year: "1999",
  url: "https://example.org/book",
  format: "book",
  publisher: "المكتبة",
};
const b = {
  title: "ارشيف السَّاحل",
  author: "احمد، ريم",
  year: "1999",
  format: "book",
  isbn: "9780141187761",
};
const printed = cleanRecord({
  title: "Research",
  rawReference: "T. Smith (1999). Research.",
});
assert.deepEqual(cleanRecord(printed), printed);
assert(
  referenceIndex([printed]).has(
    cleanRecord({ ...printed, title: "Corrected title" }),
  ),
);
assert(!cleanRecord({ title: "A title only" }));
let state;
let projectId;
const perform = (type, fields = {}) => {
  const r = reduceLibrary(
    state,
    { type, projectId, ...fields },
    { seed: "test", now: 400 },
  );
  state = r.state;
  return r;
};
const project = () => state.projects[0];
const item = (id) => project().items.find((i) => i.id === id);
projectId = perform("createProject", { name: "Research" }).projectId;
const f = perform("createFolder", { name: "First" }).folderId;
const g = perform("createFolder", { name: "Second" }).folderId;
const first = perform("save", {
  record: a,
  note: "one",
  folderIds: [f],
  tags: ["Blue"],
}).itemId;
const second = perform("save", {
  record: b,
  note: "two",
  priority: "high",
  folderIds: [g],
  tags: ["green", "blue"],
}).itemId;
const hash = "d".repeat(64);
const file = new File(["%PDF-1.7"], "sample.pdf", { type: "application/pdf" });
for (const id of [first, second]) perform("attach", { itemId: id, hash, file });
assert.throws(
  () => perform("attach", { itemId: first, hash, file }),
  /attached/,
);
const mark = {
  id: "ann_1",
  page: 3,
  quote: "مختارات",
  comment: "تعليق خاص",
  rects: [[0.1, 0.4, 0.3, 0.1]],
  color: "gold",
  created: 1,
};
const marks = [mark];
perform("annotate", { itemId: second, hash, expected: [], annotations: marks });
assert.throws(
  () =>
    perform("annotate", {
      itemId: second,
      hash,
      expected: [],
      annotations: [],
    }),
  /conflict/,
);
assert.throws(
  () => perform("detach", { itemId: second, hash, expected: [] }),
  /conflict/,
);
for (const patch of [
  { color: "black" },
  { page: 0 },
  { rects: [[0, 0, 1, 2]] },
  { rects: [[0, 0, Infinity, 1]] },
  { rects: [] },
  { quote: "" },
  { created: -1 },
]) {
  assert.throws(() => validateMarks([{ ...mark, ...patch }]), /invalid/);
}
assert.throws(() => validateMarks([mark, mark]), /invalid/);
const [pair] = duplicatePairs(project().items);
assert.equal(pair.reason, "PDF");
assert.equal(
  duplicatePairs(project().items.map(({ record }) => ({ record })))[0].reason,
  "metadata",
);
const before = structuredClone(state);
perform("merge", { primary: pair.a, secondary: pair.b });
const merged = project().items[0];
assert.equal(project().items.length, 1);
assert.equal(merged.record.title, a.title);
assert.equal(merged.record.isbn, b.isbn);
assert.equal(merged.priority, "high");
assert.deepEqual(merged.tags, ["blue", "green"]);
assert.equal(merged.note, "one\n\ntwo");
assert.deepEqual(merged.folderIds, [f, g]);
assert.equal(merged.attachments.length, 1);
assert.deepEqual(merged.attachments[0].annotations, marks);
assert.doesNotMatch(libraryRIS([merged.record]), /تعليق خاص|sample\.pdf|ann_1/);
assert.throws(
  () => perform("merge", { primary: pair.a, secondary: pair.b }),
  /conflict/,
);
const backup = JSON.parse(JSON.stringify(state));
const restored = perform("restore", { data: backup }).projectId;
const copy = () => state.projects[1].items[0];
assert.equal(copy().attachments[0].available, false);
assert.deepEqual(copy().attachments[0].annotations, marks);
perform("deleteProject", { projectId });
assert.equal(storedFiles(state).size, 0);
perform("attach", { projectId: restored, itemId: merged.id, hash, file });
assert.equal(storedFiles(state).size, 1);
assert.deepEqual(project().items[0].attachments[0].annotations, marks);
perform("detach", {
  projectId: restored,
  itemId: merged.id,
  hash,
  expected: marks,
});
assert.equal(storedFiles(state).size, 0);
state = before;
perform("save", { record: b, note: "A newer note" });
assert.throws(
  () => perform("merge", { primary: pair.a, secondary: pair.b }),
  /conflict/,
);
assert.equal(item(second).note, "A newer note");
assert.throws(
  () => mergedItem({ ...pair.a, note: "z".repeat(2000) }, pair.b),
  /mergeLimit/,
);
for (const [x, y] of [
  [{ edition: "1" }, { edition: "2" }],
  [{ page: 2 }, { page: 3 }],
  [{ reference: "a" }, { reference: "b" }],
  [{ doi: "10.1234/a" }, { doi: "10.1234/b" }],
  [{ pmid: "124" }, { pmid: "123" }],
  [{ isbn: "9789948168515" }, { isbn: "9780141187761" }],
  [{ format: "chapter" }, { format: "book" }],
  [
    { format: "chapter", firstPage: "1" },
    { format: "chapter", firstPage: "10" },
  ],
  [{ year: "2001" }, { year: "2002" }],
]) {
  const rows = [x, y].map((entry, i) => ({
    record: cleanRecord({ ...a, ...entry, url: "https://example.com/" + i }),
  }));
  assert.equal(duplicatePairs(rows).length, 0);
}
assert.equal(
  duplicatePairs([
    { record: cleanRecord(b) },
    { record: cleanRecord({ ...b, isbn: "014118776X" }) },
  ])[0].reason,
  "ISBN",
);
console.log(
  "Duplicate review, conflicts, protected metadata, file linkage, annotations and backup validation passed.",
);
