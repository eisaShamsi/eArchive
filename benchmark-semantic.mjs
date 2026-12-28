// Run with Node from this checkout. Optionally pass the local path of a
// second semantic-search.js to compare both with identical plans and data.
// This measures rediscovery of withheld lexical matches in up to six
// suggestions. Other suggested pages can be relevant too. There are no
// human relevance judgments here, and the page vectors were not retrained.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { analyze } from "./pilot-intent.js";
import { createPilot } from "./pilot-search.js";
import { explore } from "./semantic-search.js";

const questions = [
  "coal",
  "iron",
  "air pollution",
  "nursing",
  "forests",
  "fishing and trade",
  "Canada and Egypt",
  "France and Italy",
  "shipping and India",
  "history of Spain",
  "India and China",
  "تاريخ العراق",
  "القاهرة ودمشق",
  "مملكة البحرين",
  "الجغرافيا الطبيعية",
  "أنقرة",
  "السودان وإثيوبيا",
  "Berlin and London",
  "مصر والبحرين",
  "climate",
  "Egypt and Sudan",
  "ابن بطوطة",
  "population of England",
  "population of Bombay",
  "petroleum",
  "diamond",
  "Manchester",
];

globalThis.fetch = async (url, { signal } = {}) => {
  signal?.throwIfAborted();
  assert.match(url, /^\.\/indices\/[\w/-]+\.(?:bin|json)$/);
  return new Response(
    await readFile(new URL("./public/" + url, import.meta.url)),
  );
};
const methods = { current: explore };
if (process.argv[2])
  methods.comparison = (await import(pathToFileURL(process.argv[2]))).explore;

const engine = createPilot();
const info = await engine.manifest();
const signal = new AbortController().signal;
const plans = [];
for (const q of questions) {
  const { groups, focus } = await analyze(q, signal);
  const plan = { groups, focus };
  const hits = await engine.search(plan, signal);
  assert.ok(hits.length >= 5, q);
  const given = hits.filter((_, i) => i % 2 === 0);
  const hidden = new Set(hits.filter((_, i) => i % 2).map((h) => h.id));
  plans.push({ plan, given, hidden });
}

console.log(info.version, info.pages, "pages,", plans.length, "queries");
for (const [name, search] of Object.entries(methods)) {
  let recovered = 0,
    suggestions = 0,
    queriesWithRecovery = 0,
    sumUniqueSources = 0;
  const times = [];
  for (const { plan, given, hidden } of plans) {
    const start = performance.now();
    const { items } = await search(
      plan,
      given,
      info,
      engine.positions(),
      signal,
    );
    times.push(performance.now() - start);
    const found = items.filter((x) => hidden.has(x.id)).length;
    recovered += found;
    suggestions += items.length;
    queriesWithRecovery += Number(found > 0);
    sumUniqueSources += new Set(items.map((x) => x.volume.source)).size;
  }
  // Exclude the first (cold) vector search. Parsing and lexical lookup
  // happen before timing and are identical for both implementations.
  const warm = times.slice(1).sort((a, b) => a - b);
  const half = warm.length / 2;
  console.log(name, {
    recovered,
    suggestions,
    queriesWithRecovery,
    sumUniqueSources,
    medianWarmMs: Math.round(
      (warm[Math.ceil(half) - 1] + warm[Math.floor(half)]) / 2,
    ),
  });
}
