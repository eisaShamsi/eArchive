import assert from "node:assert/strict";
import { crossCheckRows, merge, normalize } from "./sources.js";
import { evidenceFor } from "./cross-evidence.js";
import { matches } from "./advanced.js";

const make = (values) =>
  normalize({
    title: "تاريخ الشارقة",
    code: "9780306406157",
    year: 1950,
    language: "ar",
    source: "Open Library",
    url: "https://openlibrary.org/books/OL1M",
    ...values,
  });
const first = make();
const second = make({
  year: 1956,
  source: "Google Books",
  url: "https://books.google.com/books?id=xxx",
  excerpt: "دوّن تاريخ الشارقة عام ١٩٥٠",
});
const other = make({ code: "9780140328721", url: "https://example.org/item" });
const cards = merge([first, second, other]);
assert.equal(cards.length, 2);
const shown = [cards[0]];
const check = (list, options) =>
  evidenceFor(crossCheckRows(list, options), ["الشارقة"]);
for (const list of [shown, merge(shown), [{ ...shown[0] }]]) {
  const stats = check(list);
  assert.equal(stats.items.length, 1);
  assert.equal(stats.items[0].mismatch, true);
  assert.equal(stats.duplicates, 1);
  assert.equal(stats.excerpts, 1);
  assert.equal(stats.items[0].url, second.refs[0][1]);
  assert.equal(stats.items[0].source, "Google Books");
  assert.equal(stats.items[0].copies[0].url, first.refs[0][1]);
}
for (const options of [
  { source: "Open Library" },
  { accept: (row) => matches(row, { language: "ara", to: 1953 }) },
]) {
  const one = check(shown, options);
  assert.equal(one.items[0].mismatch, false);
  assert.equal(one.items[0].year, "1950");
  assert.equal(one.duplicates, 0);
  assert.equal(one.excerpts, 0);
}
assert.deepEqual(crossCheckRows(shown, { source: "Google Books" }), [second]);
assert.equal(check(shown, { source: "Other" }).items.length, 0);
assert.equal(first.refs.length, 1);
assert.equal(shown[0].refs.length, 2);

// Saved snapshots must not borrow live records or attribute a snippet from
// one source to a different source when the original rows are unavailable.
const restored = JSON.parse(JSON.stringify(shown));
assert.deepEqual(crossCheckRows(restored), restored);
assert.deepEqual(crossCheckRows(restored, { source: "Google Books" }), []);
assert.equal(
  crossCheckRows(restored, { source: "Open Library" })[0].refs.length,
  1,
);
assert.equal(check(shown).duplicates, 1);
console.log("Merged evidence, date conflicts, filters and snapshots passed.");
