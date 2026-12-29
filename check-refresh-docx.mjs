import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { citationRows } from "./citation-rows.js";
import { citationDocx } from "./citation-docx.js";
import { createFormatter } from "./citation-engine.js";
import { linkedDocx, previewRefresh, renderSheet } from "./refresh-docx.js";
import { openPackage } from "./refresh-package.js";

// Exercise actual CSL → OOXML → updated OOXML, with the same pinned
// processors and rich text as a browser export, without a network or Office.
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
const file = (bytes) => new File([bytes], "draft.docx");
const body = "word/document.xml";
const notes = "word/footnotes.xml";
const metadata = "customXml/item1.xml";
const text = (parts, key) => strFromU8(parts[key]);
const book = {
  title: "سرد الذات",
  author: "القاسمي, سلطان بن محمد",
  format: "book",
  isbn: "9789948168515",
  year: "٢٠٠٩",
  language: "ar",
};
const article = {
  title: "History of navigation",
  author: "Jensen, Jane",
  doi: "10.1234/test",
  year: "2020",
  format: "journal",
  note: "PRIVATE-NOTE",
  tags: ["PRIVATE-TAG"],
  attachments: [{ name: "PRIVATE-FILE" }],
};
const leaf = {
  format: "manuscript",
  title: "File 0255 Boundaries",
  reference: "IOR/R/15/4/3",
  source: "British Library",
  dateRange: "1934-1949",
};
const first = {
  ...leaf,
  url: "https://example.org/scan1",
  page: 128,
  folio: "64r",
};
const second = {
  ...leaf,
  url: "https://example.org/scan2",
  page: 130,
  folio: "65r",
};
const rows = citationRows([article, first, book, second]);
const marks = ["55", "", "٢٥", ""].map((value) => ({ label: "page", value }));
const sheet = await renderSheet(rows, marks, "apa", "ar", send);
const bytes = await linkedDocx(sheet, rows, marks, "apa");

// A researcher adds prose outside the managed controls in the body and notes.
const prose = "<w:p><w:r><w:t>نص الباحث &amp; fieldwork</w:t></w:r></w:p>";
const aside = "<w:r><w:t>Additional note by the author</w:t></w:r>";
const parts = unzipSync(bytes);
parts[body] = strToU8(
  text(parts, body).replace("<w:body>", "<w:body>" + prose),
);
parts[notes] = strToU8(
  text(parts, notes).replace("</w:sdt>", "</w:sdt>" + aside),
);
const draft = file(zipSync(parts));
const before = await openPackage(draft);
assert.deepEqual(before.manifest.groups, [0, 1, 2, 1]);
assert.deepEqual(before.manifest.marks, marks);
assert.equal(before.fields.filter((f) => f.id.startsWith("bib-")).length, 3);
const fields = (doc) =>
  Object.fromEntries(doc.fields.map(({ id, text }) => [id, text]));
const old = fields(before);
assert.match(old["inline-0"], /Jensen.*2020.*55/);
assert.match(old["inline-2"], /القاسمي.*2009.*٢٥/);

// Shuffle, change a DOI record and add another project item. Only cited
// works belong in the manuscript, numbered in its own order.
const corrected = {
  ...article,
  title: "Navigation & ports",
  author: "Doe, John",
  year: "2022",
};
const current = citationRows([
  second,
  book,
  { title: "Uncited", url: "https://example.org/other" },
  corrected,
  first,
]);
const plan = await previewRefresh(draft, current, "ieee", send);
assert.deepEqual(plan.issues, []);
assert.equal(plan.original, "apa");
assert.equal(plan.style, "ieee");
assert.equal(plan.count, 4);
assert.equal(typeof plan.save, "function");
const saved = await plan.save();
const updated = await openPackage(file(saved));
const next = fields(updated);
assert.deepEqual(updated.manifest.marks, marks);
assert.deepEqual(updated.manifest.groups, [0, 1, 2, 1]);
assert.equal(updated.manifest.style, "ieee");
assert.equal(updated.manifest.lang, "ar");
assert.equal(next["title-0"], corrected.title);
assert.match(next["style-0"], /IEEE/);
assert.match(next["inline-0"], /^\[1,.*55\]/);
assert.match(next["inline-2"], /^\[3,.*٢٥\]/);
assert.match(next["inline-1"], /^\[2\].*64r.*128/);
assert.match(next["inline-3"], /^\[2\].*65r.*130/);
assert.match(next["note-0"], /Doe.*Navigation & ports.*2022.*55/);
assert.match(next["note-1"], /scan1.*64r.*128/);
assert.match(next["note-3"], /scan2.*65r.*130/);
assert.equal(next["note-2"], old["note-2"]);
assert.match(next["bib-0"], /^\[1\].*Doe.*2022/);
assert.match(next["bib-1"], /^\[2\].*Boundaries/);
assert.match(next["bib-2"], /^\[3\].*القاسمي/);
assert.equal(next["bib-3"], undefined);
assert.deepEqual(
  plan.changes.map((c) => c.id).sort(),
  Object.keys(old)
    .filter((k) => old[k] !== next[k])
    .sort(),
);
for (const { id, before, after } of plan.changes) {
  assert.equal(old[id], before);
  assert.equal(next[id], after);
}
const out = unzipSync(saved);
assert.ok(text(out, body).includes(prose) && text(out, notes).includes(aside));
assert.match(text(out, body), /Navigation &amp; ports/);
assert.equal(text(out, body).match(/<w:footnoteReference /g).length, 4);
for (const name of Object.keys(parts))
  if (![body, notes, metadata].includes(name))
    assert.deepEqual(out[name], parts[name]);
for (const archive of [parts, out]) {
  assert.doesNotMatch(
    text(archive, metadata),
    /Jensen|Doe|القاسمي|Navigation|10\.1234|9789948168515|example\.org|draft\.docx/,
  );
  for (const value of Object.values(archive))
    assert.doesNotMatch(strFromU8(value), /PRIVATE-|Uncited/);
}
const unchanged = await previewRefresh(file(saved), current, "", send);
assert.deepEqual(unchanged.issues, []);
assert.deepEqual(unchanged.changes, []);
assert.equal(unchanged.save, undefined);

// Any touched control or unresolved source must prevent the entire save,
// even when other fields have eligible metadata or style changes.
const never = () => assert.fail("Blocked refresh reached the formatter");
const edited = {
  ...parts,
  [body]: strToU8(text(parts, body).replace(article.title, "Researcher title")),
};
const blocked = await previewRefresh(
  file(zipSync(edited)),
  current,
  "ieee",
  never,
);
assert.ok(
  blocked.issues.some(
    (issue) => issue.id === "title-0" && issue.reason === "edited",
  ),
);
assert.equal(blocked.save, undefined);
const missing = await previewRefresh(
  draft,
  citationRows([first, book, second]),
  "ieee",
  never,
);
assert.ok(
  missing.issues.some(
    (issue) => issue.id === "title-0" && issue.reason === "missing",
  ),
);
assert.equal(missing.save, undefined);
const ambiguous = await previewRefresh(
  draft,
  [...current, current[3]],
  "ieee",
  never,
);
assert.ok(
  ambiguous.issues.some(
    (issue) => issue.id === "title-0" && issue.reason === "ambiguous",
  ),
);
assert.equal(ambiguous.save, undefined);
await assert.rejects(
  previewRefresh(file(citationDocx(sheet)), current, "ieee", never),
  /unlinked/,
);
console.log(
  "Linked DOCX round trip passed for real CSL, Arabic pinpoints, shared scans, style changes, notes, privacy, prose and blocked refreshes.",
);
