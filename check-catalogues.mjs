import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { search } from "./sources.js";
import { extra } from "./catalogues.js";
const requests = [];
const fixtures = {
  "catalogues.json": {
    british: {
      parts: [{ start: 1, count: 32 }],
      total: 100,
      updated: "2026-01-01",
    },
    bombay: { official: 1, related: 1 },
  },
  "bl-1/rows-0.bin": Array.from({ length: 32 }, (_, n) => [
    "id-" + n,
    "ref",
    "Muscat map " + n,
    "1900",
    "maps",
  ]),
  "guides.json": { "archive-guide": { title: "Bombay guide", pages: 200 } },
  "archive-guide.bin": {
    muscat: [30, 34],
    muskat: [55],
    bagdad: [22],
    baghdad: [22, 23],
  },
  "bombay.bin": [
    ["Bombay Archives", "", "", ""],
    ["Bombay Government", "Test", "1901", "test-archive"],
  ],
};
const ids = Array.from({ length: 32 }, (_, i) => i);
const index = { muscat: ids, map: [0, 3, 25] };
globalThis.fetch = async (url) => {
  const path = new URL(url).pathname.split("/catalogues/")[1];
  requests.push(path);
  const data = path.includes("words-") ? index : fixtures[path];
  assert.ok(data, path);
  return new Response(
    path.endsWith(".bin")
      ? gzipSync(JSON.stringify(data))
      : JSON.stringify(data),
  );
};
const run = (kind, q, cursor, page = 1) =>
  search(
    { name: extra[kind], kind, cursor },
    q,
    new AbortController().signal,
    "",
    { page, scope: "records" },
  );
const first = await run("blIndex", "مسقط");
assert.equal(first.items.length, 30);
assert.ok(first.more);
const second = await run("blIndex", "مسقط", first.cursor, 2);
assert.equal(second.items.length, 2);
assert.equal(second.more, false);
assert.equal(
  second.items[0].refs[0][1],
  "https://searcharchives.bl.uk/catalog/id-30",
);
assert.equal((await run("blIndex", "Muscat map")).items.length, 3);
assert.equal((await run("blIndex", "constructor")).items.length, 0);
assert.deepEqual(
  (await run("guides", "مسقط")).items.map((x) => x.refs[0][1]),
  [30, 34, 55].map(
    (n) => "https://archive.org/details/archive-guide/page/n" + n + "/mode/1up",
  ),
);
const { items } = await run("bombay", "بومباي");
assert.match(
  items[0].refs[0][1],
  /^https:\/\/mahaarchives.org\/en\/online-services\/publications\/#:~:text=/,
);
assert.equal(items[1].refs[0][1], "https://archive.org/details/test-archive");

assert.equal((await run("guides", "بغداد")).items.length, 2);

// A query can be recognized under many names, while both the confirmed
// page and the search evidence must come from one complete alternative.
const forms = [
  "مدينة هو تشي منه",
  "胡志明市",
  "Hồ Chí Minh",
  "Хошимин",
  "サイゴン",
  "西貢",
  "사이공",
  "Sài Gòn",
  "Sai Gon",
];
const indexWords = {
  sai: [1, 2],
  gon: [2, 3],
  ho: [3],
  chi: [4],
  minh: [4],
  西貢: [5],
};
const loaded = [];
const target = "ocr-fixture";
const edition = {
  name: "part-1",
  shards: 1,
  volumes: [[target, "archive-source", "Historical atlas", "1900", 12]],
};
const binary = (data) => new Response(gzipSync(JSON.stringify(data)));
const ocr = (words) =>
  Object.fromEntries(
    Object.entries(words).map(([term, pages]) => [term, [[0, pages]]]),
  );
globalThis.fetch = async (url) => {
  loaded.push(url);
  if (url.endsWith("text.json") || url.endsWith("law.json"))
    return Response.json({ parts: [edition] });
  if (url.endsWith("guides.json"))
    return Response.json(fixtures["guides.json"]);
  return binary(
    url.endsWith("archive-guide.bin") ? indexWords : ocr(indexWords),
  );
};
const lookup = (kind, lookups = forms) =>
  search(
    { kind, name: extra[kind], lookups },
    lookups[0],
    new AbortController().signal,
    "",
    { page: 1, scope: "records", allowed: new Set([target]) },
  );
for (const kind of ["fulltext", "lawText", "guides"]) {
  loaded.length = 0;
  const results = await lookup(kind);
  assert.deepEqual(results.items.map((row) => row.fullTextQuery).sort(), [
    "Sài Gòn",
    "西貢",
  ]);
  assert.equal(loaded.length, 2, kind);
  assert(!results.partial);
  const edited = await lookup(
    kind,
    forms.filter((name) => !/G[oò]n/.test(name)),
  );
  assert.deepEqual(
    edited.items.map((row) => row.fullTextQuery),
    ["西貢"],
  );
}
// Failure of one bucket should neither invent a hit nor hide other matches.
globalThis.fetch = async (url) => {
  if (url.endsWith("text.json"))
    return Response.json({ parts: [{ ...edition, shards: 2 }] });
  if (url.endsWith("/1.bin")) throw new Error("network unavailable");
  return binary(ocr({ b: [4] }));
};
const partial = await lookup("fulltext", ["a", "b"]);
assert.equal(partial.partial, true);
assert.deepEqual(
  partial.items.map((i) => i.fullTextQuery),
  ["b"],
);
await assert.rejects(lookup("fulltext", ["a"]), /index unavailable/);
