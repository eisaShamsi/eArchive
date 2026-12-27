import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import config from "./vite.config.js";
import { buildLabel } from "./build-info.js";

const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);
const workers = "0123456789abcdef".repeat(2) + "01234567";
const pages = "b".repeat(40);
const actions = "c".repeat(40);
const env = process.env;
try {
  for (const [cf, cfPages, expected] of [
    [workers, pages, workers],
    ["<invalid>", pages, pages],
    ["", "", actions],
  ]) {
    process.env = {
      ...env,
      CLOUDFLARE_WORKERS_BUILD_COMMIT_HASH: cf,
      CF_PAGES_COMMIT_SHA: cfPages,
      GITHUB_SHA: actions,
    };
    const { define, plugins } = config();
    const snapshot = JSON.parse(define.__EARCHIVE_BUILD__);
    const { builtAt } = snapshot;
    assert.equal(new Date(builtAt).toISOString(), builtAt);
    const build = expected.slice(0, 10);
    assert.deepEqual(snapshot, { version, build, commit: expected, builtAt });
    const output = [];
    plugins[0].generateBundle.call({ emitFile: (entry) => output.push(entry) });
    assert.equal(output.length, 1);
    assert.equal(output[0].fileName, "version.json");
    assert.deepEqual(JSON.parse(output[0].source), snapshot);
    globalThis.__EARCHIVE_BUILD__ = snapshot;
    assert.equal(
      buildLabel(),
      `الإصدار ${version} · البناء ${build} · ${builtAt} (UTC)`,
    );
  }
} finally {
  process.env = env;
  delete globalThis.__EARCHIVE_BUILD__;
}
console.log("Build and version labels agree");
