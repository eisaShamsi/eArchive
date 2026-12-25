import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { federatedSearch } from "./federation.js";
import { supports } from "./research.js";
global.fetch = async (url) =>
  new Response(await readFile("public/indices/international.bin"));
const lookup = async (scope, text) =>
  (
    await federatedSearch(
      { kind: "international" },
      text,
      new AbortController().signal,
      { scope, page: 1 },
    )
  ).rows;
assert.ok(supports("international", "report"));
const hits = await lookup("report", "FBIS Daily Report");
assert.ok(
  hits.length > 0 &&
    hits.every(
      (r) =>
        r.format === "report" &&
        r.url.startsWith("https://archive.org/details/"),
    ),
);
console.log(hits.length, hits[0].url);
const registers = await lookup("records", "India Registers");
assert.ok(registers.some((r) => r.title.includes("سجلات الهند")));
