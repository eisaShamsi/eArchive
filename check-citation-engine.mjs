import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { citationRows } from "./citation-rows.js";
import { citationRuns, createFormatter } from "./citation-engine.js";
import { highlights } from "./featured-books.js";
import { messages } from "./ui-locales/citations.js";

const assets = (keys, ext) =>
  Object.fromEntries(
    keys.map((k) => [
      k,
      readFileSync(new URL("./csl/" + k + "." + ext, import.meta.url), "utf8"),
    ]),
  );
const styles = assets(
  ["apa", "mla", "chicago", "notes", "harvard", "ieee", "vancouver"],
  "csl",
);
const locales = assets(["ar", "en", "fr", "es", "zh"], "xml");
for (const row of Object.values(messages))
  assert(row.length === 5 && row.every((s) => s.trim()));
const format = createFormatter(styles, locales);
const volume = {
  title: "File 0255 Boundaries",
  repository: "British Library",
  id: "IOR/R/15/4/3",
  type: "records",
  year: "3 Jul 1934-29 Nov 1949",
};
const scan = {
  volume,
  folio: "65r",
  page: 130,
  url: "https://www.qdl.qa/en/archive/81055/vdc_100025675356.0x000083",
};
const other = {
  ...scan,
  folio: "64r",
  page: 128,
  url: "https://www.qdl.qa/en/archive/81055/vdc_100025675356.0x000081",
};
const book = highlights.find((b) => b.id === 62042949);
const rows = citationRows([book, scan, scan, other, null, highlights[1]]);
assert.equal(rows.length, 4);
assert.equal(
  citationRows([{ title: "<br>", url: "https://example.com/empty" }, book])
    .length,
  1,
);
const scans = citationRows(
  [1, 2].map((page) => ({
    title: "Same viewer",
    format: "records",
    url: "https://example.org/viewer",
    page,
  })),
);
assert.equal(scans.length, 2);
assert.equal(scans[0].work, scans[1].work);
const marks = [{ label: "page", value: "95" }];
const arabic = format(rows, "apa", "ar", marks);
assert.equal(arabic.bibliography.length, 3);
assert.match(arabic.entries[0].formatted, /حسين.*2013.*95/u);
assert.match(arabic.entries[1].formatted, /65r.*130/);
assert.match(arabic.entries[2].formatted, /64r.*128/);
assert.match(arabic.bibliography.join(" "), /IOR\/R\/15\/4\/3/);
assert.ok(arabic.bibliographyRich.flat().some((run) => run.italic));
const edited = format(rows, "apa", "ar", [{ label: "page", value: "111" }]);
assert.doesNotMatch(edited.entries[0].formatted, /95/);
assert.match(edited.entries[0].formatted, /111/);
assert.deepEqual(edited.bibliography, arabic.bibliography);

const notes = format(rows, "notes", "ar", marks);
assert.match(notes.entries[0].formatted, /طه حسين.*الأيام.*95/);
assert.match(notes.entries[1].formatted, /IOR\/R\/15\/4\/3.*000083.*65r.*130/);
assert.match(notes.entries[2].formatted, /000081.*64r.*128/);
for (const [style, lang] of [
  ["ieee", "en"],
  ["mla", "fr"],
  ["chicago", "es"],
  ["vancouver", "zh"],
  ["harvard", "en"],
]) {
  const result = format(rows, style, lang, marks);
  assert.equal(result.bibliography.length, 3);
  assert.equal(result.entries.length, 4);
  for (const s of [
    ...result.bibliography,
    ...result.entries.map((e) => e.formatted),
  ]) {
    assert.ok(s.trim());
    assert.doesNotMatch(s, /CSL STYLE ERROR|undefined|NaN|<div/);
  }
  if (style === "ieee") assert.match(result.entries[3].formatted, /\[3\]/);
  if (style === "vancouver") assert.equal(result.entries[0].formatted, "(1)");
}
const collision = citationRows(
  ["A", "B"].map((title, i) => ({
    title,
    author: "Smith, Jane",
    year: 2008,
    url: "https://example.org/" + i,
    format: "book",
  })),
);
const sameYear = format(collision, "apa", "en");
assert.match(sameYear.entries[0].formatted, /2008[a-b]/);
assert.notEqual(sameYear.entries[0].formatted, sameYear.entries[1].formatted);
assert.equal(
  citationRuns("<div><b>Foo</b> &amp; <i>Bar</i></div>")
    .map((t) => t.text)
    .join(" ")
    .replace(/\s+/g, " "),
  "Foo & Bar",
);
assert.throws(() => format([], "apa", "ar"));
assert.throws(() => format(rows, "constructor", "en"));
console.log(
  "CSL in-text citations, independent notes, editions, shared archival files, locators, disambiguation and seven styles passed",
);
