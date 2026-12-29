import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

const revision = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i;

function getCommit() {
  const ci = [
    process.env.CLOUDFLARE_WORKERS_BUILD_COMMIT_HASH,
    process.env.CF_PAGES_COMMIT_SHA,
    process.env.GITHUB_SHA,
  ].find((value) => revision.test(value));
  if (ci) return ci.toLowerCase();
  try {
    const git = (...args) =>
      execFileSync("git", args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    // A local build with uncommitted edits cannot be identified by HEAD.
    if (git("status", "--porcelain")) return null;
    const hash = git("rev-parse", "HEAD");
    return revision.test(hash) ? hash.toLowerCase() : null;
  } catch {
    return null;
  }
}

export default function config() {
  const { version } = JSON.parse(
    readFileSync(new URL("./package.json", import.meta.url), "utf8"),
  );
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version))
    throw Error("Invalid package version");
  const commit = getCommit();
  const builtAt = new Date().toISOString();
  const build = commit?.slice(0, 10) ?? builtAt.replace(/[-:.]/g, "");
  const snapshot = JSON.stringify({ version, commit, build, builtAt });
  return {
    base: "./",
    define: { __EARCHIVE_BUILD__: snapshot },
    plugins: [
      {
        name: "earchive-version",
        apply: "build",
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "version.json",
            source: snapshot + "\n",
          });
        },
      },
      {
        name: "earchive-pdf-support",
        apply: "build",
        generateBundle() {
          // Only the reader and decoders are shipped, never the PDF scripting engine.
          const base = new URL("./node_modules/pdfjs-dist/", import.meta.url);
          const files = ["LICENSE", "build/pdf.worker.min.mjs"];
          for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
            for (const name of readdirSync(new URL(dir + "/", base))) {
              if (!/quickjs/i.test(name)) files.push(dir + "/" + name);
            }
          }
          for (const file of files) {
            this.emitFile({
              type: "asset",
              fileName: "pdf-support/" + file,
              source: readFileSync(new URL(file, base)),
            });
          }
        },
      },
      {
        name: "earchive-guides",
        apply: "build",
        generateBundle() {
          for (const lang of ["ar", "en"])
            for (const ext of ["pdf", "docx"]) {
              const file = `guide.${lang}.${ext}`;
              this.emitFile({
                type: "asset",
                fileName: "guides/" + file,
                source: readFileSync(
                  new URL("./docs/" + file, import.meta.url),
                ),
              });
            }
        },
      },
    ],
    build: {
      rolldownOptions: { input: ["index.html", "research.html", "word.html"] },
    },
  };
}
