import assert from "node:assert/strict";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { citationDocx } from "./citation-docx.js";
import { openPackage } from "./refresh-package.js";

const body = "word/document.xml",
  notes = "word/footnotes.xml";
const meta = "customXml/item1.xml";
const manifest = { lang: "ar", a: "A & <B>", nested: { locator: "ملف ٣" } };
const source = {
  title: "أرشيف عيسى",
  subtitle: "APA",
  lang: "ar",
  headings: { citations: "استشهادات", bibliography: "قائمة المراجع" },
  entries: [
    {
      title: "سرد الذات",
      citation: "القاسمي، 2009",
      note: "ملف ٣\nص ٧\tورقة https://example.org/a.",
    },
    { title: "Archives", citation: "[2]", note: "English notes." },
  ],
  bibliography: ["Archive records 1", "السجلات التاريخية"],
  manifest,
};
const bytes = citationDocx(source);
const open = (d) => openPackage(new File([d], "document.docx"));
const field = (pkg, id) => pkg.fields.find((f) => f.id === id);
const initial = await open(bytes);
assert.deepEqual(initial.manifest, manifest);
assert.equal(initial.fields.length, 9);
assert.ok(initial.fields.every((f) => !f.locked));
assert.equal(
  field(initial, "note-0").text,
  "ملف ٣\nص ٧\tورقة \u200ehttps://example.org/a\u200e.",
);
const original = unzipSync(bytes);
const read = (files, part = body) => strFromU8(files[part]);
const changeDoc = (before, after, part = body) => ({
  ...original,
  [part]: strToU8(read(original, part).replace(before, after)),
});
const doc = (before, after, part) =>
  open(zipSync(changeDoc(before, after, part)));
const control = (text, id) =>
  text
    .match(/<w:sdt>.*?<\/w:sdt>/gs)
    .find((control) => control.includes("eArchive:1:" + id + '"'));
const edit = (pkg, id, text) =>
  pkg.save(pkg.manifest, new Map([[id, [{ text }]]]));
const narrative =
  "<w:p><w:r><w:t>Context 🧭 and an unrelated phrase</w:t></w:r></w:p>\r\n";
const media = Uint8Array.from(
  { length: 100000 },
  (_, i) => (i * (i >>> 4) + (i >>> 7)) & 255,
);
const parts = changeDoc("<w:body>", "<w:body>" + narrative);
parts["word/media/image1.png"] = media;
const data = zipSync(parts);
const pkg = await open(data);
const next = { ...manifest, a: "new <&> item", unknown: "عنوان" };
const hostile = '</w:t><w:fldSimple w:instr="foo"/> & "كتاب"';
const refreshed = pkg.save(
  next,
  new Map([
    ["inline-0", [{ text: "[3]" }]],
    ["title-1", [{ text: "البحر", bold: true }]],
    ["note-1", [{ text: hostile, italic: true }]],
    ["bib-0", [{ text: "الأدب الحديث" }]],
    ["bib-1", [{ text: "Early cities" }]],
  ]),
);
const updated = await open(refreshed);
assert.deepEqual(updated.manifest, next);
assert.equal(field(updated, "inline-0").text, "[3]");
assert.equal(field(updated, "title-1").text, "البحر");
assert.equal(field(updated, "note-1").text, hostile);
const result = unzipSync(refreshed);
for (const [path, bytes] of Object.entries(parts)) {
  if (![body, notes, meta].includes(path))
    assert.deepEqual(result[path], bytes);
}
assert.ok(read(result).includes(narrative));
assert.ok(read(result).includes(control(read(original), "title-0")));
assert.match(
  read(result),
  /<w:t[^>]*>البحر<\/w:t>.*?<\/w:sdt>.*?w:footnoteReference w:id="2"/,
);
assert.ok(!read(result, notes).includes("<w:fldSimple"));
assert.ok(read(result, notes).includes("<w:i/>"));
const footnote = unzipSync(edit(pkg, "note-0", "New title"));
assert.match(
  read(footnote, notes),
  /w:val="FootnoteText"\/><w:jc w:val="start"\/><\/w:pPr>.*?w:footnoteRef\/>.*?New title/,
);
// Neutral text follows the original document language. On older exports,
// accept only the exact original generated properties, never a custom edit.
const neutral = unzipSync(edit(pkg, "note-1", "[2]"));
assert.match(
  read(neutral, notes),
  /w:val="FootnoteText"\/><w:bidi\/><w:jc w:val="start"\/><\/w:pPr>.*?w:footnoteRef\/>.*?\[2\]/,
);
const legacy = await doc(
  '<w:ind w:start="360" w:hanging="360"/><w:jc w:val="start"/>',
  '<w:ind w:left="360" w:hanging="360"/>',
);
const redirected = unzipSync(
  edit(legacy, "bib-0", "https://example.org/a/ كتاب"),
);
const redirectedField = field(await open(zipSync(redirected)), "bib-0");
assert.equal(redirectedField.text, "\u200ehttps://example.org/a/\u200e كتاب");
assert.equal(redirectedField.locked, false);
assert.match(
  read(redirected),
  /w:val="Bibliography"\/><w:bidi\/><w:ind w:start="360" w:hanging="360"\/><w:jc w:val="start"\/>/,
);
const standard = '<w:ind w:start="360" w:hanging="360"/>';
const spaced = await doc(
  standard,
  "\r\n  " + standard.replace("/>", " />") + "\r\n",
);
assert.match(
  read(unzipSync(edit(spaced, "bib-0", "بحار"))),
  /<w:bidi\/><w:ind w:start="360" w:hanging="360"\/>.*?بحار/,
);
assert.match(
  read(result),
  /w:val="Bibliography"\/><w:bidi\/><w:ind w:start="360".*?الأدب الحديث/,
);
assert.match(
  read(result),
  /w:val="Bibliography"\/><w:ind w:start="360".*?Early cities/,
);
assert.equal(field(await open(data), "inline-0").text, "القاسمي، 2009");
const bib = control(read(original), "bib-0");
for (const [before, after] of [
  [bib, "<w:r><w:t>Author prose</w:t></w:r>" + bib],
  ['<w:ind w:start="360"', '<w:ind w:start="720"'],
  [standard + '<w:jc w:val="start"/>', standard + '<w:jc w:val="center"/>'],
]) {
  const changed = await doc(before, after);
  const written = unzipSync(edit(changed, "bib-0", "الأدب الحديث"));
  assert.equal(
    read(written),
    read(original)
      .replace(before, after)
      .replace("Archive records 1", "الأدب الحديث"),
  );
}
for (const complex of [
  bib.replace("<w:sdtPr>", '<w:sdtPr><w:lock w:val="contentLocked"/>'),
  bib.replace("<w:sdtPr>", "<w:sdtPr><w:dataBinding/>"),
  bib.replace("<w:sdtContent>", "<w:sdtContent><w:bookmarkStart/>"),
  bib.replace("<w:r>", "<w:r><w:hyperlink/>"),
  bib.replace("<w:r>", '<w:r><w:rPr><w:color w:val="ff0088"/></w:rPr>'),
  "<w:ins>" + bib + "</w:ins>",
]) {
  const edited = await doc(bib, complex);
  assert.equal(field(edited, "bib-0").locked, true);
  assert.throws(() => edit(edited, "bib-0", "NO"), /conflict/);
  const written = unzipSync(edit(edited, "bib-1", "Elsewhere"));
  assert.ok(read(written).includes(complex));
}
assert.throws(() => edit(pkg, "unknown", ""), /conflict/);
await assert.rejects(doc(bib, bib + bib), /conflict/);
await assert.rejects(
  open(zipSync({ ...parts, "customXml/item2.xml": parts[meta] })),
  /conflict/,
);
await assert.rejects(
  open(citationDocx({ ...source, manifest: undefined })),
  /unlinked/,
);
await assert.rejects(doc("<w:body>", "<w:body>bad</w:p>"), /invalid/);
await assert.rejects(
  doc(
    "../customXml/item1.xml",
    "../customXml/item2.xml",
    "word/_rels/document.xml.rels",
  ),
  /unlinked/,
);
await assert.rejects(
  doc("word/document.xml", "word/other.xml", "_rels/.rels"),
  /invalid/,
);
await assert.rejects(
  doc("document.main+xml", "macroEnabled.main+xml", "[Content_Types].xml"),
  /protected/,
);
await assert.rejects(
  doc("<w:document", "<!DOCTYPE w:document><w:document"),
  /protected/,
);
await assert.rejects(
  doc(
    "<w:footnotePr>",
    "<w:documentProtection/><w:footnotePr>",
    "word/settings.xml",
  ),
  /protected/,
);
for (const name of [
  "word/vbaProject.bin",
  "_xmlsignatures/sig1.xml",
  "word/activeX/data.xml",
]) {
  await assert.rejects(
    open(zipSync({ ...original, [name]: strToU8("x") })),
    /protected/,
  );
}
await assert.rejects(
  open(zipSync({ ...original, "../invalid.xml": strToU8("x") })),
  /invalid/,
);
await assert.rejects(
  open(zipSync({ ...original, "Word/Document.xml": original[body] })),
  /invalid/,
);
await assert.rejects(openPackage({ size: 21 * 1024 * 1024 }), /tooLarge/);
await assert.rejects(open(data.subarray(0, 20)), /invalid/);
// Corrupt both size fields in a valid archive. Even if the declarations
// agree, the reader must not accept a truncated stream or allocate >64 MiB.
for (const [size, code] of [
  [1, /invalid/],
  [65 * 1024 * 1024, /tooLarge/],
]) {
  const corrupt = bytes.slice(),
    view = new DataView(corrupt.buffer);
  const central = view.getUint32(corrupt.length - 6, true);
  view.setUint32(22, size, true);
  view.setUint32(central + 24, size, true);
  await assert.rejects(open(corrupt), code);
}
const corrupted = bytes.slice();
corrupted[14] ^= 1;
await assert.rejects(open(corrupted), /invalid/);
console.log(
  "Linked DOCX controls, multilingual direction, native notes, protected edits, ZIP validation and preservation of unrelated parts passed.",
);
