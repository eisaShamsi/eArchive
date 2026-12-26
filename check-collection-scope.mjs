import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { federatedSearch } from "./federation.js";
Object.defineProperty(global, "navigator", {
  value: { onLine: true },
  configurable: true,
});
const visited = [];
global.fetch = async (url) => {
  visited.push(url);
  return new Response(
    gzipSync(
      JSON.stringify([
        ["archive-record", "Bengal report", "Author", "1891", "eng", "History"],
      ]),
    ),
  );
};
const run = (id) =>
  federatedSearch(
    { kind: "international" },
    "Bengal",
    new AbortController().signal,
    { scope: "records", page: 1, allowed: new Set([id]) },
  );
for (const id of ["westbengalsecretariat", "westbengallegislature"]) {
  const { rows } = await run(id);
  assert.equal(rows[0].url, "https://archive.org/details/archive-record");
  assert(visited.at(-1).endsWith("/collections/" + id + ".bin"));
}
await run("westbengalsecretariat");
assert.equal(visited.length, 2);
