import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import { SaxesParser } from "saxes";
import { citationDocx } from "./citation-docx.js";

function read(bytes) {
  assert(bytes instanceof Uint8Array);
  const parts = {};
  for (const [path, file] of Object.entries(unzipSync(bytes))) {
    const xml = strFromU8(file);
    const parser = new SaxesParser({ xmlns: true });
    const tags = [];
    parser.on("opentag", ({ name, attributes }) =>
      tags.push({
        name,
        ...Object.fromEntries(
          Object.entries(attributes).map(([k, v]) => [k, v.value]),
        ),
      }),
    );
    parser.write(xml).close();
    parts[path] = { xml, find: (name) => tags.filter((t) => t.name === name) };
  }
  return parts;
}
const headings = { citations: "الاستشهادات", bibliography: "قائمة المراجع" };
const result = read(
  citationDocx({
    lang: "ar-AE",
    title: "مراجع خور المدفق",
    subtitle: "أرشيف عيسى · APA",
    headings,
    entries: [
      {
        title: "File 0255 Boundaries & maps",
        citation: "[1]",
        note: "File 0255 Boundaries, 65r.",
        noteRich: [
          { text: "File 0255 Boundaries", italic: true },
          { text: ", 65r." },
        ],
      },
      {
        title: "الأيام",
        citation: "(حسين، 2013)",
        note: "طه حسين، الأيام، ص. ٣٩.",
      },
      {
        citation: "(Author, 2000)",
        note: "</w:t><w:fldSimple/>\u0000\ud800🧭",
      },
    ],
    bibliography: ["الأيام", "Charles Dickens", "One\nTwo\tThree"],
    bibliographyRich: [[{ text: "الأيام", italic: true, bold: true }]],
  }),
);
const types = result["[Content_Types].xml"].find("Override");
for (const { PartName } of types) assert.ok(result[PartName.slice(1)]);
assert.equal(
  types.find((t) => t.PartName === "/word/footnotes.xml").ContentType,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml",
);
const root = result["_rels/.rels"].find("Relationship")[0];
assert.ok(root.Type.endsWith("/officeDocument"));
assert.equal(root.Target, "word/document.xml");
const rels = result["word/_rels/document.xml.rels"].find("Relationship");
for (const target of ["styles", "settings", "footnotes"]) {
  const rel = rels.find((r) => r.Type.endsWith("/" + target));
  assert.equal(rel.Target, target + ".xml");
  assert.ok(result["word/" + rel.Target]);
}
const doc = result["word/document.xml"];
const notes = result["word/footnotes.xml"];
const ids = (tags) => tags.map((t) => t["w:id"]);
assert.deepEqual(ids(doc.find("w:footnoteReference")), ["1", "2", "3"]);
assert.deepEqual(ids(notes.find("w:footnote")), ["-1", "0", "1", "2", "3"]);
assert.equal(notes.find("w:footnoteRef").length, 3);
assert.equal(notes.find("w:fldSimple").length, 0);
assert.ok(notes.xml.includes("&lt;/w:t&gt;&lt;w:fldSimple/&gt;🧭"));
assert.ok(doc.xml.includes("Boundaries &amp; maps"));
assert.ok(notes.xml.includes("ص. ٣٩"));
assert.ok(!doc.xml.includes("ص. ٣٩"));
assert.equal(doc.find("w:br").length, 1);
assert.equal(doc.find("w:tab").length, 1);
assert.equal(doc.find("w:iCs").length, 1);
assert.equal(doc.find("w:bCs").length, 1);
assert.equal(notes.find("w:i").length, 1);
assert.match(
  doc.xml,
  /<w:pStyle w:val="SourceTitle"\/><w:bidi\/><w:jc w:val="start"\/><\/w:pPr>.*?الأيام/,
);
assert.match(
  doc.xml,
  /<w:pStyle w:val="SourceTitle"\/><w:jc w:val="start"\/><\/w:pPr>.*?File 0255/,
);
assert.equal(
  doc.find("w:pStyle").filter((s) => s["w:val"] === "Bibliography").length,
  3,
);
const mixed = read(
  citationDocx({
    lang: "ar-AE",
    headings,
    entries: [
      {
        title: "ISBN 9789948168515 سرد الذات",
        citation: "[١]",
        note: "https://example.org/path/ كتاب سرد الذات (2009)، ٢٥",
      },
      {
        title: "English title",
        citation: "(Smith, 2009)",
        note: "English footnote",
      },
    ],
    bibliography: ["doi:10.1234/study التخطيط الوطني", "English bibliography"],
  }),
);
const mixedDoc = mixed["word/document.xml"];
const mixedNotes = mixed["word/footnotes.xml"];
const paragraphs = (part) => part.xml.match(/<w:p>.*?<\/w:p>/gs);
const checkDirection = (part, text, rtl) => {
  const xml = paragraphs(part).find((p) => p.includes(text));
  assert.ok(xml, text);
  assert.equal(xml.includes("<w:bidi/>"), rtl, text);
  assert.ok(xml.includes('<w:jc w:val="start"/>'), text);
};
for (const text of ["[١]", "سرد الذات", "التخطيط الوطني"])
  checkDirection(mixedDoc, text, true);
for (const text of ["English title", "(Smith, 2009)", "English bibliography"])
  checkDirection(mixedDoc, text, false);
checkDirection(mixedNotes, "كتاب سرد الذات", true);
checkDirection(mixedNotes, "English footnote", false);
checkDirection(mixedNotes, "<w:separator/>", true);
assert.match(
  mixedDoc.xml,
  /<w:rtl w:val="0"\/><\/w:rPr><w:t[^>]*>ISBN 9789948168515<\/w:t>/,
);
assert.match(
  mixedDoc.xml,
  /<w:rtl w:val="0"\/><\/w:rPr><w:t[^>]*>doi:10.1234\/study<\/w:t>/,
);
assert.match(
  mixedNotes.xml,
  /<w:rtl w:val="0"\/><\/w:rPr><w:t[^>]*>https:\/\/example.org\/path\/\u200e<\/w:t>/,
);
for (const lang of ["en", "zh-Hans", "es", "fr"]) {
  const extra = read(
    citationDocx({
      lang,
      headings: { citations: "Citations", bibliography: "References" },
      entries: [],
      bibliography: ["资料", "Études"],
    }),
  );
  const body = extra["word/document.xml"];
  assert.equal(body.find("w:footnoteReference").length, 0);
  assert.equal(body.find("w:bidi").length, 0);
  assert.ok(!body.xml.includes("undefined"));
  assert.ok(body.xml.includes("资料"));
}
console.log(
  "DOCX citations, footnotes, bibliography, package links, RTL and safe rich text passed",
);
