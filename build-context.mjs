// Materialise only the words used for contextual ranking. Stable volume
// IDs and scan positions survive reordering and filtering of the catalogue.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { cueVocabulary } from "./context-ranking.js";
import concepts from "./semantic-concepts.json" with { type: "json" };
import manifest from "./local-ocr.json" with { type: "json" };
import { fold } from "./search-intent.js";

const output = "dist/indices/semantic";
mkdirSync(output, { recursive: true });
const words = new Map();
const data = Object.keys(concepts).map((focus) => {
  const records = Object.create(null);
  for (const word of cueVocabulary(focus).keys()) {
    if (!words.has(word)) words.set(word, []);
    words.get(word).push(records);
  }
  return { focus, records };
});

for (const { name, volumes, shards } of manifest.parts) {
  for (let bucket = 0; bucket < shards; bucket++) {
    const file = name === "part-local" ? "ocr-20261225" : name + "/" + bucket;
    const index = JSON.parse(
      gunzipSync(readFileSync("public/indices/" + file + ".bin")),
    );
    for (const word of Object.keys(index)) {
      // Postings are already folded except for taa marbuta.
      const sinks = words.get(word.includes("ة") ? fold(word) : word);
      if (!sinks) continue;
      for (const [volume, positions] of index[word]) {
        const id = volumes[volume][1];
        for (const sink of sinks) {
          const pages = (sink[id] ??= Object.create(null));
          for (const pos of positions) (pages[pos] ??= []).push(word);
        }
      }
    }
  }
}

for (const { focus, records } of data) {
  const pages = Object.values(records).reduce(
    (n, vol) => n + Object.keys(vol).length,
    0,
  );
  const bytes = gzipSync(JSON.stringify({ focus, records }));
  writeFileSync(output + "/ocr-" + focus + ".bin", bytes);
  console.log(
    "OCR",
    focus,
    pages,
    "units with context,",
    bytes.length,
    "bytes",
  );
}
