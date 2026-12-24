import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { relative, join } from "node:path";
import { createHash } from "node:crypto";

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
