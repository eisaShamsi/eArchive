import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { analyze } from "./pilot-intent.js";
import { createPilot, ris, inScope, byVolume, decode } from "./pilot-search.js";
import tests from "./tests/pilot-pages.json" with { type: "json" };

const load = async (name) => {
  const data = await readFile("public/indices/pilot/" + name);
  return JSON.parse(name.endsWith(".bin") ? gunzipSync(data) : data);
};
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  assert.match(String(url), /^\.\/indices\//);
  return new Response(await readFile("public/" + url));
};
try {
  const engine = createPilot(load);
  const manifest = await engine.manifest();
  assert.equal(manifest.pages, 100000);
  const results = [];
  for (const test of tests) {
    const check = (hits) => hits.findIndex((row) => row.url === test.url) + 1;
    const control = await engine.search({
      groups: [{ term: test.terms.join(" ") }],
    });
    assert.ok(check(control), test.id + " direct token check");
    const base = await engine.search({ groups: [{ term: test.query }] });
    const plan = await analyze(test.query);
    const assisted = plan.groups.length ? await engine.search(plan) : [];
    results.push({
      id: test.id,
      query: test.query,
      literal: check(base),
      expanded: check(assisted),
      target: test.url,
      first: assisted[0]?.url,
    });
  }
  console.log(JSON.stringify({ version: manifest.version, results }));
  for (const q of [
    "صحف عن بيروت وإسطنبول من 1925 إلى 1935",
    "ابن سينا",
    "هانوي",
  ]) {
    const plan = await analyze(q);
    const found = await engine.search(plan);
    console.error(
      q,
      found.length,
      byVolume(found).length,
      found[0]?.url,
      found[0]?.labels,
    );
    assert.ok(found.length > 0);
    if (q.startsWith("صحف")) {
      assert.ok(
        found.every(
          (h) =>
            h.volume.type === "newspaper" &&
            Number(h.volume.year) >= 1925 &&
            Number(h.volume.year) <= 1935,
        ),
      );
      assert.ok(
        found.some((h) => h.url.endsWith("NPCM19320226/page/n8/mode/1up")),
      );
    }
    const record = ris(found[0]);
    assert.ok(record.includes("UR  - " + found[0].url));
    assert.ok(record.endsWith("ER  - \r\n"));
  }
  assert.ok(!inScope({ year: "", type: "book" }, { from: 1900 }));
  assert.ok(
    !inScope({ year: "1901", type: "book" }, { excludeTypes: ["book"] }),
  );
  assert.ok(
    inScope({ year: "1899-1902", type: "book" }, { from: 1900, to: 1901 }),
  );
  assert.ok(inScope({ id: "IOR/R/15/4/3" }, { within: "IOR/R/15/4/3" }));
  assert.ok(inScope({ title: "China Mail 1932" }, { within: "China Mail" }));
  assert.ok(!inScope({ title: "China Mail 1932" }, { within: "China Mai" }));
  assert.throws(() => decode([0, 0], 10));
  assert.throws(() => decode([0, 2, 9], 10));
  const broken = createPilot((file) =>
    file === "manifest.json"
      ? load(file)
      : Promise.reject(Error("unavailable")),
  );
  await assert.rejects(
    broken.search({ groups: [{ term: "test" }] }),
    /unavailable/,
  );
  await assert.rejects(
    engine.search({ groups: [{ term: "test" }] }, AbortSignal.abort()),
    { name: "AbortError" },
  );
  // Neither crossing a page boundary nor assembling halves of two aliases qualifies.
  const toy = createPilot(async (file) =>
    file === "manifest.json"
      ? {
          version: "test",
          pages: 3,
          shards: 1,
          avgLength: 3,
          volumes: [
            {
              base: 0,
              count: 3,
              url: "https://archive.org/details/test",
              title: "Example",
            },
          ],
        }
      : file === "pages.bin"
        ? { lengths: [3, 3, 3], positions: [0, 2, 4] }
        : { one: [0, 1], two: [1], three: [2], four: [0, 2] },
  );
  const chosen = await toy.search({
    groups: [{ term: "one two", aliases: ["three four"] }],
  });
  assert.deepEqual(
    chosen.map((h) => h.page),
    [3, 5],
  );
  assert.equal(
    (await toy.search({ groups: [{ term: "two" }, { term: "three" }] })).length,
    0,
  );
} finally {
  globalThis.fetch = nativeFetch;
}
