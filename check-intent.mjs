import assert from "node:assert/strict";
import {
  intentRank,
  parseIntent,
  searchIntent,
  titleMatches,
} from "./search-intent.js";
for (const query of [
  "مسلسل اشحفان",
  "سيناريو مسلسل إشحفان",
  "المسلسل «أشحفان»",
  "قصة مسلسل إِشْحَفَان",
]) {
  const intent = parseIntent(query);
  assert.equal(intent.kind, "television");
  const rank = (title, format, summary) =>
    intentRank({ title, format, summary }, intent);
  assert.equal(rank("امید شماره نهم مسلسل ۴۴", "journal"), Infinity);
  assert.equal(rank("مسلسل آخر", "television"), Infinity);
  assert.equal(rank("إشحفان", "television"), 0);
  assert.ok(rank("سيناريو إشحفان", "book") > 0);
  assert.ok(Number.isFinite(rank("حوار", "journal", "قصة اشحفان")));
}
assert.equal(parseIntent("مسلسل"), null);
assert.equal(parseIntent("عمان عبر التاريخ"), null);
assert.equal(parseIntent("برنامج إذاعي عن دبي").kind, "radio");
assert.equal(parseIntent("كتاب إلكتروني عن التاريخ").subject, "التاريخ");
assert.equal(
  intentRank(
    { title: "Persian Gulf", format: "maps" },
    parseIntent("خرائط الخليج العربي"),
  ),
  0,
);
assert.equal(
  intentRank(
    { title: "خليج", format: "maps" },
    parseIntent("خرائط الخليج العربي"),
  ),
  Infinity,
);

const fort = searchIntent("قلعة بهلا");
for (const title of [
  "معركة قلعة الشقيف 1982 : روايتان",
  "قلعة نزوى",
  "مدينة بهلا",
  "قلعة بهلال",
  "قلعة أخرى قرب بهلا",
])
  assert.equal(intentRank({ title }, fort), Infinity);
for (const title of [
  "قلعة بهلا",
  "قَلْعَة بَهْلاء",
  "Bahla Fort in Oman 1.JPG",
  "Bahla Castle",
  "تاريخ قلعة بهلا",
])
  assert.ok(Number.isFinite(intentRank({ title }, fort)));
assert.equal(
  intentRank({ title: "معركة قلعة الشقيف", author: "بهلا" }, fort),
  Infinity,
);
assert.ok(
  Number.isFinite(
    intentRank({ title: "القلاع العمانية", summary: "ترميم قلعة بهلا" }, fort),
  ),
);
assert.equal(
  intentRank(
    { title: "عمان خلال القرن التاسع عشر" },
    searchIntent("عمان عبر التاريخ"),
  ),
  Infinity,
);
assert.equal(
  intentRank({ title: "قلعة الشقيف", fullTextQuery: "قلعة" }, fort),
  Infinity,
);
assert.equal(intentRank({ title: "نص", fullTextQuery: "قلعة بهلا" }, fort), 5);
for (const query of ["قلعة بهلا", "قلعة بهلاء", "«قلعة بهلا»", "Bahla Fort"]) {
  const intent = searchIntent(query);
  assert.ok(intent.phrase);
  assert.ok(titleMatches({ title: "تاريخ قلعة بهلا" }, intent));
  assert.ok(titleMatches({ title: "Bahla_Fort.jpg" }, intent));
  const other = { title: "قلعة الفرع الأثرية: دراسة وصفية تحليلية" };
  assert.equal(intentRank(other, intent), Infinity);
  assert.equal(titleMatches({ ...other, fullTextQuery: query }, intent), false);
}
