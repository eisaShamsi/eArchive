import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { pageMatches, searchPages, maxPageMatches } from "./gulf-pages.js";
import { gulfSupplement } from "./pilot-gulf.js";

const packed = readFileSync("public/indices/gulf-positions.bin");
const data = JSON.parse(gunzipSync(packed));

// Both spellings occur on image 82. Preserve each occurrence but count
// that image only once, whether or not other forms occur in the excerpt.
const joined = "آل بوشامس";
const split = "آل بو شامس";
const arabic = (terms, filters = {}, positions = data) =>
  searchPages(["agda"], terms, filters, positions, true).items.find(
    (r) => r.author === "FO 464/36",
  );
const pageNumbers = (result) =>
  result.passages.map((p) => p.page).sort((a, b) => a - b);
assert.equal(data.pages.filter(([ref]) => ref === "FO 464/36").length, 430);
assert.deepEqual(pageNumbers(arabic(["آل بُوشَامِس"])), [82, 96, 122, 456]);
assert.deepEqual(pageNumbers(arabic([split])), [82, 83, 465, 466, 468, 475]);
const union = arabic([joined, split], {
  language: "ara",
  from: "1955",
  to: "1955",
});
assert.equal(union.language, "ara");
assert.deepEqual(
  pageNumbers(union),
  [82, 83, 96, 122, 456, 465, 466, 468, 475],
);
assert.equal(arabic([joined], { language: "eng" }), undefined);
assert.equal(arabic([joined], { to: "1954" }), undefined);
assert.equal(arabic(["آل بو شامسز"]), undefined);
const page82 = union.passages[0];
assert.equal(page82.url, "https://agda.ae/ar/archives/TNA/FO/464/36?page=82");
assert.match(page82.excerpt, /آل بوشامس/);
assert.equal(page82.licensed, false);
assert.equal(page82.wordMatches.length, 6);
assert.deepEqual(page82.wordMatches[0], {
  term: "ال بوشامس",
  start: 70,
  end: 71,
});
assert.equal(arabic([joined], {}, null).passages[0].page, 82);

// Rarest token at the end, unequal page lengths, repeated hits, a new file
// with the same page number and a gap between scans.
const miniature = {
  pages: [
    ["A", 1, 0],
    ["A", 2, 3],
    ["B", 2, 9],
  ],
  postings: { the: [0, 1, 3, 5, 6, 9], ship: [4, 7, 10] },
};
const query = [["the", "ship"]];
assert.equal(pageMatches(miniature, query).get("A").get(2), "the ship");
const exact = pageMatches(miniature, query, true);
assert.deepEqual(exact.get("A").get(2).wordMatches, [
  { term: "the ship", start: 1, end: 2 },
  { term: "the ship", start: 4, end: 5 },
]);
assert.deepEqual(exact.get("B").get(2).wordMatches, [
  { term: "the ship", start: 1, end: 2 },
]);
assert.equal(pageMatches(miniature, [["toString"]], true).size, 0);
assert.equal(
  pageMatches(
    {
      ...miniature,
      pages: [
        ["A", 1, 0],
        ["B", 1, 4],
      ],
    },
    [["the", "ship", "the"]],
    true,
  ).size,
  0,
);
const frequent = (n) =>
  pageMatches(
    {
      pages: [["C", 1, 0]],
      postings: { term: Array.from({ length: n }, (_, i) => i) },
    },
    [["term"]],
    true,
  )
    .get("C")
    .get(1);
assert.equal(frequent(maxPageMatches).wordMatchesTruncated, undefined);
assert.equal(frequent(maxPageMatches + 1).wordMatches.length, maxPageMatches);
assert.equal(frequent(maxPageMatches + 1).wordMatchesTruncated, true);

// Existing quoted passages, original case, links, offsets and spelling
// alternatives survive a normal search even when the quote only covers one.
const names = ["Khor al Madfaq", "Khor Madfaq", "Khor Madfaq"];
const get84 = (result) =>
  result.items
    .find((item) => item.author === "FO 371/114648")
    .passages.find((p) => p.page === 84);
const ordinary = get84(searchPages(["agda"], names, {}, data));
assert.equal(ordinary.wordMatches, undefined);
const withPositions = get84(searchPages(["agda"], names, {}, data, true));
const { wordMatches, ...original } = withPositions;
assert.deepEqual(original, ordinary);
assert.equal(wordMatches.length, 2);
assert.equal(
  get84(searchPages(["agda"], names, {}, null, true)).wordMatches,
  undefined,
);

const fetchOriginal = globalThis.fetch;
const requested = [];
globalThis.fetch = async (path) => {
  requested.push(path);
  return new Response(packed);
};
try {
  const find = (...groups) =>
    gulfSupplement({ supplement: true, types: ["records"], groups });
  const family = await find({ term: joined, aliases: [split, "Al Bu Shamis"] });
  assert.equal(family.hits.length, 21);
  // This AGDA record has only a source link in the catalogue. All its
  // occurrences, including those on other pages, must come from OCR postings.
  const ref = "FO 371/140133";
  const pages = family.hits.filter((h) => h.volume.id === ref);
  assert.equal(data.pages.filter(([id]) => id === ref).length, 44);
  assert.deepEqual(
    pages.map((h) => h.page),
    [14, 16, 23, 24, 29, 34, 38, 42, 43, 48],
  );
  assert.equal(pages.flatMap((h) => h.wordMatches).length, 15);
  assert.equal(pages[0].excerpt, undefined);
  assert.deepEqual(pages[0].wordMatches, [
    { term: "al bu shamis", start: 43, end: 45 },
    { term: "al bu shamis", start: 221, end: 223 },
  ]);
  for (const hit of pages) {
    const url = new URL(hit.url);
    assert.equal(
      url.origin + url.pathname,
      "https://agda.ae/ar/archives/TNA/FO/371/140133",
    );
    assert.equal(url.searchParams.get("page"), String(hit.page));
  }
  const firstArabic = family.hits.find(
    (h) => h.volume.id === "FO 464/36" && h.page === 82,
  );
  assert.deepEqual(
    firstArabic.wordMatches.map((m) => m.start),
    [47, 70, 84, 199, 206, 210],
  );
  const sea = { term: names[0], aliases: names.slice(1) };
  const { hits } = await find(sea, sea);
  const hit = hits.find(
    (h) => h.volume.id === "FO 371/114648" && h.page === 84,
  );
  assert.deepEqual(hit.wordMatches, [
    { term: "khor madfaq", start: 8, end: 9 },
    { term: "khor al madfaq", start: 28, end: 30 },
  ]);
  assert.equal(hit.wordMatchesTruncated, false);
  assert.equal(hit.term, "Khor al Madfaq");
  assert.match(hit.excerpt, /western side of the Khor al Madfaq/);
  const mixed = await find(sea, { term: "Madfaq", aliases: [] });
  const entry = mixed.hits.find(
    (h) => h.volume.id === "FO 371/114648" && h.page === 84,
  );
  assert.deepEqual(
    entry.wordMatches.map((x) => x.start),
    [8, 9, 28, 30, 110],
  );
  const unquoted = (
    await find({ term: "Trucial Oman Scouts", aliases: [] })
  ).hits.find((h) => h.volume.id === "FCO 8/1609" && h.page === 26);
  assert.deepEqual(unquoted.wordMatches, [
    { term: "trucial oman scouts", start: 106, end: 108 },
  ]);
  assert.equal(unquoted.excerpt, undefined);
  assert.equal(new URL(unquoted.url).searchParams.get("page"), "26");
  assert.deepEqual(requested, ["./indices/gulf-positions.bin"]);
} finally {
  globalThis.fetch = fetchOriginal;
}
console.log(
  "AGDA page-relative OCR ranges passed on",
  data.pages.length,
  "indexed pages.",
);
