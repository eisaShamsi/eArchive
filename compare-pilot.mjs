// Run with node compare-pilot.mjs. Only the developer fixtures are read.
// Compare planners, not search providers. Both use identical page ranking.
import { readFile } from "node:fs/promises";
import { discover } from "./discovery.js";
import { readingPlan, readingEngines } from "./reading.js";
import { analyze } from "./pilot-intent.js";
import { createPilot } from "./pilot-search.js";
import cases from "./tests/pilot-pages.json" with { type: "json" };

async function production(q, signal) {
  const info = await discover(q, "", signal);
  const reading = readingPlan(q, { within: "body" });
  // Mirror the body branch of main.js applyMeaning before provider-specific logic.
  if (!reading.preset && !info.manual) {
    reading.names = [info.subject, ...info.aliases];
    reading.focus = info.focus;
    reading.phrases = info.phrases;
    reading.queries = [
      ...new Set([
        q,
        info.phrases?.[0] ||
          [info.subject, info.focus[0]].filter(Boolean).join(" "),
        ...info.pairs,
        ...(info.focus.length ? [] : info.aliases),
      ]),
    ];
  }
  const [source] = readingEngines(
    [{ kind: "fulltext" }],
    reading,
    "all",
    () => false,
  );
  const [term, ...aliases] = source.lookups;
  return { groups: [{ term, aliases }] };
}

function summarize(rows) {
  const at = (n) =>
    rows.filter((row) => row.rank !== null && row.rank <= n).length;
  return {
    n: rows.length,
    top1: at(1),
    top10: at(10),
    top50: at(50),
    found: at(Infinity),
    notFound: rows.length - at(Infinity),
    zeroResults: rows.filter((row) => row.hits === 0).length,
  };
}

const originalNavigator = Object.getOwnPropertyDescriptor(
  globalThis,
  "navigator",
);
const originalFetch = globalThis.fetch;
const blocked = new Set();
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { onLine: false },
});
globalThis.fetch = async (path) => {
  if (
    !/^\.\/indices\/[\w./-]+\.(bin|json)$/.test(path) ||
    String(path).includes("..")
  ) {
    blocked.add(String(path));
    throw Error("Only local index files are allowed");
  }
  return new Response(
    await readFile(new URL("./public/" + path, import.meta.url)),
  );
};

try {
  const engine = createPilot();
  const { version, pages } = await engine.manifest();
  const results = [],
    summary = [];
  const { signal } = new AbortController();
  for (const input of ["query", "question"]) {
    for (const [method, planner] of Object.entries({
      production,
      pilot: analyze,
    })) {
      const rows = [];
      for (const item of cases) {
        const plan = await planner(item[input], signal);
        const hits = plan.groups.length
          ? await engine.search(plan, signal)
          : [];
        const i = hits.findIndex((hit) => hit.url === item.url);
        rows.push({
          id: item.id,
          input,
          method,
          hits: hits.length,
          rank: i < 0 ? null : i + 1,
        });
      }
      results.push(...rows);
      summary.push({ input, method, ...summarize(rows) });
    }
  }
  if (blocked.size)
    throw Error("Unexpected requests blocked: " + [...blocked].join(", "));
  console.log(
    JSON.stringify({
      version,
      pages,
      scope:
        "Offline production fulltext lookups vs pilot intent (including filters), replayed on identical pilot pages and ranking. Excludes provider-specific spellings, live services, fallbacks and UI. One known page per case, 1-based rank or null if absent. Counts are not relevance judgments.",
      summary,
      results,
    }),
  );
} finally {
  globalThis.fetch = originalFetch;
  if (originalNavigator)
    Object.defineProperty(globalThis, "navigator", originalNavigator);
  else delete globalThis.navigator;
}
