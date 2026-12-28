import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import {
  byVolume,
  citation,
  createPilot,
  ris,
  volumeRows,
} from "./pilot-search.js";
import { evidenceFor } from "./cross-evidence.js";
import {
  historicalComparison,
  supportingGroups,
} from "./historical-comparison.js";
import { originReview } from "./origin-review.js";
import credits from "./pilot-credits.json" with { type: "json" };

const load = async (name) => {
  const file = await readFile("public/indices/pilot/" + name);
  return JSON.parse(name.endsWith(".bin") ? gunzipSync(file) : file);
};
const pilot = createPilot(load);
const { volumes } = await pilot.manifest();
const indexed = new Map(volumes.map((v) => [v.id, v]));
assert.equal(credits.source, "https://archive.org/advancedsearch.php");
let pages = 0;
for (const [id, fields] of Object.entries(credits.records)) {
  const v = indexed.get(id);
  assert.ok(v, id);
  assert.equal(v.url, "https://archive.org/details/" + id);
  assert.ok(fields.author || fields.publisher);
  for (const [key, value] of Object.entries(fields)) {
    assert.ok(["author", "publisher"].includes(key));
    assert.equal(typeof value, "string");
    assert.doesNotMatch(value, /[\r\n\x00-\x1F\u202a-\u202e]/u);
    assert.equal(v[key], value);
  }
  pages += v.count;
}
const query = "Khor al Odaid";
const results = byVolume(
  await pilot.search({ groups: [{ term: query, aliases: [] }] }),
);
const lorimer = results.filter((r) => r.volume.author === "Lorimer J. G.");
assert.equal(lorimer.length, 3);
const rows = volumeRows(lorimer);
const evidence = evidenceFor(rows, [query]);
const history = historicalComparison(evidence.items);
assert.equal(evidence.items.length, 3);
assert.equal(history.origins.shared.size, 3);
assert.equal(supportingGroups(evidence.items, history).count, 1);
assert.equal(history.origins.selected.size, 0);
assert.equal(history.findings.length, 0);
const first = lorimer[0].pages[0];
assert.match(citation(first), /Lorimer J\. G\./);
assert.match(ris(first), /AU  - Lorimer J\. G\.\r\n/);
const custom = {
  ...first,
  volume: {
    ...first.volume,
    author: "First Name | Second Name",
    publisher: "Press House",
  },
};
assert.match(
  ris(custom),
  /AU  - First Name\r\nAU  - Second Name\r\nPB  - Press House\r\n/,
);
const id = first.volume.id;
const alternate = createPilot(async () => ({
  version: "test",
  shards: 1,
  pages: 1,
  volumes: [
    { id, url: "https://archive.org/details/another", base: 0, count: 1 },
  ],
}));
assert.equal((await alternate.manifest()).volumes[0].author, undefined);
const names = [
  "Internet Archive",
  "نسخة رقمية · أرشيف الإنترنت",
  "Not Available",
  "Unknown",
  "FO 1016/918",
  "[s.n.]",
  "Smith, Jane, 1882-1938",
];
const provenance = originReview(
  names.map((author, i) => ({
    author,
    id: String(i),
    origin: "provider.test",
    weight: 3,
  })),
  [],
);
assert.equal(provenance.unknown, names.length - 1);
assert.equal(provenance.labels.get("6").name, names[6]);
console.log(
  Object.keys(credits.records).length,
  "credited volumes covering",
  pages,
  "pages. Three Lorimer volumes retain separate references and one author credit.",
);
