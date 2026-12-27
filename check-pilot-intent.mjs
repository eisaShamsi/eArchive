import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { analyze } from "./pilot-intent.js";

// Exercise the real local dictionaries. A request to any other URL is a
// failure even if a loader catches the exception and returns no candidates.
const requests = [];
const originalFetch = globalThis.fetch;
const local =
  /^\.\/indices\/(?:world-places\/(?:names|places)-\d+|name-authority\/(?:names|items)-\d+|topic-names)\.bin$/;
globalThis.fetch = async (path, { signal } = {}) => {
  signal?.throwIfAborted();
  requests.push(path);
  assert.match(path, local);
  return new Response(
    await readFile(new URL("./public/" + path, import.meta.url)),
  );
};
try {
  const shipping = await analyze(
    "أريد أخبار الصحف وإعلانات السفن عن الرحلات بين بيروت وإسطنبول من ١٩٢٥ إلى ۱۹۳۵، واستبعد كتب الرحلات",
  );
  assert.deepEqual(shipping.types, ["newspaper"]);
  assert.deepEqual(shipping.excludeTypes, ["book"]);
  assert.deepEqual([shipping.from, shipping.to], [1925, 1935]);
  assert.deepEqual(
    shipping.groups.map((g) => g.term),
    ["السفن", "بيروت", "إسطنبول"],
  );
  assert.ok(shipping.groups[0].aliases.includes("ships"));
  assert.ok(shipping.groups[1].aliases.includes("Beyrouth"));
  assert.ok(shipping.groups[2].historical.includes("Stamboul"));
  assert.ok(shipping.groups[2].aliases.includes("Constantinople"));
  assert.ok(shipping.notes.some((n) => n.includes("المقال")));
  const person = await analyze(
    "ابن سينا في المراجع الطبية الإنجليزية عام 1819",
  );
  assert.deepEqual([person.from, person.to], [1819, 1819]);
  assert.equal(person.groups.length, 1);
  assert.equal(person.groups[0].entity, "Q8011");
  assert.ok(person.groups[0].aliases.includes("Avicenna"));
  assert.ok(person.notes.some((n) => n.includes("اللغة")));
  assert.equal(
    (await analyze("علي بن أبي طالب")).groups[0].term,
    "علي بن أبي طالب",
  );
  const island = await analyze(
    "وثائق ومخطوطات عن خور المدفق بعد 1800 وقبل 1920",
  );
  assert.ok(island.groups[0].aliases.includes("Khaur al Madfaq"));
  assert.deepEqual(island.types, ["records", "manuscript"]);
  assert.deepEqual([island.from, island.to], [1801, 1919]);
  assert.ok(
    (await analyze("قلعة بهلا")).groups[0].aliases.includes("Bahla Fort"),
  );
  const question = await analyze(
    "reports and magazines about climate change and agriculture between 1900 and 1999 excluding books and newspapers",
  );
  assert.deepEqual(question.types, ["report", "magazine"]);
  assert.deepEqual(question.excludeTypes, ["book", "newspaper"]);
  assert.deepEqual([question.from, question.to], [1900, 1999]);
  assert.deepEqual(
    question.groups.map((g) => g.term),
    ["climate change", "agriculture"],
  );
  assert.ok(question.groups[1].aliases.includes("الزراعة"));
  const literal = await analyze('«صحف عام ١٩٠٠» أو "Manuscripts"');
  assert.deepEqual(literal.types, []);
  assert.equal(literal.from, undefined);
  assert.deepEqual(literal.groups, [
    { term: "صحف عام ١٩٠٠", aliases: ["Manuscripts"], historical: [] },
  ]);
  assert.deepEqual(
    (await analyze("أبحث عن موضوع قلعة بهلا")).groups.map((g) => g.term),
    ["قلعة بهلا"],
  );
  assert.deepEqual(
    (await analyze("بيروت إسطنبول")).groups.map((g) => g.term),
    ["بيروت", "إسطنبول"],
  );
  assert.deepEqual(
    (await analyze("«بيروت إسطنبول»")).groups.map((g) => g.term),
    ["بيروت إسطنبول"],
  );
  assert.deepEqual(
    (await analyze("كتب ومراجع تتحدث عن موضوع عروبة بحر الخليج")).groups.map(
      (g) => g.term,
    ),
    ["عروبة", "بحر الخليج"],
  );
  const mentioned = await analyze(
    "أين ورد اسم لندن في صحيفة محلية يوم 12 يونيو 1927؟",
  );
  assert.deepEqual(
    mentioned.groups.map((g) => g.term),
    ["لندن"],
  );
  assert.equal(mentioned.from, 1927);
  assert.equal(mentioned.to, 1927);
  assert.deepEqual(mentioned.types, ["newspaper"]);
  assert.ok(mentioned.notes.some((n) => n.includes("محلية")));
  const publication = await analyze("هل ذُكرت الشارقة في مجلة «الأيام»؟");
  assert.equal(publication.within, "الأيام");
  assert.deepEqual(
    publication.groups.map((g) => g.term),
    ["الشارقة"],
  );
  const manual = await analyze("الشارقة أو الشارجة أو Sharjah أو Sharga");
  assert.deepEqual(manual.groups[0].aliases, ["الشارجة", "Sharjah", "Sharga"]);
  assert.deepEqual(
    (await analyze("الشارقة | الشارجة | Sharjah | Sharga")).groups,
    manual.groups,
  );
  assert.deepEqual(
    (await analyze("الزراعة، تغير المناخ")).groups.map((g) => g.term),
    ["الزراعة", "تغير المناخ"],
  );
  const diving = await analyze("الغوص على اللؤلؤ قبل عام ١٩٣٠م");
  assert.equal(diving.to, 1929);
  assert.ok(diving.groups[0].aliases.includes("pearl diving"));
  const ambiguous = await analyze("عمان");
  assert.ok(ambiguous.groups[0].ambiguous);
  assert.deepEqual(ambiguous.groups[0].aliases, []);
  assert.equal((await analyze("عُمان")).groups[0].place, "286963");
  const city = (await analyze("عمّان")).groups[0];
  assert.equal(city.place, "250441");
  assert.ok(!city.aliases.includes("Philadelphia"));
  assert.ok(
    (await analyze("بيروت واستبعد الميناء")).notes.some((n) =>
      n.includes("استبعاد الكلمات"),
    ),
  );
  assert.ok(
    (await analyze("books about Beirut 1915–1910")).notes.some((n) =>
      n.includes("غير متسقة"),
    ),
  );
  const tooMany = await analyze(
    "one and two and three and four and five and six and seven",
  );
  assert.equal(tooMany.groups.length, 0);
  assert.ok(tooMany.notes.some((n) => n.includes("ستة")));
  await assert.rejects(analyze("بيروت", AbortSignal.abort()), {
    name: "AbortError",
  });
  assert.ok(requests.length && requests.every((u) => local.test(u)));
  console.log("Pilot intent checks passed using only local dictionaries.");
} finally {
  globalThis.fetch = originalFetch;
}
