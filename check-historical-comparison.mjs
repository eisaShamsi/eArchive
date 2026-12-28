import assert from "node:assert/strict";
import { evidenceFor } from "./cross-evidence.js";
import { assessment, assessContexts } from "./cross-review.js";
import {
  historicalComparison,
  supportingGroups,
} from "./historical-comparison.js";
import { searchPages } from "./gulf-pages.js";
import { placeFor } from "./places.js";

function compare(rows, terms) {
  const stats = evidenceFor(rows, terms);
  assessContexts(stats.items);
  stats.history = historicalComparison(stats.items);
  return stats;
}
function gulf(terms) {
  return compare(searchPages(["qdl", "agda"], terms, {}).items, terms);
}
const query = "خور المدفق";
const creek = gulf([query, ...(await placeFor(query)).aliases]);
const { findings, groups, chronology } = creek.history;
assert.equal(chronology.length, 8);
assert.equal(groups[0].ids.length, 6);
assert.equal(findings.length, 3);
const main = findings[0];
assert.equal(main.references, 4);
assert.equal(main.distinct, 1);
assert.ok(main.repeated && !main.differs);
assert.ok(
  main.facts.every((f) => f.value === 14 && f.landmark === "Ras al Khaimah"),
);
assert.ok(main.facts.some((f) => f.url.includes("page=369")));
assert.equal(assessment(creek, new Map()).support, null);
const accepted = new Map(main.facts.map((f) => [f.id, "supports"]));
const reviewed = assessment(creek, accepted);
assert.equal(reviewed.yes, 2);
assert.deepEqual(reviewed.credit, { count: 1, providers: 1 });
assert.equal(reviewed.support, 2);
assert.equal(reviewed.coverage, 3);

const shamis = gulf(["آل بوشامس", "آل بو شامس"]).history.findings.find(
  (f) => f.event === "branch",
);
assert.equal(new Set(shamis.facts.map((f) => f.url)).size, 3);
assert.equal(shamis.references, 1);
assert.ok(!shamis.differs && !shamis.repeated);

// One person, two different reported birth years. A separate death date,
// an explicitly Hijri date and an ambiguous date do not create conflicts.
function sample(...excerpts) {
  return compare(
    excerpts.map((excerpt, i) => ({
      title: "Archive " + i,
      url: "https://provider" + i + ".test/record",
      ...(typeof excerpt === "string" ? { excerpt } : excerpt),
    })),
    ["سالم"],
  );
}
const dates = sample(
  "ولد سالم عام ١٩٢٠.",
  "ولد سالم عام 1921.",
  "توفي سالم سنة 1960.",
  "ولد سالم سنة 1340 هـ.",
  "يقال إن سالم ولد سنة ١٩١٩.",
);
const [left, right] = dates.items;
assert.deepEqual(dates.history.conflicts, new Set([left.id, right.id]));
const decisions = new Map();
assert.equal(assessment(dates, decisions).coverage, null);
for (const i of dates.items) decisions.set(i.id, "supports");
assert.equal(assessment(dates, decisions).support, null);
decisions.set(right.id, "unclear");
assert.equal(assessment(dates, decisions).disagreements, 0);
assert.equal(assessment(dates, decisions).support, 5);
decisions.set(right.id, "disputes");
assert.equal(assessment(dates, decisions).blocked, true);
assert.equal(
  sample("ولد سالم عام 1920.", "لم يولد سالم عام 1920.").history.conflicts.size,
  2,
);
assert.equal(
  sample("ولد سالم عام 1920.", "لم يولد سالم عام 1922.").history.conflicts.size,
  0,
);
assert.equal(
  sample(
    { summary: "ولد سالم عام 1920." },
    { title: "ولد سالم عام 1921." },
    { pageEvidence: "سالم", summary: "ولد سالم عام 1922." },
  ).history.findings.length,
  0,
);
const denial = sample(
  "ولد سالم عام 1920.",
  "ولد سالم عام 1921.",
  "لم يولد سالم عام 1922.",
);
assert.equal(denial.history.conflicts.size, 2);
assert.equal(assessment(denial, new Map()).disagreements, 2);
for (const excerpt of [
  "القواسم فرع من بني خالد؟",
  "يقال، القواسم فرع من بني خالد.",
]) {
  const f = compare([{ url: "https://source.test/1", excerpt }], ["القواسم"])
    .history.findings[0];
  assert.equal(f.facts[0].polarity, "uncertain");
}
assert.deepEqual(shamis.facts.map((f) => f.page).sort(), [456, 465, 466]);
const more = sample({
  passages: [
    { excerpt: "ولد سالم عام 1920.", url: "https://one.test/a" },
    { excerpt: "ولد سالم عام 1921.", url: "https://one.test/b" },
  ],
});
assert.equal(more.history.conflicts.size, 1);
assert.equal(more.history.findings[0].facts[1].url, "https://one.test/b");

// A shared origin spanning two providers and a second reference from one
// provider can support two credits, regardless of the review order.
const group = {};
const history = {
  groupById: new Map([
    [1, group],
    [2, group],
  ]),
};
const witnesses = [
  { id: 1, origin: "a" },
  { id: 2, origin: "b" },
  { id: 3, origin: "a" },
];
for (const order of [witnesses, [...witnesses].reverse()]) {
  assert.deepEqual(supportingGroups(order, history), {
    count: 2,
    providers: 2,
  });
}
console.log(
  "Historical comparison passed on Gulf records, alternate pages, disputed dates and independent source credit.",
);
