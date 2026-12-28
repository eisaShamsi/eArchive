import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { decompose } from "./discovery.js";
import { analyze } from "./pilot-intent.js";
import { questionIntent, questionPair } from "./question-intent.js";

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
  ["من فضلك، ما المقصود بالتّعليم؟", "التّعليم", "definition"],
  [
    "هل يمكنك توضيح أين تنتشر قبيلة آل بوشامس؟",
    "آل بوشامس",
    "geography",
    "tribe",
  ],
  [
    "ما أبرز العوامل التي ساهمت في ازدهار تجارة اللؤلؤ؟",
    "ازدهار تجارة اللؤلؤ",
    "causes",
  ],
  [
    "ما هو تاريخ تأسيس جامعة القاهرة؟",
    "جامعة القاهرة",
    "chronology",
    "organization",
  ],
  ["من الذي أسس جامعة القاهرة؟", "جامعة القاهرة", "origin", "organization"],
  ["ما أوجه التشابه والاختلاف بين دبي والشارقة؟", "دبي والشارقة", "comparison"],
  ["ما مدى تأثير المناخ على المحاصيل؟", "المناخ على المحاصيل", "effects"],
  [
    "What do recent studies say about food security?",
    "food security",
    "definition",
  ],
  [
    "What factors contributed to the growth of Dubai?",
    "growth of Dubai",
    "causes",
  ],
  [
    "What is known about the history of the United Nations?",
    "United Nations",
    "history",
  ],
  ["How has agriculture evolved over time?", "agriculture", "history"],
  ["Quels sont les effets du tourisme ?", "tourisme", "effects"],
  ["¿Cómo ha evolucionado la agricultura?", "agricultura", "history"],
  ["How does X not differ from Y?", "How does X not differ from Y?", ""],
  ["How does X or Y compare with Z?", "How does X or Y compare with Z?", ""],
  ["How does X differ from?", "How does X differ from?", ""],
  [
    "«ما مدى تأثير المناخ على المحاصيل؟»",
    "«ما مدى تأثير المناخ على المحاصيل؟»",
    "",
  ],
])
  assert.deepEqual(
    questionIntent(query),
    { subject, focus, entityType },
    query,
  );

// A conjunction in a title must never separate the two subjects.
for (const [focus, subject, expected] of [
  [
    "comparison",
    "“War and Peace” and “Anna Karenina”",
    ["“War and Peace”", "“Anna Karenina”"],
  ],
  [
    "relations",
    "«وثائق ودراسات» و«كتب وأبحاث»",
    ["«وثائق ودراسات»", "«كتب وأبحاث»"],
  ],
  ["effects", '"Life on Earth" on climate', ['"Life on Earth"', "climate"]],
  ["effects", "التعليم في «أفريقيا وآسيا»", ["التعليم", "«أفريقيا وآسيا»"]],
  ["effects", "علي بن أبي طالب على الأدب", ["علي بن أبي طالب", "الأدب"]],
  [
    "relations",
    "أرشيف وثائق تاريخية ومخطوطات",
    ["أرشيف وثائق تاريخية", "مخطوطات"],
  ],
  ["commerce", "دبي وَالشارقة", ["دبي", "الشارقة"]],
  ["comparison", "الشارقة مقابل دبي", ["الشارقة", "دبي"]],
  ["comparison", "Rome et Le Havre", ["Rome", "Le Havre"]],
  ["effects", "oil and gas on trade", ["oil and gas", "trade"]],
  ["comparison", "سجل وثائق تاريخية", undefined],
  ["history", "India and Oman", undefined],
  ["comparison", "“War and Peace”", undefined],
  ["comparison", "India and ", undefined],
])
  assert.deepEqual(questionPair(subject, focus), expected, subject);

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
  // Both search paths should agree on the angle and the required subjects.
  for (const [question, angle, expected] of [
    [
      "ما هي أهم الأسباب التي أدت إلى اندلاع الحرب العالمية الأولى؟",
      "causes",
      ["الحرب العالمية الأولى"],
    ],
    [
      "أريد أن أعرف ما أثر التغير المناخي على الزراعة؟",
      "effects",
      ["التغير المناخي", "الزراعة"],
    ],
    ["كيف يختلف التعليم عن التدريب؟", "comparison", ["التعليم", "التدريب"]],
    [
      "What impact did climate change have on agriculture?",
      "effects",
      ["climate change", "agriculture"],
    ],
    [
      "Could you explain how climate change affects agriculture?",
      "effects",
      ["climate change", "agriculture"],
    ],
    [
      "What are the similarities and differences between India and Oman?",
      "comparison",
      ["India", "Oman"],
    ],
    [
      "What does research reveal about how climate change affects agriculture?",
      "effects",
      ["climate change", "agriculture"],
    ],
    ["How does wheat differ from barley?", "comparison", ["wheat", "barley"]],
    ["How did agriculture change over time?", "history", ["agriculture"]],
  ]) {
    const main = decompose(question);
    const fullText = await analyze(question);
    assert.equal(main.questionFocus, angle, question);
    assert.equal(fullText.focus, angle, question);
    assert.deepEqual(
      [main.subject, main.focus].filter(Boolean),
      expected,
      question,
    );
    assert.deepEqual(terms(fullText), expected, question);
  }
  for (const [q, first, second, event] of [
    [
      "ما العلاقة بين سلطان بن سالم ورأس الخيمة؟",
      "سلطان بن سالم",
      "رأس الخيمة",
    ],
    ["ما العلاقة بين الملك فيصل ودبي؟", "الملك فيصل", "دبي"],
    [
      "What is the relationship between Sultan bin Salim and Ras al Khaimah?",
      "Sultan bin Salim",
      "Ras al Khaimah",
    ],
    [
      "متى زار الشيخ زايد بن سلطان آل نهيان دبي؟",
      "الشيخ زايد بن سلطان آل نهيان",
      "دبي",
      "visit",
    ],
    ["متى زار ابن بطوطة رأس الخيمة؟", "ابن بطوطة", "رأس الخيمة", "visit"],
    ["متى سافر ابن بطوطة إلى دلهي؟", "ابن بطوطة", "دلهي", "travel"],
    [
      "متى اجتمع سلطان بن سالم مع الشيخ علي؟",
      "سلطان بن سالم",
      "الشيخ علي",
      "meeting",
    ],
    ["متى وقّع الملك فيصل معاهدة جدة؟", "الملك فيصل", "معاهدة جدة", "signature"],
    ["متى أقام ابن سينا في الري؟", "ابن سينا", "الري", "residence"],
    [
      "When did Sultan bin Salim visit Dubai?",
      "Sultan bin Salim",
      "Dubai",
      "visit",
    ],
    [
      "In which year did Ibn Battuta travel to Delhi?",
      "Ibn Battuta",
      "Delhi",
      "travel",
    ],
    [
      "When did Ibn Battuta meet Muhammad bin Tughluq?",
      "Ibn Battuta",
      "Muhammad bin Tughluq",
      "meeting",
    ],
    [
      "When did Britain sign the Treaty of Jeddah?",
      "Britain",
      "Treaty of Jeddah",
      "signature",
    ],
    ["When was Ibn Sina born in Afshana?", "Ibn Sina", "Afshana", "birth"],
    ["When did Ibn Sina die in Hamadan?", "Ibn Sina", "Hamadan", "death"],
    [
      "Quand Ibn Battûta a-t-il visité Dubaï ?",
      "Ibn Battûta",
      "Dubaï",
      "visit",
    ],
    [
      "¿Cuándo llegó Vasco da Gama a Calicut?",
      "Vasco da Gama",
      "Calicut",
      "arrival",
    ],
    ["Wann reiste Goethe nach Italien?", "Goethe", "Italien", "travel"],
    ["Quando Darwin visitou Salvador?", "Darwin", "Salvador", "visit"],
    ["郑和何时访问印度？", "郑和", "印度", "visit"],
  ]) {
    const main = decompose(q);
    const pilot = await analyze(q);
    assert.equal(questionIntent(q).event, event, q);
    assert.equal(main.event, event, q);
    assert.equal(main.questionFocus, event ? "chronology" : "relations", q);
    assert.deepEqual([main.subject, main.focus], [first, second], q);
    assert.deepEqual(terms(pilot), [first, second], q);
    assert.equal(pilot.focus, main.questionFocus, q);
    assert.equal(pilot.event, event, q);
  }
  const signature = decompose("متى وقّع علي على معاهدة جدة؟");
  assert.deepEqual([signature.subject, signature.focus], ["علي", "معاهدة جدة"]);
  const literalEvent = "When did “Ali and Fatima” visit “New York”?";
  const held = decompose(literalEvent);
  assert.ok(held.literalSubject && held.literalFocus);
  const exactVisit = await analyze(literalEvent);
  assert.deepEqual(terms(exactVisit), ["Ali and Fatima", "New York"]);
  assert.ok(exactVisit.groups.every((g) => g.aliases.length === 0));
  const limited = await analyze(
    "وثائق عن متى زار الشيخ زايد دبي من ١٩٥٠ إلى ١٩٧٠ باستثناء الصحف",
  );
  assert.deepEqual(terms(limited), ["الشيخ زايد", "دبي"]);
  assert.deepEqual(
    [limited.from, limited.to, limited.types, limited.excludeTypes],
    [1950, 1970, ["records"], ["newspaper"]],
  );
  for (const q of [
    "When did Ibn Sina never visit Baghdad?",
    "When did Ali or Ahmad visit Dubai?",
    "When did Ali visit?",
    "When did he meet her?",
    "When did Macbeth sign up?",
    "متى زار حاكم دبي؟",
    "متى زار علي أو محمد دبي؟",
    "«متى زار الرحالة دبي؟»",
    "When was the United Nations founded?",
  ]) {
    assert.equal(questionIntent(q).event, undefined, q);
  }
  const titleQuestion = "How does “War and Peace” compare to “Anna Karenina”?";
  const titles = await analyze(titleQuestion);
  const pair = decompose(titleQuestion);
  assert.deepEqual([pair.subject, pair.focus], terms(titles));
  assert.ok(pair.literalSubject && pair.literalFocus);
  const mixed = decompose("ما الفرق بين «آل بوشامس» وبني ياس؟");
  assert.deepEqual([mixed.subject, mixed.focus], ["آل بوشامس", "بني ياس"]);
  assert.ok(mixed.literalSubject && !mixed.literalFocus);
  assert.equal(titles.focus, "comparison");
  assert.deepEqual(titles.groups, [
    { term: "War and Peace", aliases: [], historical: [] },
    { term: "Anna Karenina", aliases: [], historical: [] },
  ]);
  await assert.rejects(analyze("أين تقع قلعة بهلا؟", AbortSignal.abort()), {
    name: "AbortError",
  });
  assert.ok(requests.every((path) => path.startsWith("./indices/")));
  console.log("Multilingual question, authority and scope checks passed.");
} finally {
  globalThis.fetch = original;
}
