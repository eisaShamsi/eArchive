import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expanded } from "./catalogues.js";
import { localPart } from "./local-ocr.js";
let remote = [];
const binary = await readFile("public/indices/ocr-20261225.bin");
global.fetch = async (url) => {
  if (url.endsWith("/text.json")) return Response.json({ parts: remote });
  assert.equal(url, "./indices/ocr-20261225.bin");
  return new Response(binary);
};
const query = async () =>
  expanded(
    { kind: "fulltext" },
    "toronto",
    undefined,
    { allowed: new Set(["canadianpamphlets"]) },
    (s) => s,
    new Map(),
  );
const hits = (await query()).rows;
assert.ok(hits.length > 0);
assert.ok(
  hits.every(
    (row) =>
      row.url.includes("archive.org/details/100glimpsesoftor") &&
      row.url.includes("/page/n"),
  ),
);
remote = [{ name: "part-1", volumes: [["other", localPart.volumes[0][1]]] }];
const filtered = (await query()).rows;
assert.ok(filtered.length > 0 && filtered.length < hits.length);
assert.ok(filtered.every((row) => row.url.includes("_0/page/")));
console.log(hits[0].url);
