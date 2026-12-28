import assert from "node:assert/strict";
import { evidenceFor } from "./cross-evidence.js";
import { assessContexts, assessment } from "./cross-review.js";
const term = "خور المدفق";
const source = (url, excerpt) => ({
  url: "https://" + url,
  title: term,
  excerpt,
});
const rows = [
  source("a.org/1", "يقع خور المدفق على الساحل."),
  source("a.org/2"),
  source("b.org/1"),
  source("c.org/3"),
  source("d.org/4"),
];
const stats = evidenceFor(rows, [term]);
assessContexts(stats.items);
const reviews = new Map();
const assess = () => assessment(stats, reviews);
assert.equal(assess().support, null);
assert.equal(assess().coverage, 5);
for (const item of stats.items) reviews.set(item.id, "unclear");
assert.equal(assess().support, null);
assert.equal(assess().unclear, 5);
for (const item of stats.items.filter((i) => i.origin === "a.org"))
  reviews.set(item.id, "supports");
assert.equal(assess().support, 2);
reviews.set(stats.items.find((i) => i.origin === "b.org").id, "supports");
assert.equal(assess().support, 4);
for (const item of stats.items) reviews.set(item.id, "supports");
assert.equal(assess().support, 5);
reviews.set(stats.items[1].id, "disputes");
assert.ok(assess().conflict);
assert.equal(assess().coverage, null);
assert.equal(assess().support, null);
const denied = evidenceFor(
  [...rows, source("e.org/3", "لم يكن خور المدفق ميناءً.")],
  [term],
);
assessContexts(denied.items);
const warning = denied.items.find((i) => i.warning);
assert.equal(warning.warning.kind, "negated");
assert.equal(assessment(denied, new Map()).coverage, null);
assert.equal(
  assessment(denied, new Map([[warning.id, "unclear"]])).support,
  null,
);
assert.equal(assessment(denied, new Map([[warning.id, "unclear"]])).pending, 0);
console.log(
  "Review, distinct sources, tiers, uncertainty, conflicts and context passed.",
);
const volume = evidenceFor(
  [
    {
      url: "https://archive.org/details/history",
      title: "History",
      passages: [
        {
          excerpt: "يُذكر خور المدفق في هذه الوثيقة.",
          url: "https://archive.org/details/history/page/n6",
        },
        {
          excerpt: "لم يكن خور المدفق ميناءً.",
          url: "https://archive.org/details/history/page/n17",
        },
      ],
    },
  ],
  [term],
);
assessContexts(volume.items);
assert.equal(volume.items.length, 1);
assert.equal(volume.items[0].warning.kind, "negated");
assert.equal(
  volume.items[0].warning.url,
  "https://archive.org/details/history/page/n17",
);
assert.equal(assessment(volume, new Map()).support, null);
