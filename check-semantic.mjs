import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";

import { bucket, createPilot, decode, inScope } from "./pilot-search.js";
import {
  explore,
  focuses,
  rankByIntent,
  rankExcerpts,
} from "./semantic-search.js";

// Use the packaged model and the independent page postings. Never contact
// an archive or send query words to a third party during a semantic search.
const read = (name) =>
  readFile(new URL("./public/indices/" + name, import.meta.url));
async function load(name) {
  const bytes = await read("pilot/" + name);
  return JSON.parse(name.endsWith(".bin") ? gunzipSync(bytes) : bytes);
}
const engine = createPilot(load);
const info = await engine.manifest();
const postings = async (word) => {
  const shard = await load(bucket(word, info.shards) + ".bin");
  return new Set(decode(shard[word], info.pages));
};

const nativeFetch = globalThis.fetch;
const requests = [];
globalThis.fetch = async (url, options = {}) => {
  options.signal?.throwIfAborted();
  requests.push(url);
  assert.match(url, /^\.\/indices\/semantic\/[a-z]+\d*\.bin$/);
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  return new Response(await read(url.slice("./indices/".length)));
};

try {
  const signal = new AbortController().signal;
  const term = "agriculture";
  const plan = {
    groups: [{ term, aliases: [] }],
    focus: "commerce",
    types: ["book"],
    from: 1800,
    to: 1930,
  };
  const hits = await engine.search(plan);
  const original = structuredClone(hits);
  const positions = engine.positions();
  assert.equal(positions.length, info.pages);
  assert.ok(hits.length > 1);
  // An unrecognised focus must not suppress exact results, touch the network
  // or be used as an untrusted index filename.
  assert.deepEqual(await rankByIntent(hits, "../unknown", info, signal), hits);
  assert.equal(requests.length, 0);

  const ranked = await rankByIntent(hits, plan.focus, info, signal);
  const verified = new Set(hits.map((hit) => hit.id));
  assert.equal(ranked.length, hits.length);
  assert.deepEqual(new Set(ranked.map((hit) => hit.id)), verified);
  assert.ok(
    ranked.every(
      (hit, i) =>
        Number.isFinite(hit.score) && (!i || ranked[i - 1].score >= hit.score),
    ),
  );
  assert.ok(ranked.some((hit, i) => hit.id !== hits[i].id));
  const top = ranked[0];
  assert.ok(top.context.length > 0);
  // Each displayed cue needs independent evidence in this same OCR page.
  for (const word of top.context)
    assert.ok((await postings(word)).has(top.id), word);
  const [self] = await rankByIntent(
    [{ ...top, labels: top.context }],
    plan.focus,
    info,
    signal,
  );
  assert.deepEqual(self.context, []);

  // Exercise every profile against real page IDs (incl. shard/version sizes).
  for (const [focus] of focuses) {
    const sample = await rankByIntent(hits.slice(0, 3), focus, info, signal);
    assert.equal(sample.length, 3);
    assert.ok(
      sample.every((r) => Number.isFinite(r.score) && Array.isArray(r.context)),
    );
  }
  const excerpts = [
    { excerpt: "غابة مطيرة" },
    { excerpt: "تجارة البضائع" },
    { excerpt: "commerce trade TRADE goods" },
  ];
  const byExcerpt = rankExcerpts(excerpts, plan.focus);
  assert.deepEqual(
    byExcerpt.map((e) => e.context.length),
    [3, 2, 0],
  );
  assert.ok(excerpts.every((e) => !Object.hasOwn(e, "context")));
  assert.deepEqual(
    rankExcerpts(
      [{ ...excerpts[2], labels: ["TRADE commerce"] }],
      plan.focus,
    )[0].context,
    ["goods"],
  );

  // A subject, not an authority name. Suggestions may omit the noun. They
  // must be separate, respect scope and link to the actual scanned image.
  const exact = await postings(term);
  const { items } = await explore(plan, ranked, info, positions, signal);
  assert.ok(items.length > 0 && items.length <= 6);
  const warm = requests.length;
  const repeat = await explore(
    plan,
    [...ranked].reverse(),
    info,
    positions,
    signal,
  );
  assert.deepEqual(repeat.items, items);
  assert.equal(requests.length, warm);
  assert.equal(new Set(items.map((x) => x.volume.id)).size, items.length);
  for (const [i, item] of items.entries()) {
    assert.ok(!verified.has(item.id) && !exact.has(item.id));
    assert.ok(inScope(item.volume, plan));
    assert.ok(
      item.id >= item.volume.base &&
        item.id < item.volume.base + item.volume.count,
    );
    assert.ok(
      Number.isFinite(item.score) && (!i || items[i - 1].score >= item.score),
    );
    assert.equal(item.page, positions[item.id] + 1);
    assert.equal(
      item.url,
      item.volume.url + "/page/n" + positions[item.id] + "/mode/1up",
    );
  }
  assert.deepEqual(hits, original);
  const noScope = await explore(
    { ...plan, excludeTypes: ["book"] },
    hits,
    info,
    positions,
    signal,
  );
  assert.deepEqual(noScope.items, []);

  // A missing part of a name, or a missing required topic, may not be
  // dropped to obtain broad suggestions using only known words.
  for (const groups of [
    [{ term: "agriculture xxunlistedzz", aliases: [] }],
    [...plan.groups, { term: "xxunlistedzz", aliases: [] }],
  ]) {
    const result = await explore(
      { ...plan, groups },
      [],
      info,
      positions,
      signal,
    );
    assert.equal(result.unknown, true);
    assert.deepEqual(result.items, []);
  }
  // Even cached model shards must observe cancellation.
  const aborted = AbortSignal.abort();
  await assert.rejects(rankByIntent(hits, plan.focus, info, aborted), {
    name: "AbortError",
  });
  await assert.rejects(explore(plan, hits, info, positions, aborted), {
    name: "AbortError",
  });
  assert.ok(requests.length > 0);

  // Two independent axes in a miniature index make the expected ordering
  // explicit. Repeated witnesses favor page 4 over the slightly closer page
  // 3, but may never rescue page 5, which only matches the second topic.
  const row = (x, y) => Buffer.alloc(80).fill(x, 0, 10).fill(y, 10, 20);
  const witness = row(95, 66);
  const rows = [
    witness,
    witness,
    witness,
    row(100, -64),
    witness,
    row(20, 125),
  ];
  const fixture = {
    version: "semantic-test",
    pages: rows.length,
    volumes: rows.map((_, base) => ({
      id: String(base),
      base,
      count: 1,
      url: "test",
    })),
  };
  const terms = {
    topic: [1, row(100, 0).toString("base64")],
    region: [1, row(0, 100).toString("base64")],
  };
  globalThis.fetch = async () =>
    new Response(
      gzipSync(
        JSON.stringify({
          version: fixture.version,
          dim: 80,
          terms,
          vectors: Buffer.concat(rows).toString("base64"),
        }),
      ),
    );
  const topic = { term: "موضوع", aliases: ["topic", "TOPIC"] };
  const region = { term: "region" };
  const suggest = async (groups, n) => {
    const known = Array.from({ length: n }, (_, id) => ({ id }));
    const result = await explore(
      { groups },
      known,
      fixture,
      rows.map(() => 0),
      signal,
    );
    return result.items.map((x) => x.id);
  };
  assert.deepEqual(await suggest([topic], 2), [3, 2, 4]);
  assert.deepEqual(await suggest([topic], 3), [4, 3]);
  assert.deepEqual(await suggest([topic, region], 3), [4]);
  assert.deepEqual(await suggest([region, topic], 3), [4]);
  console.log(
    "Semantic checks passed.",
    focuses.length,
    "profiles,",
    hits.length,
    "verified matches,",
    items.length,
    "separate suggestions.",
  );
} finally {
  globalThis.fetch = nativeFetch;
}
