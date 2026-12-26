import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { federatedSearch } from "./federation.js";
import { supports } from "./research.js";
global.fetch = async (url) =>
  new Response(
    await readFile(
      url.endsWith("/ebooks.bin")
        ? "public/indices/ebooks.bin"
        : "public/indices/international.bin",
    ),
  );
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

const books = await lookup("ebook", "Pride and Prejudice");
assert.ok(
  books.some(
    (b) =>
      b.url === "https://www.gutenberg.org/ebooks/1342" &&
      b.format === "ebook" &&
      !b.year &&
      b.summary.includes("الرقمية"),
  ),
);
const news = await lookup("newspaper", "minbao");
assert.ok(news.length && news.every((b) => b.format === "newspaper"));
console.log(books[0].url, news[0].url);
for (const [scope, query, key] of [
  ["government", "Constituent Assembly of Pakistan Debates", "CAPD_I_1"],
  ["magazine", "Philippine Journal of Science", "pjs00317683index1971to1975"],
  [
    "report",
    "Translations on Near East and North Africa 1806",
    "jprs-report_jprs-71287",
  ],
]) {
  const records = await lookup(scope, query);
  assert.ok(
    records.some(
      (r) =>
        r.format === scope && r.url === "https://archive.org/details/" + key,
    ),
    key,
  );
}
