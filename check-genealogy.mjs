import assert from "node:assert/strict";
import { familyRequest, familyTypes } from "./family-query.js";
import { familyMatcher, familyCatalogue, familyKind } from "./genealogy.js";
import { readFilters } from "./advanced.js";
import records from "./genealogy/records.js";
import { search } from "./sources.js";
import { planFor } from "./targets.js";
assert.equal(new Set(records.map((r) => r.url)).size, records.length);
for (const r of records) {
  assert.ok(
    r.source && r.reference && r.title && Object.hasOwn(familyTypes, r.type),
  );
  assert.ok(
    ["agda.ae", "searcharchives.bl.uk", "www.qdl.qa", "archive.org"].includes(
      new URL(r.url).hostname,
    ),
  );
}
for (const [q, t] of [
  ["أريد شجرة نسب قبيلة بني ياس", "بني ياس"],
  ["شجرة عائلة آل نهيان", "آل نهيان"],
  ["مشجرة القواسم", "القواسم"],
  ["Smith family tree", "Smith"],
  ["arbre généalogique de Durand", "Durand"],
  ["Árbol genealógico de García", "García"],
  ["李氏族谱", "李氏"],
]) {
  assert.equal(familyRequest(q).subject, t, q);
  assert.equal(familyRequest(q).type, "chart");
}
for (const q of [
  "شجرة النخيل",
  "نسب النمو الاقتصادي",
  "زراعة الأشجار",
  '"مشجرة القواسم"',
])
  assert.ok(!familyRequest(q).type, q);
for (const [type, s] of Object.entries(familyTypes))
  if (type !== "mention") assert.equal(familyRequest(s).type, type);
assert.equal(
  familyKind({ title: "28 genealogische Tafeln der Bohmischen Fursten" }),
  "chart",
);
assert.equal(
  familyKind({ title: "Family tree of the Faillace family" }),
  "chart",
);
assert.equal(familyMatcher("Smith")({ title: "Smithson" }), -1);
assert.ok(familyMatcher("عبدالله بن راشد")({ title: "عبد الله ابن راشد" }) > 0);
assert.equal(
  familyMatcher("عبدالله بن راشد", { familyMode: "exact" })({
    title: "عبد الله ابن راشد",
  }),
  -1,
);
assert.equal(
  familyMatcher("مشجرات الأنساب")({
    title: "A book of poetry",
    source: "مكتبة تاريخ العائلة ومخططات الأنساب",
  }),
  -1,
);
assert.equal(
  familyKind({ title: "Ontario vital statistics 1877" }),
  "statistics",
);
assert.deepEqual(
  readFilters({ familyType: "bad", familyMode: "bad", familyPlace: " دبي " }),
  { familyPlace: "دبي" },
);
const providers = ["archive", "qdl", "british", "agda"];
const charts = await familyCatalogue(providers, "مشجرات الأنساب", {});
assert.ok(
  charts.more &&
    charts.cursor.length >= 60 &&
    charts.cursor.every((x) => x.familyKind === "chart"),
);
const second = await familyCatalogue(
  providers,
  "مشجرات الأنساب",
  { page: 2 },
  charts.cursor,
);
assert.equal([...charts.rows, ...second.rows].length, charts.cursor.length);
const run = async (providers, q, f = {}) =>
  (
    await search(
      { kind: "genealogyIndex", providers },
      q,
      new AbortController().signal,
      "",
      { scope: "genealogy", page: 1, ...f },
    )
  ).items;
const found = await run(providers, "مشجرة القواسم");
assert.ok(found.length >= 3 && found.every((x) => x.familyKind === "chart"));
assert.equal(
  (await run(["archive"], "مشجرة القواسم", { familyPlace: "الشارقة" })).length,
  0,
);
assert.equal(
  (
    await run(["qdl"], "مشجرة القواسم", {
      familyPlace: "الشارقة",
      language: "ara",
      to: 1915,
    })
  ).length,
  1,
);
assert.equal((await run(["qdl"], "مشجرة القواسم", { from: 1916 })).length, 0);
assert.equal(
  (await run(["qdl"], "آل بوفلاسة", { familyPlace: "دبي" })).length,
  1,
);
assert.equal((await run([], "آل بو فلاسة")).length, 0);
assert.ok(planFor({ countries: ["QA"] }).has("qdl"));
console.log(
  "Genealogy passed",
  records.length,
  charts.cursor.length,
  found.length,
);
