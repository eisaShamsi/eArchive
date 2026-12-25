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
