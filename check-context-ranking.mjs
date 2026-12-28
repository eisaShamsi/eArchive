import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { qualify, readingPlan } from "./reading.js";
import { expanded } from "./catalogues.js";
import { contextRanker, rankResults } from "./context-ranking.js";
import { discover } from "./discovery.js";
import { fold } from "./catalogue-text.js";
import { localPart } from "./local-ocr.js";

const noNetwork = global.fetch;
let requests = 0;
try {
  global.fetch = async () => {
    requests++;
    throw Error("Unexpected network");
  };
  const effects = await discover("كيف أثر تغير المناخ على الزراعة؟");
  assert.ok(effects.pairs.includes("climate change agriculture"));
  assert.ok(effects.pairs.includes("climate change farming"));
  assert.ok(effects.pairs.includes("changement climatique agriculture"));
  assert.ok(effects.pairs.includes("cambio climático agricultura"));
  assert.ok(
    effects.pairs.every(
      (p) => !/climate change الزراعة|climate change agricultura/.test(p),
    ),
  );
  assert.equal(effects.focus[0], "الزراعة");
  assert.ok(effects.pairs.length <= 12);
  const literal = await discover(
    "How does “War and Peace” compare to “Anna Karenina”?",
  );
  assert.equal(literal.subject, "War and Peace");
  assert.deepEqual(literal.focus, ["Anna Karenina"]);
  assert.deepEqual(literal.aliases, []);
  const one = await discover("كيف أثر «تغير المناخ» على الزراعة؟");
  assert.deepEqual(one.aliases, []);
  assert.ok(one.focus.includes("agriculture"));
  const history = await discover("تاريخ الذكاء الاصطناعي");
  assert.ok(history.pairs.includes("history of artificial intelligence"));
  assert.ok(
    !history.pairs.some((p) =>
      /history of yapay|history of արհեստական/.test(p),
    ),
  );
  assert.deepEqual((await discover("«الزراعة»")).aliases, []);
  assert.equal(requests, 0);
  const rank = contextRanker(effects);
  assert.match(
    rank({ title: "Impact of climate change on agriculture" }).note,
    /Impact/,
  );
  assert.match(rank({ excerpt: "آثار تغيّر المناخ على الزراعة" }).note, /آثار/);
  assert.match(
    rank({ alternate: "Effets du changement climatique sur l’agriculture" })
      .note,
    /Effets/,
  );
  assert.equal(
    rank({ title: "Impact of climate change", summary: "agriculture" }),
    undefined,
  );
  assert.equal(rank({ title: "Impact of climate on agriculture" }), undefined);
  assert.equal(
    rank({
      title: "Impact of climate change on agriculture",
      fullTextQuery: "climate change agriculture",
    }),
    undefined,
  );
  assert.equal(
    rank({ title: "Climate change and agriculture", summary: "The impact" }),
    undefined,
  );
  assert.equal(contextRanker({ ...effects, manual: true }), undefined);
  assert.equal(contextRanker({ ...effects, exact: true }), undefined);
  const origins = contextRanker({
    subject: "آل بوشامس",
    aliases: ["Al Bu Shamis"],
    questionFocus: "origin",
    focus: [],
  });
  const hit = (t) => origins({ title: t })?.weight;
  assert.ok(
    hit("The origins and lineage of Āl Bū Shāmis") >
      hit("Origins of Al Bu Shamis"),
  );
  assert.equal(
    hit("Origins origins origins of Al Bu Shamis"),
    hit("Origins of Al Bu Shamis"),
  );
  assert.ok(
    hit("Origins of Al Bu Shamis") >
      hit("Origins " + "term ".repeat(14) + "Al Bu Shamis"),
  );
  assert.equal(
    hit("Origins " + "term ".repeat(40) + "Al Bu Shamis"),
    undefined,
  );
  assert.equal(hit("Origins of Al Bu unrelated Shamis"), undefined);
  assert.ok(hit("الأصول والأنساب لآل بوشامس"));
  const geography = contextRanker({
    subject: "مدينة العين",
    aliases: ["Al Ain"],
    questionFocus: "geography",
    focus: [],
  });
  assert.equal(geography({ title: "مدينة العين والمدينة" }), undefined);
  assert.ok(geography({ title: "مدينة العين وضفاف الوادي" }));
  assert.equal(
    geography({ pageContext: { focus: "origin", words: ["village"] } }),
    undefined,
  );
  assert.match(
    geography({ pageContext: { focus: "geography", words: ["village"] } }).note,
    /village/,
  );

  const comparison = {
    subject: "الأمن الغذائي",
    aliases: [],
    focus: ["الأمن"],
    questionFocus: "comparison",
  };
  const bonuses = contextRanker(comparison);
  const plan = readingPlan(comparison.subject, {
    within: "topic",
    focus: "الأمن",
  });
  const overlap = { title: "مقارنة مؤشرات الأمن الغذائي" };
  assert.equal(bonuses(overlap), undefined);
  assert.equal(qualify(overlap, plan, "crossref"), null);
  for (const t of [
    "مقارنة الأمن الغذائي مع الأمن",
    "مقارنة الأمن مع الأمن الغذائي",
  ])
    assert.ok(qualify({ title: t }, plan, "crossref"));
  global.fetch = async (url) => {
    assert.ok(url.startsWith("./indices/"));
    return new Response(await readFile("public/" + url));
  };
  const dubai = await discover("ما العلاقة بين دبي وآل بوشامس؟");
  assert.ok(dubai.pairs.includes("Dubai Al Bu Shamis"));
  const pearl = await discover("ما العلاقة بين تجارة اللؤلؤ والخليج العربي؟");
  assert.ok(pearl.pairs.includes("pearl trade Persian Gulf"));
  const sample = [
    { id: 1, scanVolume: "one", base: 1 },
    {
      id: 2,
      scanVolume: "one",
      base: 1,
      pageContext: { focus: "history", words: ["history", "historical"] },
    },
    {
      id: 3,
      scanVolume: "other",
      base: 5,
      pageContext: { focus: "history", words: ["history"] },
    },
    { id: 4, base: 0 },
  ];
  const focus = {
    subject: "Toronto",
    questionFocus: "history",
    aliases: [],
    focus: [],
  };
  const order = (info, typed) =>
    rankResults(sample, info, (row) => row.base, typed).map((r) => r.book.id);
  assert.deepEqual(order(focus), [4, 2, 3, 1]);
  assert.deepEqual(order(focus, true), [4, 2, 1, 3]);
  assert.deepEqual(order(undefined), [4, 1, 2, 3]);

  // Pick a real, non-first posting. A second image may never borrow the
  // first one's context, even when both belong to the same edition.
  const ocr = await readFile("public/indices/ocr-20261225.bin");
  const positions = JSON.parse(gunzipSync(ocr)).toronto;
  const [volume, pages] = positions.find(
    ([i, p]) => p.length > 1 && localPart.volumes[i][0] === "canadianpamphlets",
  );
  const id = localPart.volumes[volume][1],
    page = pages.at(-1);
  let contextRequests = 0;
  global.fetch = async (url) => {
    if (url.endsWith("/text.json")) return Response.json({ parts: [] });
    if (url.endsWith("/ocr-20261225.bin")) return new Response(ocr);
    if (url.endsWith("/ocr-geography.bin")) {
      contextRequests++;
      return new Response(
        gzipSync(
          JSON.stringify({
            focus: "geography",
            records: { [id]: { [page]: ["district", "town", "town"] } },
          }),
        ),
      );
    }
    throw Error("Missing profile");
  };
  const query = async (questionFocus) =>
    (
      await expanded(
        { kind: "fulltext" },
        "toronto",
        new AbortController().signal,
        { allowed: new Set(["canadianpamphlets"]), questionFocus },
        fold,
        new Map(),
      )
    ).rows;
  const url = (rows) => rows.map((r) => r.url);
  const before = await query();
  assert.equal(contextRequests, 0);
  assert.deepEqual(url(await query("history")), url(before));
  assert.deepEqual(url(await query("../bad")), url(before));
  const after = await query("geography");
  assert.equal(
    after[0].url,
    "https://archive.org/details/" + id + "/page/n" + page + "/mode/1up",
  );
  assert.deepEqual(after[0].pageContext.words, ["district", "town"]);
  assert.ok(after.slice(1).every((r) => !r.pageContext));
  assert.deepEqual(url(after).sort(), url(before).sort());
  assert.deepEqual(await query("geography"), after);
  assert.equal(contextRequests, 1);
  console.log(
    "Context, multilingual pairs, quotation, isolation, fallback and page identity passed.",
  );
} finally {
  global.fetch = noNetwork;
}
