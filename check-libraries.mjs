import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { search } from "./sources.js";
import { planFor } from "./targets.js";
import { supports } from "./research.js";
const engine = { kind: "libraryIndex", name: "مكتبات" };
const india = "digitallibraryindia",
  congress = "library_of_congress";
assert.deepEqual(
  [...planFor({ archives: [congress] }).get(engine.kind)],
  [congress],
);
assert.ok(supports(engine.kind, "records"));
const batch = (name, source) => ({ name, source, shards: 64 });
const parts = [batch("set-0", india), batch("set-1", congress)];
const request = (q, options = {}, cursor) =>
  search({ ...engine, cursor }, q, new AbortController().signal, "", {
    scope: "records",
    page: 1,
    ...options,
  });
const accessed = [];
const post = (text) =>
  Array.from(text).reduce((n, c) => n + c.codePointAt(0), 0) % 64;
const hits = Array.from({ length: 32 }, (_, i) => i);
global.fetch = async (url) => {
  const path = url.split("/library-index/")[1];
  accessed.push(path);
  if (path === "libraries.json") return Response.json({ parts });
  if (path.endsWith("/r0.bin"))
    return new Response(
      gzipSync(
        JSON.stringify(
          hits.map((i) => [
            "archive" + i,
            "History of Arabia " + i,
            "Writer",
            String(1800 + i),
            "eng",
          ]),
        ),
      ),
    );
  const data = {};
  if (path.endsWith("/w" + post("arabia") + ".bin")) data.arabia = hits;
  if (path.endsWith("/w" + post("history") + ".bin")) data.history = hits;
  return new Response(gzipSync(JSON.stringify(data)));
};
const options = { allowed: new Set([india]) };
const page = await request("History Arabia", options);
assert.equal(page.items.length, 30);
assert.equal(page.more, true);
const last = await request("History Arabia", options, page.cursor);
assert.equal(last.items.length, 2);
assert.equal(last.more, false);
assert.equal(last.items[1].refs[0][1], "https://archive.org/details/archive31");
assert.equal(
  (await request("Arabia", { ...options, language: "ar" })).items.length,
  0,
);
assert.equal(
  (await request("Arabia", { ...options, from: 1830 })).items.length,
  2,
);
assert.equal((await request("Arabia unrelated", options)).items.length, 0);
assert(!accessed.some((path) => path.includes("set-1")));

// Both languages should match independently. Never mix half of each name.
const arabic = "booksbylanguage_arabic";
const groups = {
  الخليج: [0, 1, 3],
  العربي: [0, 1],
  persian: [1, 2],
  gulf: [1, 2, 3],
};
global.fetch = async (url) => {
  if (url.endsWith("libraries.json"))
    return Response.json({ parts: [batch("set-11", arabic)] });
  const data = url.endsWith("r0.bin")
    ? [
        "الخليج العربي",
        "الخليج العربي Persian Gulf",
        "Persian Gulf",
        "الخليج Gulf",
      ].map((name, i) => ["gulf" + i, name, "Author", "1920", "ara"])
    : Object.fromEntries(
        Object.entries(groups).filter(([word]) =>
          url.endsWith("/w" + post(word) + ".bin"),
        ),
      );
  return new Response(gzipSync(JSON.stringify(data)));
};
assert.deepEqual(
  (await request("الخليج العربي", { allowed: new Set([arabic]) })).items.map(
    (row) => row.refs[0][1].split("/").pop(),
  ),
  ["gulf0", "gulf1", "gulf2"],
);

// Some library collections only begin after the first twenty batches.
const windows = Array.from({ length: 22 }, (_, i) => batch("set-" + i, india));
const scanned = [];
global.fetch = async (url) => {
  if (url.endsWith("libraries.json")) return Response.json({ parts: windows });
  const [, part, file] = url.match(/set-(\d+)\/([wr])\d+\.bin$/);
  if (file === "w") scanned.push(Number(part));
  const data =
    file === "r"
      ? [["edition" + part, "Oman", "Author", "1900", "eng"]]
      : Number(part) < 20
        ? {}
        : { oman: [0] };
  return new Response(gzipSync(JSON.stringify(data)));
};
const late = await request("Oman", options);
assert.deepEqual(
  late.items.map((row) => row.refs[0][1].split("/").pop()),
  ["edition20", "edition21"],
);
assert.equal(late.more, false);
assert.equal(new Set(scanned).size, 22);
assert.equal((await request("missing", options)).more, false);

// The block vocabulary is negative evidence only. Both words must belong
// to the same alternative to qualify for a row download.
const { preparedRows, publicationCoverage } =
  await import("./catalogue-text.js");
const pack = (value) => new Response(gzipSync(JSON.stringify(value)));
const blocks = ["海港 المدينة", "منارة قديمة", "مدينة قديمة"].map((words) => ({
  words,
  count: 1,
  id: india,
}));
const fetched = [];
global.fetch = async (url) => {
  fetched.push(url);
  return pack([[india, "مدينة قديمة"]]);
};
for (const names of [
  "مدينة قديمة",
  ["الميناء المدينة", "海港 明朝", "مدينة قديمة"],
]) {
  fetched.length = 0;
  const rows = await preparedRows(
    { blocks, kind: "international" },
    ["missing"],
    names,
    undefined,
    new AbortController().signal,
  );
  assert.equal(rows.length, 1);
  assert.deepEqual(fetched, ["./indices/international-rows-2.bin"]);
}

// Skip impossible blocks, then recheck each candidate. Older manifests
// without coverage still require a download.
const edition = (key, year, language = "ara") => [
  india,
  key,
  "التخطيط",
  "Author",
  year,
  language,
  "",
];
const editions = [
  [edition("earlier", "1959")],
  [edition("later", "1976")],
  [edition("undated", "")],
  [edition("english", "1966", "eng")],
  [edition("range", "١٩٥٩–١٩٧٦", "English · Arabic")],
  [
    edition("lower-bound", "1960"),
    edition("wrong-language", "1965", "fr"),
    edition("wrong-year", "1980"),
  ],
  [edition("legacy", "1975", "ar")],
];
async function filteredRows(kind, parts, filters, legacy = -1) {
  const blocks = parts.map((rows, i) => ({
    id: rows[0][0],
    count: rows.length,
    words: "التخطيط",
    ...(i === legacy ? {} : { coverage: publicationCoverage(rows) }),
  }));
  fetched.length = 0;
  global.fetch = async (url) => {
    const n = Number(url.match(/-rows-(\d+)\.bin$/)[1]);
    fetched.push(n);
    return pack(parts[n]);
  };
  const rows = await preparedRows(
    { kind, blocks },
    ["التخطيط"],
    [],
    undefined,
    new AbortController().signal,
    filters,
  );
  return rows.map(({ row }) => row[1]);
}
const period = { language: "ara", from: "1960", to: "1975" };
assert.deepEqual(await filteredRows("international", editions, period, 6), [
  "range",
  "lower-bound",
  "legacy",
]);
assert.deepEqual(fetched, [4, 5, 6]);

// The Gutenberg release date is not a publication year.
const ebook = [
  [["ebooks", "digital", "التخطيط", "", "", "ar", "", "1966-11-01"]],
];
assert.deepEqual(await filteredRows("ebooks", ebook, period), []);
assert.deepEqual(fetched, []);
assert.deepEqual(await filteredRows("ebooks", ebook, { language: "ara" }), [
  "digital",
]);

// Newspaper and magazine collections share a country, and the same text
// shard can contain both. Filter at the source and again within each shard.
const pressSources = [
  "arubanewspapers",
  "aruba-revista",
  "kb-curacaoschecourant",
  "newspapers",
  india,
  "lat-pau-archive",
  "al-jazirah-user-uploads",
  "al-gomhuria-user-uploads",
  "nepalbhasatexts",
];
const pressBatches = pressSources.map((source, i) => batch("set-" + i, source));
const scans = pressSources.map((source, i) => [
  source,
  "edition" + i,
  "Harbour report",
  "1910",
  2,
]);
const opened = [];
global.fetch = async (url) => {
  if (url.endsWith("/libraries.json"))
    return Response.json({ parts: pressBatches });
  if (url.endsWith("/text.json"))
    return Response.json({
      parts: [{ name: "part-0", volumes: scans, shards: 128 }],
    });
  if (url.includes("/part-0/"))
    return pack({ harbour: scans.map((_, n) => [n, [1]]) });
  const [, part, kind] = url.match(/set-(\d+)\/([wr])\d+\.bin$/);
  opened.push(Number(part));
  return pack(
    kind === "r"
      ? [["edition" + part, "Harbour report", "Editor", "1910", "eng"]]
      : { harbour: [0] },
  );
};
const ocr = async (scope, archives, countries) =>
  (
    await search(
      { kind: "fulltext", name: "OCR" },
      "harbour",
      new AbortController().signal,
      "",
      {
        scope,
        page: 1,
        archives,
        countries,
        allowed: planFor({ archives, countries })?.get("fulltext"),
      },
    )
  ).items;
for (const [i, scope] of ["newspaper", "magazine"].entries()) {
  assert.ok(supports("libraryIndex", scope));
  opened.length = 0;
  const filters = { countries: ["AW"], scope };
  const metadata = await request("harbour", filters);
  assert.deepEqual(
    metadata.items.map((r) => r.format),
    [scope],
  );
  assert.deepEqual([...new Set(opened)], [i]);
  const items = await ocr(scope, pressSources, ["AW"]);
  assert.deepEqual(
    items.map((r) => r.format),
    [scope],
  );
  assert.equal(
    items[0].refs[0][1],
    "https://archive.org/details/edition" + i + "/page/n1/mode/1up",
  );
}
assert.equal(
  (await request("harbour", { scope: "book", archives: ["arubanewspapers"] }))
    .items.length,
  0,
);
assert.equal(
  (
    await request("harbour", {
      scope: "newspaper",
      archives: ["aruba-revista"],
    })
  ).items.length,
  0,
);
assert.equal(
  (
    await request("harbour", {
      scope: "newspaper",
      archives: ["newspapers"],
      countries: ["AW"],
    })
  ).items.length,
  0,
);
assert.deepEqual(
  (await ocr("community", pressSources, ["CW"])).map((r) => r.format),
  ["newspaper"],
);
assert.deepEqual(
  (await ocr("newspaper", ["newspapers"])).map((r) => r.format),
  ["newspaper"],
);
assert.deepEqual(await ocr("newspaper", ["aruba-revista"]), []);
assert.deepEqual(await ocr("community", ["arubanewspapers"], ["CW"]), []);
// Language and location are separate. A Chinese title published in
// Singapore belongs to Singapore. The two Arabic collections each contain
// newspapers from multiple countries and cannot imply one publication place.
assert.equal((await ocr("newspaper", pressSources, ["SG"])).length, 1);
const arabicPress = ["al-jazirah-user-uploads", "al-gomhuria-user-uploads"];
assert.equal((await ocr("newspaper", arabicPress)).length, 2);
assert.deepEqual(await ocr("newspaper", arabicPress, ["EG"]), []);
assert.deepEqual(await ocr("newspaper", ["nepalbhasatexts"]), []);
const { pressInventory } = await import("./press-coverage.js");
const counts = pressInventory(
  {
    arubanewspapers: { count: 8 },
    "aruba-revista": { count: 3 },
    newspapers: { count: 25 },
    "al-jazirah-user-uploads": { count: 7 },
    "al-gomhuria-user-uploads": { count: 4 },
    "lat-pau-archive": { count: 12 },
  },
  [{ volumes: [...scans, scans[0]] }],
);
assert.deepEqual(counts.get("AW"), { records: 11, texts: 2 });
assert.deepEqual(counts.get(""), { records: 36, texts: 3 });
assert.deepEqual(counts.get("SG"), { records: 12, texts: 1 });
console.log("Press metadata, OCR, country and publication filters passed");
