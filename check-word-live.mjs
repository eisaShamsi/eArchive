import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { nativeText } from "./word-direction.js";
import { citationRows } from "./citation-rows.js";
import { createFormatter } from "./citation-engine.js";
import {
  createField,
  planLinks,
  serialize,
  readLinks,
  fingerprint,
  plainLines,
} from "./word-live-plan.js";
import { canLink, insertLive, applyLive, forgetMissing } from "./word-live.js";

const assets = (keys, ext) =>
  Object.fromEntries(
    keys.map((k) => [
      k,
      readFileSync(new URL("./csl/" + k + "." + ext, import.meta.url), "utf8"),
    ]),
  );
const format = createFormatter(
  assets(["apa", "notes", "ieee"], "csl"),
  assets(["ar", "en"], "xml"),
);
const send = ({ rows, marks, style, lang }) => format(rows, style, lang, marks);
const records = [
  {
    title: "Road maps",
    author: "Smith, James",
    year: "2001",
    url: "https://example.org/a",
  },
  {
    title: "سرد الذات",
    author: "سلطان القاسمي",
    year: "2009",
    isbn: "9789948168515",
    url: "https://example.org/b",
  },
  {
    title: "Other",
    author: "White, Jane",
    year: "1989",
    url: "https://example.org/c",
  },
];
const rows = citationRows(records);
const reordered = citationRows(records.toReversed());
const make = async (mode, index, value = "") => {
  const marks = rows.map((_, i) => ({
    label: "page",
    value: i === index ? value : "",
  }));
  const style = "apa",
    lang = "en";
  const result = format(rows, mode === "notes" ? mode : style, lang, marks);
  const lines =
    mode === "bibliography"
      ? result.bibliographyRich
      : [result.entries[index].rich];
  const f = await createField({ rows, style, lang, mode, index, marks, lines });
  return { f, text: plainLines(lines) };
};
// Reopening an existing Arabic citation on another host should not
// manufacture an edit just to change its directional formatting.
const original = await make("inline", 1, "25");
const marked = nativeText(original.text, "en");
assert.notEqual(marked, original.text);
assert.equal(
  nativeText(original.text, "en", "inline"),
  "\u200f" + marked + "\u200f",
);
assert.equal(
  nativeText("English text", "ar", "inline"),
  "\u2066English text\u2069",
);
for (const [web, text] of [
  [true, original.text],
  [false, marked],
  [true, nativeText(original.text, "en", "inline")],
]) {
  const f = { ...original.f, digest: await fingerprint(text) };
  const snapshot = { web, raw: serialize([f]), texts: [text] };
  const same = await planLinks(snapshot, rows, {}, send);
  assert.equal(same.changes.length, 0);
  assert.equal(readLinks(same.next).fields[0].digest, f.digest);
  const updated = await planLinks(
    snapshot,
    rows,
    { marks: { [f.id]: { label: "page", value: "27" } } },
    send,
  );
  const replacement = updated.changes[0].after;
  assert.match(replacement, /27/);
  assert.equal(
    readLinks(updated.next).fields[0].digest,
    await fingerprint(
      web ? nativeText(replacement, "en", "inline") : replacement,
    ),
  );
}

const added = await Promise.all([
  make("inline", 1, "25"),
  make("inline", 0, "3"),
  make("inline", 1, "40"),
  make("notes", 0, "21"),
  make("bibliography", 0),
]);
const raw = serialize(added.map((a) => a.f)),
  texts = added.map((a) => a.text);
assert.equal(readLinks(raw).sets.length, 2);
assert.doesNotMatch(raw, /Road maps|White|example.org|9789948168515/);
assert.equal(
  (await planLinks({ raw, texts }, reordered, {}, send)).changes.length,
  0,
);
const plan = await planLinks(
  { raw, texts },
  reordered,
  { style: "ieee", combine: true },
  send,
);
const fields = readLinks(plan.next).fields;
assert.deepEqual(
  fields.map((f) => f.index),
  [0, 1, 0, 0, 0],
);
const after = added.map(
  ({ f, text }) => plan.changes.find((c) => c.id === f.id)?.after ?? text,
);
assert.match(after[0], /\[1,.*25/);
assert.match(after[1], /\[2,.*3/);
assert.match(after[2], /\[1,.*40/);
assert.equal(after[3], texts[3]);
assert.doesNotMatch(after[4], /Other/);
assert.equal(
  (
    await planLinks(
      { raw: plan.next, texts: after },
      rows,
      { combine: true },
      send,
    )
  ).changes.length,
  0,
);
const edit = await planLinks(
  { raw, texts },
  rows,
  { marks: { [fields[3].id]: { label: "page", value: "32" } } },
  send,
);
assert.equal(edit.changes.length, 1);
assert.equal(edit.changes[0].mode, "notes");
assert.match(edit.changes[0].after, /32/);
await assert.rejects(planLinks({ raw, texts }, [rows[1]], {}, send), /missing/);
await assert.rejects(
  planLinks(
    { raw, texts },
    rows,
    { marks: { [fields[0].id]: { label: "chapter", value: "<> " } } },
    send,
  ),
  /invalidMark/,
);
for (const bad of [
  { id: "otherBookmark" },
  { id: fields[1].id },
  { set: 100 },
  { index: -1 },
  { style: "arbitrary" },
  { mode: "random" },
  { digest: "" },
  { lang: "--" },
  { mark: { label: "bad", value: "3" } },
]) {
  const broken = JSON.parse(raw);
  Object.assign(broken.fields[0], bad);
  assert.throws(() => readLinks(JSON.stringify(broken)));
}
assert.throws(() => readLinks("x".repeat(451000)), /invalid/);
assert.equal(await fingerprint("a\nb"), await fingerprint("a\vb"));
assert.notEqual(await fingerprint("a b"), await fingerprint("a\nb"));
assert.equal(
  canLink({
    office: { context: { requirements: { isSetSupported: () => false } } },
    word: { run() {} },
  }),
  false,
);
assert.throws(() => applyLive({}, plan), /liveUnsupported/);
assert.throws(() => forgetMissing({}, {}), /liveUnsupported/);
await assert.rejects(insertLive({}, {}), /liveUnsupported/);
console.log(
  "Live Word plans preserve repeated locators and native notes, validate bindings and reconcile IEEE order and cited-only bibliographies.",
);
