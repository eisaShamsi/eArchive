import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { search } from "./sources.js";
import { selectPublications } from "./scan-publication.js";
import { supports } from "./research.js";

assert(supports("fulltext", "book"));
const library = "library_of_congress";
const scan = (id, year, source = library) => [source, id, "History", year, 90];
const old = {
  name: "part-200",
  shards: 1,
  volumes: [scan("old", "1875")],
  languages: ["eng"],
};
const unknown = {
  name: "part-201",
  shards: 1,
  volumes: [scan("unknown", "1900")],
};
const mixed = {
  name: "part-202",
  shards: 1,
  volumes: [
    scan("other", "1900"),
    scan("book", "1900"),
    scan("issue", "1900", "arubanewspapers"),
    scan("tei", "1900", "frUS"),
  ],
  languages: ["ara", "eng · fre", "eng", ""],
};
const options = {
  scope: "book",
  language: "en",
  from: "1900",
  to: "1900",
  page: 1,
  allowed: new Set([library, "arubanewspapers", "frUS"]),
};
const all = [old, unknown, mixed];
const entries = selectPublications(all, options, options.allowed, false);
assert.equal(entries.length, 1);
assert.deepEqual(
  entries[0].volumes.map((v) => v?.[1] || null),
  [null, "book", null, null],
);
assert.equal(mixed.volumes[1].length, 5);
assert.equal(selectPublications([unknown], {}, undefined, false).length, 1);
assert.equal(
  selectPublications(
    [{ ...mixed, languages: ["eng"] }],
    options,
    options.allowed,
    false,
  ).length,
  0,
);
assert.equal(
  selectPublications([mixed], { language: "en" }, new Set(["frUS"]), false)
    .length,
  1,
);
assert.equal(
  selectPublications([mixed], { language: "ar" }, new Set(["frUS"]), false)
    .length,
  0,
);
assert.equal(
  selectPublications([mixed], { language: "ar" }, undefined, true).length,
  0,
);
assert.equal(
  selectPublications(
    [mixed],
    { language: "fr", scope: "book" },
    new Set([library]),
    false,
  ).length,
  1,
);
const requests = [];
global.fetch = async (url) => {
  if (url.endsWith("text.json")) return Response.json({ parts: all });
  if (url.startsWith("./indices/")) return new Response(gzipSync("{}"));
  requests.push(url);
  return new Response(
    gzipSync(
      JSON.stringify({
        context: [
          [0, [1]],
          [1, Array.from({ length: 32 }, (_, i) => i)],
          [2, [3]],
          [3, [3]],
        ],
      }),
    ),
  );
};
const run = (query, filters, cursor) =>
  search(
    { kind: "fulltext", cursor },
    query,
    new AbortController().signal,
    "",
    filters,
  );
const first = await run("context", options);
assert.equal(first.items.length, 30);
assert(
  first.items.every(
    (x) =>
      x.format === "book" &&
      x.language === "eng · fre" &&
      x.refs[0][1].includes("/details/book/page/"),
  ),
);
const last = await run("context", options, first.cursor);
assert.equal(last.items.length, 2);
assert.equal(last.more, false);
assert.equal(requests.length, 1);
assert(requests[0].endsWith("part-202/0.bin"));

// Search actual Arabic and English page postings without a network connection.
global.fetch = async (url) => {
  if (url.endsWith("text.json")) throw Error("offline");
  assert(url.startsWith("./indices/"));
  return new Response(await readFile("public/" + url.slice(2)));
};
for (const [id, query, language, path] of [
  ["booksbylanguage_arabic", "البحرين العرب", "ara", "1319-1900/page/n98/"],
  [library, "trucial oman", "eng", "arabiacradleofis01zwem/page/n24/"],
]) {
  const result = await run(query, {
    ...options,
    language,
    allowed: new Set([id]),
  });
  assert(
    result.items.some(
      (item) => item.language === language && item.refs[0][1].includes(path),
    ),
    id,
  );
  console.log(id, language, result.items.length, path);
}
