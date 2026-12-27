import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { relative, join } from "node:path";
import { createHash } from "node:crypto";

import { gzipSync, gunzipSync } from "node:zlib";
import { libraryWords, publicationCoverage } from "./catalogue-text.js";

// Generate the offline search files at build time. Keep the canonical source
// snapshots unchanged so the harvesters and development server can read them.
for (const kind of ["international", "ebooks"]) {
  const path = "indices/" + kind + ".bin";
  const data = JSON.parse(gunzipSync(readFileSync("public/" + path)));
  const blocks = [];
  for (let first = 0; first < data.length;) {
    const id = kind === "ebooks" ? kind : data[first][0];
    let end = first;
    while (
      end < data.length &&
      end - first < 4096 &&
      (kind === "ebooks" || data[end][0] === id)
    )
      end++;
    const rows = data
      .slice(first, end)
      .map((r) => (kind === "ebooks" ? [kind, ...r] : r));
    const terms = new Set();
    for (const row of rows)
      for (const token of libraryWords(row).split(" ")) terms.add(token);
    const file = "dist/indices/" + kind + "-rows-" + blocks.length + ".bin";
    writeFileSync(file, gzipSync(JSON.stringify(rows)));
    blocks.push({
      id,
      count: rows.length,
      words: [...terms].sort().join(" "),
      coverage: publicationCoverage(rows),
    });
    first = end;
  }
  writeFileSync(
    "dist/" + path,
    gzipSync(JSON.stringify({ format: "blocks-1", blocks })),
  );
}

writeFileSync("dist/search.html", readFileSync("dist/index.html"));
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name !== "sw.js")
  .map((entry) =>
    relative("dist", join(entry.parentPath, entry.name)).replaceAll("\\", "/"),
  )
  .sort();
const worker = readFileSync("worker.js", "utf8");
const hash = createHash("sha256").update(worker).update(JSON.stringify(files));
for (const file of files) hash.update(readFileSync("dist/" + file));
writeFileSync(
  "dist/sw.js",
  `const version = "${hash.digest("hex").slice(0, 16)}";
const files = ${JSON.stringify(files)};\n` + worker,
);
