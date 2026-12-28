import assert from "node:assert/strict";
import { familyAliases, familyRequest, familyTypes } from "./family-query.js";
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
// Compare the same search across scripts and the literal historical heading.
// Neither the source title nor its reference is rewritten for display.
const chart = { familyType: "chart", familyPlace: "Sharjah" };
const pocket = records.find((r) => r.reference === "IOR/L/PS/20/C91/3, f 4");
for (const query of [
  "Qawasim",
  "Al Qawasim",
  "Al-Qawāsim family tree",
  "Al Qasimi",
  "القواسم",
]) {
  const results = await run(providers, query, chart);
  assert.deepEqual(
    results.map((r) => r.title),
    [pocket.title],
    query,
  );
  assert.equal(results[0].refs[0][1], pocket.url);
}
const linked = await run(providers, "Qawasim family tree");
assert.deepEqual(
  new Set(linked.map((r) => r.id)),
  new Set(found.map((r) => r.id)),
);
assert.ok(familyAliases("القواسم").includes("Qāsimi Family"));
assert.ok(familyAliases("Al Qawasim").includes("القواسم"));
for (const name of [
  "Qasimi",
  "القاسمي",
  "Thani",
  "Khalifa",
  "Rashid",
  "Saud",
  "Ali",
  "صباح",
  "«القواسم»",
])
  assert.deepEqual(familyAliases(name), [], name);
for (const filters of [
  { familyMode: "exact" },
  { familyPlace: "Dubai" },
  { familyType: "birth" },
  { language: "fre" },
  { from: 1916 },
  { title: "unrelated" },
])
  assert.equal((await run(["qdl"], "Al Qawasim", filters)).length, 0);
assert.equal((await run(["archive"], "Al Qawasim", chart)).length, 0);
assert.equal(
  (await run(["qdl"], '"Qawasim"', { lookups: ["القواسم"] })).length,
  0,
);
assert.equal((await run(["qdl"], '"Qāsimi"', chart)).length, 1);

// Require a full heading. A person's family name, a credit or a coincidental
// word across two different fields cannot qualify as a matching alias.
for (const unrelated of [
  { title: "A genealogy of Ghazi Al Qasimi" },
  { title: "Qāsimi", alternate: "Family papers" },
  { title: "مشجرة ذرية الشيخ غازي القاسمي" },
  { title: "Qāsimi Familyson" },
  { title: "Another genealogy", author: "Qāsimi Family" },
  { title: "Al Ain", author: "Qawasim" },
])
  assert.equal(familyMatcher("Al Qawasim")(unrelated), -1);
assert.ok(familyMatcher("القواسم")({ title: pocket.title }) > 0);
assert.ok(familyMatcher("Qawasim")({ title: pocket.alternate }) > 0);
assert.ok(familyMatcher("Qawasim")({ summary: pocket.description }) > 0);
assert.equal(
  familyMatcher("Qawasim", { familyMode: "exact" })({ title: pocket.title }),
  -1,
);
for (const [name, folios] of [
  ["Al Bu Saidi", ["2A"]],
  ["Albu Falah", ["5"]],
  ["Al Bu Falasa", ["6A"]],
  ["Banu Yas", ["5", "6A"]],
  ["Al Bu Kharaiban", ["8A"]],
  ["Al Thani", ["10A"]],
  ["Al Khalifa", ["11", "12A", "12B"]],
  ["Al Sabah", ["13"]],
  ["Al Saud", ["14", "15", "16", "17", "18"]],
  ["Al Rashid", ["19"]],
]) {
  const eligible = records.filter((r) =>
    r.reference.startsWith("IOR/L/PS/20/C91/3, f "),
  );
  const score = familyMatcher(name);
  // Exercise only the Arabic catalogue side of the paired headings.
  assert.deepEqual(
    eligible
      .filter((r) => score({ title: r.alternate, summary: r.description }) >= 0)
      .map((r) => r.reference.split(", f ")[1]),
    folios,
    name,
  );
}
assert.equal(familyMatcher("Al Bu Falah")({ title: "بني ياس" }), -1);
assert.equal(familyMatcher("بني ياس")({ title: "Al Bu Falah" }), -1);
assert.equal(familyMatcher("Al Bu Falah")({ title: "آل بو فلاسة" }), -1);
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
