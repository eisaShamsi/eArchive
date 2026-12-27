import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { analyze } from "./pilot-intent.js";
import { questionIntent } from "./question-intent.js";

// Check intent and subject independently of which pages happen to be in
// the sample. Names, including their original spelling, must survive intact.
for (const [query, subject, focus, entityType = ""] of [
  ["اين تنتشر قبيلة آل بوشامس؟", "آل بوشامس", "geography", "tribe"],
  ["ما هو التوزيع الجغرافي لقبيلة بني ياس؟", "بني ياس", "geography", "tribe"],
  ["في أي بلد توجد قلعة بهلا؟", "قلعة بهلا", "geography", "place"],
  ["ما هو أصل عائلة آل بوشامس؟", "آل بوشامس", "origin", "tribe"],
  ["ما أسباب اندلاع الحرب العالمية الأولى؟", "الحرب العالمية الأولى", "causes"],
  ["ما آثار تغيّر المناخ على الزراعة؟", "تغيّر المناخ على الزراعة", "effects"],
  ["متى تأسست جامعة القاهرة؟", "جامعة القاهرة", "chronology", "organization"],
  [
    "ما دور شركة الهند الشرقية في الخليج؟",
    "شركة الهند الشرقية في الخليج",
    "relations",
    "organization",
  ],
  ["ما الفرق بين الشارقة ودبي؟", "الشارقة ودبي", "comparison"],
  ["ما المقصود بالاقتصاد الدائري؟", "الاقتصاد الدائري", "definition"],
  ["ما الذي تقوله الدراسات حول الزراعة؟", "الزراعة", "definition"],
  ["ما هو مفهوم الحوكمة؟", "الحوكمة", "definition"],
  [
    "ما هي العوامل التي أدت إلى انهيار الدولة العباسية؟",
    "انهيار الدولة العباسية",
    "causes",
  ],
  ["كيف أسهمت التجارة في نمو المدن؟", "التجارة في نمو المدن", "effects"],
  ["ما هو الذكاء الاصطناعي؟", "الذكاء الاصطناعي", "definition"],
  ["من هو علي بن أبي طالب؟", "علي بن أبي طالب", "biography", "person"],
  ["تقاليد قبائل الأمازيغ", "الأمازيغ", "culture", "tribe"],
  [
    "Where does the Al Bu Shamis tribe live?",
    "Al Bu Shamis",
    "geography",
    "tribe",
  ],
  ["Where did the Māori tribe come from?", "Māori", "origin", "tribe"],
  ["What were the causes of World War II?", "World War II", "causes"],
  ["What is the population of Los Angeles?", "Los Angeles", "population"],
  ["Trade between India and Oman", "India and Oman", "commerce"],
  ["When was the United Nations founded?", "United Nations", "chronology"],
  ["Who was Ibn Sina?", "Ibn Sina", "biography", "person"],
  ["Où se trouve Le Caire ?", "Le Caire", "geography"],
  ["Quelle est l’histoire de Paris ?", "Paris", "history"],
  ["¿Cuál es el origen de la tribu Guaraní?", "Guaraní", "origin", "tribe"],
  [
    "¿Quién fue Gabriel García Márquez?",
    "Gabriel García Márquez",
    "biography",
    "person",
  ],
  ["Wo liegt Berlin?", "Berlin", "geography"],
  ["Onde fica Lisboa?", "Lisboa", "geography"],
  ["«تاريخ الشارقة»", "«تاريخ الشارقة»", ""],
  ["آثار مصر", "آثار مصر", ""],
  ["علي بن أبي طالب", "علي بن أبي طالب", ""],
  [
    "What does the literature say about water scarcity?",
    "water scarcity",
    "definition",
  ],
  [
    "How have floods affected coastal cities?",
    "floods and coastal cities",
    "effects",
  ],
  ["How has X never influenced Y?", "How has X never influenced Y?", ""],
  ["How has X been affected by Y?", "How has X been affected by Y?", ""],
  ["How did X not affect Y?", "How did X not affect Y?", ""],
  ["من هو؟", "من هو؟", ""],
])
  assert.deepEqual(
    questionIntent(query),
    { subject, focus, entityType },
    query,
  );

const original = globalThis.fetch;
const requests = [];
globalThis.fetch = async (path, { signal } = {}) => {
  signal?.throwIfAborted();
  requests.push(path);
  assert.match(path, /^\.\/indices\//);
  return new Response(
    await readFile(new URL("./public/" + path, import.meta.url)),
  );
};
const terms = (plan) => plan.groups.map((g) => g.term);
try {
  const family = await analyze("أين تنتشر قبيلة آل بوشامس؟");
  assert.deepEqual(terms(family), ["آل بوشامس"]);
  assert.equal(family.focus, "geography");
  assert.equal(family.entityType, "tribe");
  const [group] = family.groups;
  assert.ok(group.aliases.includes("Al Bu Shamis"));
  assert.ok(group.aliases.includes("آل بو شامس"));
  assert.ok(group.historical.includes("Āl Bū Shāmis"));
  assert.ok(
    group.source &&
      group.links.some((link) => link.startsWith("https://agda.ae/")),
  );
  assert.ok(!group.aliases.includes("الشوامس"));
  const literal = await analyze("ما هو تاريخ «آل بوشامس»؟");
  assert.equal(literal.focus, "history");
  assert.deepEqual(literal.groups, [
    { term: "آل بوشامس", aliases: [], historical: [] },
  ]);
  const manual = await analyze("آل بوشامس أو البوشامس");
  assert.deepEqual(manual.groups, [
    { term: "آل بوشامس", aliases: ["البوشامس"], historical: [] },
  ]);
  const publication = await analyze(
    "أين ورد اسم آل بوشامس في كتاب «ذاكرة الخليج»؟",
  );
  assert.equal(publication.focus, "");
  assert.equal(publication.within, "ذاكرة الخليج");
  assert.deepEqual(terms(publication), ["آل بوشامس"]);
  const history = await analyze(
    "وثائق عن تاريخ الشارقة من ١٩٠٠ إلى ١٩٥٠ باستثناء الصحف",
  );
  assert.equal(history.focus, "history");
  assert.deepEqual(terms(history), ["الشارقة"]);
  assert.deepEqual([history.from, history.to], [1900, 1950]);
  assert.deepEqual(history.types, ["records"]);
  assert.deepEqual(history.excludeTypes, ["newspaper"]);
  const foreign = await analyze(
    "Livres sur Paris entre 1900 et 1950 sans revues",
  );
  assert.deepEqual(terms(foreign), ["Paris"]);
  assert.deepEqual([foreign.from, foreign.to], [1900, 1950]);
  assert.deepEqual(foreign.types, ["book"]);
  assert.deepEqual(foreign.excludeTypes, ["magazine"]);
  const event = await analyze("كتب عن أزمة النفط في ١٩٧٣");
  assert.deepEqual(terms(event), ["أزمة النفط", "1973"]);
  assert.equal(event.from, undefined);
  assert.equal(event.to, undefined);
  const academic = await analyze(
    "هل يمكنك اقتراح قائمة بأهم الكتب والدراسات العربية حول الزراعة المنشورة بعد ٢٠٠٠؟",
  );
  assert.deepEqual(terms(academic), ["الزراعة"]);
  assert.deepEqual([academic.language, academic.from], ["ara", 2001]);
  assert.deepEqual(
    terms(await analyze("How has climate change affected agriculture?")),
    ["climate change", "agriculture"],
  );
  const effects = await analyze("How did climate change affect agriculture?");
  assert.deepEqual(terms(effects), ["climate change", "agriculture"]);
  assert.equal(effects.focus, "effects");
  assert.deepEqual(terms(await analyze("ما آثار تغير المناخ على الزراعة؟")), [
    "تغير المناخ",
    "الزراعة",
  ]);
  assert.deepEqual(terms(await analyze("ما العلاقة بين الشارقة ودبي؟")), [
    "الشارقة",
    "دبي",
  ]);
  await assert.rejects(analyze("أين تقع قلعة بهلا؟", AbortSignal.abort()), {
    name: "AbortError",
  });
  assert.ok(requests.every((path) => path.startsWith("./indices/")));
  console.log("Multilingual question, authority and scope checks passed.");
} finally {
  globalThis.fetch = original;
}
