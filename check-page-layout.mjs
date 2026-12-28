import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import { loadBook, decodeBook, locate } from "./page-layout.js";
import {
  attachSourceViewer,
  markedExcerpt,
  sourceLabels,
} from "./position-links.js";
import tests from "./tests/pilot-pages.json" with { type: "json" };

const signal = new AbortController().signal;
const xml = `<BODY><OBJECT width="200" height="200"><LINE>
  <WORD coords="125,31,155,10">حِصْن</WORD>
  <WORD coords="80,31,120,10">بهلاء</WORD></LINE>
  <LINE><WORD coords="10,80,40,60">North</WORD>
  <WORD coords="145,80,190,60">sea</WORD></LINE></OBJECT>
  <OBJECT width="200" height="200"/>
  <OBJECT width="200" height="200">
  <LINE><WORD coords="125,31,155,10">حصن</WORD></LINE><LINE>
  <WORD coords="80,31,120,10">بهلاء</WORD></LINE></OBJECT></BODY>`;
const result = spawnSync(
  "python3",
  [
    "-c",
    "import sys,word_layout;sys.stdout.buffer.write(word_layout.extract(sys.stdin.buffer.read(),3)[0])",
  ],
  { input: xml },
);
assert.equal(result.status, 0, String(result.stderr));
const raw = gunzipSync(result.stdout);
const data = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
assert.throws(() => decodeBook(data, 1));
assert.throws(() => decodeBook(data.slice(0, -1), 3));
const book = decodeBook(data, 3);
const query = [["Bahla Fort", "حصن بهلاء", "حصن بـهلاء"]];
const hits = await locate(book, query);
assert.deepEqual(
  hits.map((h) => h.page.page),
  [1, 3, 3],
);
assert.deepEqual(hits[0].box, { x: 80, y: 10, width: 75, height: 21 });
assert(hits[1].split && hits[2].split);
assert.equal((await locate(book, query, { from: 2, to: 2 })).length, 0);
const area = { x: 72, y: 4, width: 94, height: 40, page: 1 };
assert.equal((await locate(book, query, { area })).length, 1);
assert.equal(
  (await locate(book, query, { area: { ...area, width: 45 } })).length,
  0,
);
assert.equal((await locate(book, [...query, ["north"]], { area })).length, 0);
assert.equal((await locate(book, [...query, ["north"]])).length, 2);
assert((await locate(book, [["north sea"]])).every((h) => h.split));
assert.equal((await locate(book, [["unrelated"]])).length, 0);
await assert.rejects(locate(book, query, { signal: AbortSignal.abort() }), {
  name: "AbortError",
});

// Synthetic pages use the uncompressed Gulf layout representation. The two
// selected spans can be far apart while the actual text lines overlap.
const row = (id, x, y, width, initial = false) => ({
  id,
  x,
  y,
  width,
  height: 12,
  initial,
});
const latin = [
  row("context", 10, 20, 110, true),
  row("al", 124, 20, 20),
  row("bu", 146, 20, 24),
  row("shamis", 10, 40, 60, true),
  row("context", 72, 40, 90),
];
const arabic = [
  row("قبل", 50, 20, 120, true),
  row("ال", 20, 20, 25),
  row("بوشامس", 110, 40, 60, true),
  row("بعد", 20, 40, 85),
];
const sample = (...pages) => ({
  lookup: async (list) => new Map(list.map((t) => [t, t])),
  pages: pages.map((rows, i) => ({ page: i + 1, w: 200, h: 200, rows })),
});
const glyphs = sample(
  [row("中", 20, 10, 12, true), row("國", 34, 10, 12)],
  [row("中", 20, 10, 12, true), row("國", 20, 24, 12)],
  [row("中", 20, 10, 12, true), row("國", 60, 10, 12)],
  [row("中", 20, 10, 12, true), row("國", 20, 24, 12, true)],
  [row("國", 20, 10, 12, true), row("中", 32, 10, 12)],
  [row("中國", 20, 10, 26, true)],
  [row("中", 20, 10, 12), row("國", 32, 10, 12), row("人", 32, 22, 12)],
);
const chinese = await locate(glyphs, [["中國"]]);
assert.deepEqual(
  chinese.map((hit) => hit.page.page),
  [1, 2, 6, 7],
);
assert(chinese.every((hit) => !hit.split && hit.label === "中國"));
assert.deepEqual(chinese[1].box, { x: 20, y: 10, width: 12, height: 26 });
assert.deepEqual(await locate(glyphs, [["中國人"]]), []);
assert.deepEqual(
  await locate(glyphs, [["中國"]], {
    area: { page: 1, x: 20, y: 10, width: 12, height: 12 },
  }),
  [],
);
// The page index looks up "Muscat" under "Maskat" too. The reader must
// identify the same token without marking the focus or a different alias.
const context = {
  query: "تاريخ مسقط",
  groups: [
    { term: "مسقط", aliases: ["Muscat"] },
    { term: "تاريخ", aliases: ["History"] },
  ],
  labels: ["مسقط", "Muscat", "تاريخ", "History"],
};
const record = {
  fullTextQuery: "History of Muscat",
  refs: [["IA", "https://archive.org/details/test/page/n1/mode/1up"]],
};
const labels = sourceLabels(record, context);
assert.match(
  markedExcerpt("History of Māskat, Muscatel, مسقط", labels),
  /^History of <mark[^>]+>Māskat<\/mark>, Muscatel, مسقط$/,
);
const originalDocument = globalThis.document;
try {
  globalThis.document = { createElement: () => ({}) };
  const scan = attachSourceViewer(
    { querySelector: () => null },
    record,
    true,
    context.query,
    context.groups,
  );
  const groups = scan.groups.map((g) => [g.term, ...g.aliases]);
  assert.deepEqual(groups, [labels]);
  assert.equal(scan.hit.page, 2);
  const paired = attachSourceViewer(
    { querySelector: () => null },
    { ...record, fullTextQuery: "climate change agriculture" },
    true,
    "كيف أثّر تغير المناخ على الزراعة؟",
    [
      { term: "تغير المناخ", aliases: ["climate change"] },
      { term: "الزراعة", aliases: ["agriculture"], paired: true },
    ],
  );
  assert.deepEqual(
    paired.groups.map((g) => g.term),
    ["climate change", "agriculture"],
  );
  const found = await locate(
    sample(
      [row("muscat", 10, 5, 50)],
      [
        row("history", 10, 20, 50),
        row("maskat", 70, 20, 40),
        row("مسقط", 125, 20, 50),
      ],
    ),
    groups,
    { from: scan.hit.page, to: scan.hit.page },
  );
  assert.deepEqual(
    found.map((match) => match.box.x),
    [70],
  );
} finally {
  if (originalDocument === undefined) delete globalThis.document;
  else globalThis.document = originalDocument;
}
const alternatives = sourceLabels({ fullTextQuery: "Dubai pearl" }, context);
assert.match(
  markedExcerpt("Dibai pearls, Debai without pearl", alternatives),
  /^<mark[^>]+>Dibai pearls<\/mark>, Debai without pearl$/,
);
assert.deepEqual(
  await locate(sample([row("dibai", 10, 20, 50)]), [alternatives]),
  [],
);
assert.deepEqual(sourceLabels({}, context), context.labels);
assert.deepEqual(
  sourceLabels(
    {
      passages: [
        {
          term: "آل بوشامس",
          wordMatches: [{ term: "ال بوشامس" }, { term: "ال بو شامس" }],
        },
      ],
    },
    context,
  ),
  ["آل بوشامس", "ال بو شامس"],
);
assert.deepEqual(
  sourceLabels({ fullTextQuery: "Muscat History" }, context),
  labels,
);
assert.deepEqual(
  sourceLabels({ fullTextQuery: "Muscat" }, { ...context, query: "«Muscat»" }),
  ["Muscat"],
);
assert(
  !sourceLabels(
    { fullTextQuery: "History of Muscat and Oman" },
    context,
  ).includes("Muscat"),
);
assert.deepEqual(
  sourceLabels({ fullTextQuery: "History of Muscatel" }, context),
  ["History of Muscatel"],
);
assert(
  sourceLabels({ fullTextQuery: "Dubai ".repeat(10) }, context).length <= 64,
);
const names = [["Āl Bū Shāmis", "AL-BU SHAMIS", "آل بوشامس"]];
const wrapped = await locate(sample(latin, arabic), names);
assert.equal(wrapped.length, 2);
assert.ok(wrapped.every((h) => h.wrapped && !h.split && h.boxes.length === 2));
assert.deepEqual(wrapped[0].boxes, [
  { x: 124, y: 20, width: 46, height: 12 },
  { x: 10, y: 40, width: 60, height: 12 },
]);
assert.deepEqual(wrapped[0].box, { x: 10, y: 20, width: 160, height: 32 });
assert.deepEqual(wrapped[1].boxes, [
  { x: 20, y: 20, width: 25, height: 12 },
  { x: 110, y: 40, width: 60, height: 12 },
]);
assert.equal((await locate(sample(arabic), [["آل بُـو\u200Fشَامِس"]])).length, 1);
assert.deepEqual(
  await locate(sample(latin), names, {
    area: { page: 1, x: 105, y: 0, width: 90, height: 80 },
  }),
  [],
);

// Missing or repeated tokens cannot be inferred. Separate columns, intervening
// words and distant paragraphs must never yield a continuous phrase.
assert.deepEqual(await locate(sample(latin), [["Al Al Bu Shamis"]]), []);
assert.deepEqual(await locate(sample(latin.slice(0, 3)), names), []);
assert.deepEqual(await locate(sample(latin), [["A1 Bu Shamis"]]), []);
const scattered = await locate(
  sample(
    [latin[1], latin[2], latin[3]],
    [...latin.slice(0, 3), row("other", 171, 20, 20), ...latin.slice(3)],
    [...latin.slice(0, 3), { ...latin[3], y: 120 }, { ...latin[4], y: 120 }],
    [...latin.slice(0, 3), { ...latin[3], initial: false }, latin[4]],
  ),
  names,
);
assert.equal(scattered.length, 12);
assert.ok(scattered.every((h) => h.split && !h.wrapped));
assert.match(
  markedExcerpt("<b>حِصْن بهلاء</b>", ["حصن بهلاء"]),
  /^&lt;b&gt;<mark[^>]*>حِصْن بهلاء<\/mark>&lt;\/b&gt;$/,
);
// A phrase is a contiguous spatial match. Asking for individual words
// is explicit and works even when the other words never occur in the book.
const phrase = { mode: "phrase" };
const words = { mode: "words" };
assert.deepEqual(await locate(book, [["north sea"]], phrase), []);
assert.deepEqual(
  (await locate(book, query, phrase)).map((h) => h.page.page),
  [1],
);
assert.deepEqual(await locate(book, [["North missing"]]), []);
const partial = await locate(book, [["North missing"]], words);
assert.deepEqual(
  partial.map((h) => [h.label, h.split, h.box.x]),
  [["north", true, 10]],
);
assert.deepEqual(
  await locate(book, [["North missing"]], { ...words, area }),
  [],
);
assert.deepEqual(
  await locate(book, [["North missing"], ["absent"]], words),
  [],
);
assert.deepEqual(
  (await locate(book, [["North missing", "north"]], words)).map((h) => h.split),
  [undefined],
);
assert.deepEqual(await locate(sample(latin, arabic), names, phrase), wrapped);
assert.ok(
  (await locate(sample(latin, arabic), names, words)).every((h) => h.split),
);
assert.deepEqual(await locate(glyphs, [["中國"]], words), chinese);
assert.deepEqual(await locate(glyphs, [["中國人"]], words), []);
assert.deepEqual(await locate(glyphs, [["中 國 人"]], words), []);

// Adjacent Arabic conjunctions and prepositions are a single OCR token.
// Keep the original coordinates and distinguish these from lexical stems.
const prefixed = sample([
  row("والبحرين", 130, 10, 54, true),
  row("بالبحرين", 80, 10, 45),
  row("للبحرين", 30, 10, 42),
  row("البحريني", 130, 27, 52, true),
  row("مواطن", 74, 27, 48),
  row("وال", 145, 47, 26, true),
  row("بوشامس", 75, 47, 65),
]);
assert.deepEqual(
  (await locate(prefixed, [["البحرين"]])).map((h) => h.label).sort(),
  ["والبحرين", "بالبحرين", "للبحرين"].sort(),
);
assert.deepEqual(await locate(prefixed, [["البحرين"]], phrase), []);
assert.deepEqual(await locate(prefixed, [["واطن"]]), []);
assert.deepEqual(
  (await locate(prefixed, [["آل بوشامس"]])).map((h) => h.box),
  [{ x: 75, y: 47, width: 96, height: 12 }],
);
assert.deepEqual(await locate(prefixed, [["آل بوشامس"]], phrase), []);

// Independent subjects still require separate evidence on this page. A
// label nested inside another may not double as a second occurrence.
const ny = [row("new", 10, 20, 20), row("york", 32, 20, 22)];
const cityNames = [["New York"], ["York"]];
for (const mode of ["auto", "phrase"]) {
  assert.deepEqual(await locate(sample(ny), cityNames, { mode }), []);
  assert.deepEqual(
    (
      await locate(sample([...ny, row("york", 64, 20, 28)]), cityNames, {
        mode,
      })
    ).map((h) => [h.group, h.box.x]),
    [
      [0, 10],
      [1, 64],
    ],
  );
}
// Almost touching consecutive baselines with no line-start flag.
const adjacentLines = sample([ny[0], { ...ny[1], y: 31 }]);
assert.deepEqual(await locate(adjacentLines, [["New York"]], phrase), []);
const separateWords = await locate(adjacentLines, [["New York"]]);
assert.equal(separateWords.length, 2);
assert.ok(separateWords.every((h) => h.split));
const shared = [["New York"], ["York City"]];
assert.deepEqual(await locate(sample([ny[1]]), shared, words), []);
const repeated = [["York"], ["York"], ["York"]];
assert.deepEqual(
  await locate(sample([ny[1], row("york", 66, 20, 22)]), repeated),
  [],
);
assert.equal(
  (
    await locate(
      sample([ny[1], row("york", 66, 20, 22), row("york", 104, 20, 22)]),
      repeated,
    )
  ).length,
  3,
);

const restore = globalThis.fetch;
const external =
  "https://raw.githubusercontent.com/eisaShamsi/eArchive/layout-index/";
try {
  globalThis.fetch = async (url, options) => {
    assert.equal(options.credentials, "omit");
    assert.equal(options.referrerPolicy, "no-referrer");
    if (url.startsWith("./indices/"))
      return new Response(await readFile("public/" + url));
    assert.ok(process.env.LAYOUT && url.startsWith(external));
    return new Response(
      await readFile(process.env.LAYOUT + "/" + url.slice(external.length)),
    );
  };
  const gulf = await loadBook({ gulf: true, id: "IOR/R/15/4/3" }, signal);
  const folio = await locate(gulf, [["Khaur al Madfaq"]], {
    from: 138,
    to: 138,
  });
  assert.equal(folio.length, 2);
  assert(folio.every((h) => !h.split && h.page.folio === "69r"));
  if (process.env.LAYOUT) {
    const sources = JSON.parse(
      await readFile("public/indices/pilot/manifest.json"),
    );
    // Real two-line occurrence at the end of one line and the beginning of
    // the next. A single painted bounding rectangle would cover unrelated text.
    const volume = sources.volumes.find(
      (v) => v.id === "in.ernet.dli.2015.206962",
    );
    const gazetteer = await loadBook(volume, signal);
    const occurrences = await locate(gazetteer, names, { from: 959, to: 959 });
    assert.equal(occurrences.length, 1);
    assert.equal(occurrences[0].page.url, volume.url + "/page/n958/mode/1up");
    assert.equal(occurrences[0].wrapped, true);
    assert.deepEqual(occurrences[0].boxes, [
      { x: 3228, y: 665, width: 221, height: 66 },
      { x: 787, y: 800, width: 292, height: 66 },
    ]);
    const exactOccurrence = await locate(gazetteer, names, {
      ...phrase,
      from: 959,
      to: 959,
    });
    assert.deepEqual(exactOccurrence, occurrences);
    for (const test of tests) {
      const volume = sources.volumes.find((v) => v.id === test.volume);
      const item = await loadBook(volume, signal);
      if (test.id === "D04") {
        // Futuh al-Buldan, 1319 AH. Attached prepositions have their own
        // complete boxes in this edition. Leave them out in phrase mode.
        const strict = await locate(item, [["البحرين"]], phrase);
        const auto = await locate(item, [["البحرين"]]);
        assert.equal(strict.length, 11);
        assert.equal(auto.length, 16);
        assert.equal(auto.filter((h) => h.label === "بالبحرين").length, 4);
        assert.equal(auto.filter((h) => h.label === "والبحرين").length, 1);
      }
      const page = test.page + 1;
      const matches = await locate(
        item,
        test.terms.map((t) => [t]),
        { from: page, to: page },
      );
      assert.ok(matches.length, test.id);
      assert(matches.every((h) => h.page.url === test.url));
    }
    console.log(
      "Verified",
      tests.length,
      "known pages against the encoded books",
    );
  }
} finally {
  globalThis.fetch = restore;
}
console.log("Word layout checks passed");
