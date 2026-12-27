import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import { loadBook, decodeBook, locate } from "./page-layout.js";
import { markedExcerpt } from "./position-links.js";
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
assert.match(
  markedExcerpt("<b>حِصْن بهلاء</b>", ["حصن بهلاء"]),
  /^&lt;b&gt;<mark[^>]*>حِصْن بهلاء<\/mark>&lt;\/b&gt;$/,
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
    for (const test of tests) {
      const volume = sources.volumes.find((v) => v.id === test.volume);
      const item = await loadBook(volume, signal);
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
