import assert from "node:assert/strict";
import { intentRank, parseIntent } from "./search-intent.js";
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
