import assert from "node:assert/strict";
import { comparisonSubject, searchSubjects } from "./comparison-subject.js";
import { evidenceFor } from "./cross-evidence.js";
import { assessContexts, assessment } from "./cross-review.js";
import {
  historicalComparison,
  supportingGroups,
} from "./historical-comparison.js";
import { crossCheckRows, normalize, merge } from "./sources.js";
import { searchPages } from "./gulf-pages.js";
import { scopes } from "./research.js";

// Sentence fixtures are invented. All comparisons run offline.
const witness = (id, excerpt, extra = {}) => ({
  title: "Item " + id,
  url: "https://" + id + ".example/item",
  source: id,
  excerpt,
  ...extra,
});
const people = [
  witness("alpha", "ولد سالم عام ١٩٢٠.", {
    author: "Alice Smith",
    language: "ar",
  }),
  witness("beta", "Salim was born in 1921.", {
    author: "Bruno Weber",
    language: "en",
  }),
];
const group = {
  term: "سالم",
  aliases: ["Salim", "Salem"],
  entity: "Q123",
  authorityAliases: ["Salim"],
};
const selected = comparisonSubject(group);
function compare(rows, subject = selected) {
  const stats = evidenceFor(rows, subject.terms);
  assessContexts(stats.items);
  stats.history = historicalComparison(stats.items, subject);
  return stats;
}
assert.deepEqual(selected.linkedTerms, ["سالم", "Salim"]);
assert.equal(selected.basis, "authority");
for (const format of Object.keys(scopes)) {
  const cards = merge(people.map((row) => normalize({ ...row, format })));
  const stats = compare(crossCheckRows(cards, { protectMerged: true }));
  assert.equal(stats.history.conflicts.size, 2, format);
  assert.equal(stats.history.origins.selected.size, 2, format);
  assert.deepEqual(
    new Set(stats.history.findings[0].variants),
    new Set(["سالم", "Salim"]),
    format,
  );
  const choices = new Map(stats.items.map((i) => [i.id, "supports"]));
  assert.equal(assessment(stats, choices).support, null, format);
  choices.set(stats.items[1].id, "unclear");
  assert.equal(assessment(stats, choices).pending, 0, format);
  assert.equal(assessment(stats, choices).support, 2, format);
}
for (const subject of [
  comparisonSubject({ ...group, entity: undefined }),
  comparisonSubject({ ...group, ambiguous: true }),
  comparisonSubject({ ...group, exact: true }),
  comparisonSubject(group, "", true),
  comparisonSubject(group, "سالم | Salim", true),
]) {
  assert.equal(compare(people, subject).history.conflicts.size, 0);
}
const other = witness("gamma", "Salem was born in 1930.");
assert.equal(compare([people[0], other]).history.conflicts.size, 0);
const manual = comparisonSubject({}, "  سالم | Salim ｜ Salem | Salem ");
assert.equal(manual.basis, "manual");
assert.equal(compare([...people, other], manual).history.conflicts.size, 3);
const subjects = searchSubjects({
  lookup: "سالم",
  meaning: { manual: true, aliases: ["Salim"] },
  spellings: ["Salem"],
  context: {
    groups: [group, { term: "Dubai", paired: true }, { term: "London" }],
  },
});
assert.deepEqual(
  subjects.map((g) => g.term),
  ["سالم", "Dubai"],
);
assert.deepEqual(comparisonSubject(subjects[0]).linkedTerms, ["سالم", "Salim"]);
const mixed = compare([
  witness("merged", people.map((p) => p.excerpt).join(" ")),
]);
assert.equal(mixed.history.findings[0].facts.length, 2);
assert.equal(mixed.history.findings[0].differs, true);
assert.equal(mixed.history.findings[0].references, 1);
assert.equal(
  compare([
    witness("ger", "Salim wurde 1922 geboren."),
    witness("tr", "Salim 1921'de doğdu."),
  ]).history.conflicts.size,
  2,
);
const population = compare(
  [
    witness("ar", "بلغ عدد سكان دبي ٤٬٥٦٧ نسمة عام ١٩٥٠."),
    witness("en", "Dubai had 4,568 inhabitants in 1950."),
    witness("en2", "Dubai had 4,569 inhabitants in 1952."),
  ],
  comparisonSubject({}, "دبي | Dubai"),
);
assert.equal(population.history.findings.length, 2);
assert.equal(population.history.conflicts.size, 2);
assert.deepEqual(
  population.history.findings[0].facts.map((f) => f.value).sort(),
  [4567, 4568],
);
const places = [
  witness("oman", "بلغ عدد سكان عُمان ٥٠٠٠ نسمة عام ٢٠١٠."),
  witness("amman", "بلغ عدد سكان عمّان ٨٠٠٠ نسمة عام ٢٠١٠."),
  witness("bare", "بلغ عدد سكان عمان ١٢٠٠ نسمة عام ٢٠١٠."),
];
assert.equal(
  compare(places, comparisonSubject({ term: "عمان", ambiguous: true })).history
    .findings.length,
  0,
);
for (const [term, count] of [
  ["عُمان", 5000],
  ["عمّان", 8000],
]) {
  const stats = compare(places, comparisonSubject({}, term));
  assert.equal(stats.history.conflicts.size, 0);
  assert.equal(stats.items.length, 1);
  assert.deepEqual(
    stats.history.findings[0].facts.map((f) => f.value),
    [count],
  );
}
const common = compare([people[0], { ...people[1], author: "ALICE SMITH" }]);
assert.equal(common.history.origins.selected.size, 1);
assert.equal(common.history.origins.shared.size, 2);
assert.equal(common.history.conflicts.size, 2);
assert.equal(supportingGroups(common.items, common.history).count, 1);
const issued = compare(
  people.map((p) => ({ ...p, author: "Unknown", publisher: "Blue Press" })),
);
assert.equal(issued.history.origins.selected.size, 1);
const alternate = compare([
  people[0],
  { ...people[1], url: "https://alpha.example/other" },
  witness("third", "Salim was born in 1921.", { author: "Alice Smith" }),
]);
assert.equal(alternate.history.origins.selected.size, 2);
const metadata = compare([
  witness("info", null, { title: people[0].excerpt, author: "Alice Smith" }),
  witness("unknown", people[1].excerpt, { author: "مجهول المؤلف" }),
]);
assert.equal(metadata.history.origins.unknown, 1);
assert.equal(metadata.history.origins.selected.size, 0);
assert.equal(metadata.history.conflicts.size, 0);
const mirror = compare([
  people[0],
  {
    ...people[1],
    url: "https://web.archive.org/web/20200101010101/https://www.alpha.example/item",
  },
]);
assert.equal(mirror.sources, 1);
assert.equal(mirror.history.origins.selected.size, 1);
const composite = merge(
  people.map((p) => normalize({ ...p, code: "9780306406157" })),
);
const restored = compare(
  crossCheckRows(structuredClone(composite), { protectMerged: true }),
);
assert.equal(restored.unattributed, 1);
assert.equal(restored.excerpts, 0);
assert.equal(compare([{ ...people[0], url: "" }]).unlinked, 1);
// The Gulf page adapter credits a repository in the publisher column.
const names = ["خور المدفق", "Khor Madfaq", "Khor-al-Madfaq"];
const gulf = searchPages(["agda", "qdl"], names, {}).items;
assert.ok(gulf.length > 1);
const local = compare(
  gulf,
  comparisonSubject({ term: names[0], aliases: names.slice(1) }),
);
assert.equal(local.history.origins.selected.size, 0);
assert.equal(local.history.origins.shared.size, 0);
console.log(
  "Multilingual comparison, scope fixtures (" +
    Object.keys(scopes).length +
    "), review decisions and source origins passed.",
);
