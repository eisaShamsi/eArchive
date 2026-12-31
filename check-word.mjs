import { textDirection, nativeText } from "./word-direction.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SaxesParser } from "saxes";
import {
  fileProjects,
  alignWordParagraphs,
  wordHtml,
  insertAtCursor,
  maxBackup,
  supported,
} from "./word-adapter.js";
import { reduceLibrary } from "./library-store.js";
import { languages, messages } from "./ui-locales/word.js";

for (const terms of Object.values(messages)) {
  assert.equal(terms.length, languages.length);
  assert(terms.every((s) => s.trim()));
}
const manifest = await readFile("public/word.xml", "utf8");
const parser = new SaxesParser({ xmlns: true });
const elements = [];
parser.on("opentag", (node) => elements.push(node));
parser.write(manifest).close();
const attr = (el, k) =>
  elements.find((node) => node.local === el).attributes[k].value;
assert.equal(attr("OfficeApp", "xsi:type"), "TaskPaneApp");
assert.equal(attr("Host", "Name"), "Document");
assert.equal(attr("Set", "Name"), "WordApi");
assert.equal(
  attr("SourceLocation", "DefaultValue"),
  "https://earchive.ae/word.html?office=1",
);
assert.match(manifest, /<Permissions>ReadWriteDocument<\/Permissions>/);
for (const el of ["IconUrl", "HighResolutionIconUrl"]) {
  const path = new URL(attr(el, "DefaultValue"));
  assert.equal(path.origin, "https://earchive.ae");
  const icon = await readFile("public" + path.pathname);
  assert.equal(icon.readUInt32BE(16), el === "IconUrl" ? 32 : 64);
}
const { state } = reduceLibrary(undefined, {
  type: "createProject",
  name: "Sources",
  record: { title: "City record", url: "https://example.org/a", year: "1912" },
  tags: ["private-tag"],
  note: "private-note",
});
const file = new File([JSON.stringify(state)], "backup.json");
const parsed = await fileProjects(file);
assert.equal(parsed.projects[0].rows[0].item.title, "City record");
assert.doesNotMatch(JSON.stringify(parsed), /private-/);
await assert.rejects(fileProjects(new File(["{}"], "backup.json")));
await assert.rejects(fileProjects({ name: "huge.json", size: maxBackup + 1 }));
const ris = "TY  - BOOK\nTI  - Cities\nUR  - https://example.org/1\nER  -\n";
const imported = await fileProjects(new File([ris, ris], "books.ris"));
assert.equal(imported.projects[0].rows.length, 1);
assert.equal(imported.duplicates, 1);
const calls = [];
const selection = {
  insertHtml(...args) {
    calls.push(["html", ...args]);
  },
  insertFootnote(s) {
    calls.push(["note", s]);
  },
};
const office = {
  context: {
    requirements: {
      isSetSupported: (api, v) =>
        api === "WordApi" && ["1.1", "1.5"].includes(v),
    },
  },
};
const word = {
  run: (fn) =>
    fn({
      document: { getSelection: () => selection },
      sync: async () => {
        calls.push("sync");
      },
    }),
};
const host = { office, word };
const lines = [
  [
    { text: "Dubai & <img src=x>", italic: true },
    { text: " ص ٢", bold: true },
  ],
];
await insertAtCursor(host, "inline", lines);
await insertAtCursor(host, "notes", lines);
await insertAtCursor(host, "bibliography", [...lines, [{ text: "Other" }]]);
const safe = "<i>Dubai &amp; &lt;img src=x&gt;</i><b> ص ٢</b>";
assert.deepEqual(calls, [
  ["html", '<span dir="ltr">' + safe + "</span>", "End"],
  "sync",
  ["note", "Dubai & <img src=x> ص ٢"],
  "sync",
  [
    "html",
    '<p dir="ltr" style="text-align:left">' +
      safe +
      '</p><p dir="ltr" style="text-align:left">Other</p>',
    "End",
  ],
  "sync",
]);
assert(!supported(undefined));
await assert.rejects(insertAtCursor({}, "inline", lines));
await assert.rejects(insertAtCursor(host, "notes", []));
const legacy = {
  context: { requirements: { isSetSupported: (_, v) => v === "1.1" } },
};
await assert.rejects(insertAtCursor({ office: legacy, word }, "notes", lines));
assert.equal(calls.length, 6);
for (const [text, lang, dir] of [
  ["١. (القاسمي، 2009، ص ٢٥)", "en", "rtl"],
  ["[2] Smith, Mary. (2009)", "ar", "ltr"],
  ["https://example.org/1  سرد الذات", "en", "rtl"],
  ["doi:10.1000/xyz، سرد الذات", "en", "rtl"],
  ["١. ISBN 9789948168515", "ar", "ltr"],
  ["[25]", "ar-AE", "rtl"],
  ["[25]", "en-US", "ltr"],
  ["۲۵. پژوهش", "en", "rtl"],
  ["[3] 研究", "ar", "ltr"],
  ["(1) מחקר", "en", "rtl"],
])
  assert.equal(textDirection(text, lang), dir);
const url = "https://example.org/books/68";
const mixed = "سرد الذات (2009)، ٢٥، " + url;
assert.equal(nativeText("(Smith, 2009)", "ar"), "\u2066(Smith, 2009)\u2069");
assert.equal(
  nativeText("رابط " + url + ".", "ar"),
  "\u2067رابط \u2066" + url + "\u2069.\u2069",
);
assert.equal(
  nativeText(mixed + "\nEnglish entry", "en"),
  "\u2067سرد الذات (2009)، ٢٥، \u2066" + url + "\u2069\u2069\nEnglish entry",
);
assert.match(
  wordHtml([[{ text: mixed }], [{ text: "Research" }]], "bibliography", "ar"),
  /^<p dir="rtl" style="text-align:right">.*<\/p><p dir="ltr" style="text-align:left">Research<\/p>$/,
);
const items = [
  { text: "(Smith, 2009) ورد في كتاب", alignment: "Left" },
  { text: "(Smith, 2009) A reference in English", alignment: "Right" },
  { text: "كتاب", alignment: "Justified" },
  { text: "عنوان", alignment: "Centered" },
  { text: " ", alignment: "Left" },
];
let syncs = 0;
assert.equal(
  await alignWordParagraphs(
    {
      sync: async () => {
        syncs++;
      },
    },
    [
      {
        range: { paragraphs: { load() {}, items } },
        lang: "ar",
        inline: "(Smith, 2009)",
      },
    ],
  ),
  true,
);
assert.deepEqual(
  items.map((i) => i.alignment),
  ["Right", "Left", "Justified", "Centered", "Left"],
);
assert.equal(syncs, 2);
const main = { text: "الإحالة في حاشية سفلية", alignment: "Left" };
const note = { text: "\u0002 " + mixed, alignment: "Left" };
const rangeFor = (p) => ({ paragraphs: { load() {}, items: [p] } });
const selectionWithNote = {
  insertFootnote(text) {
    assert.equal(text, nativeText(mixed, "en"));
    return { body: rangeFor(note), reference: rangeFor(main) };
  },
};
const staticHost = {
  office,
  word: {
    run: (fn) =>
      fn({
        document: { getSelection: () => selectionWithNote },
        sync: async () => {},
      }),
  },
};
assert.equal(
  await insertAtCursor(staticHost, "notes", [[{ text: mixed }]], "en"),
  true,
);
assert.deepEqual([main.alignment, note.alignment], ["Right", "Right"]);
console.log(
  "Word manifest, project and RIS snapshots, privacy and WordApi adapter passed.",
);
