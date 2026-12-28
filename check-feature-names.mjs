import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { analyze } from "./pilot-intent.js";
import { discover } from "./discovery.js";
import { comparisonSubject } from "./comparison-subject.js";
import { worldPlaceFor } from "./world-places.js";
import { fold } from "./search-intent.js";
import { createPilot, byVolume, volumeRows } from "./pilot-search.js";
import { gulfSupplement } from "./pilot-gulf.js";
import { evidenceFor } from "./cross-evidence.js";
import { historicalComparison } from "./historical-comparison.js";

const base = new URL("./public/", import.meta.url);
const read = (name) => readFile(new URL(name, base));
const unpack = async (path) => JSON.parse(gunzipSync(await read(path)));
const network = globalThis.fetch;
const requests = [];
globalThis.fetch = async (path, options) => {
  requests.push(String(path));
  options?.signal?.throwIfAborted();
  assert.match(path, /^\.\/indices\/[a-z0-9./-]+$/i);
  return new Response(await read(path));
};
try {
  // A label is never inferred from romanization or mere co-occurrence.
  // Confirm the reviewed spelling against the same bilingual archive title.
  const catalogue = await unpack("indices/agda.bin");
  assert.ok(
    catalogue.some(
      (row) =>
        fold(row[2] || "") === "خور العديد" &&
        fold(row[3] || "") === "khor al odaid",
    ),
  );
  for (const [a, b, id] of [
    ["خور العديد", "Khor al Odaid", "290620"],
    ["جبال الجدع", "Jibal al Jad", "10632576"],
    ["Mont Hereford", "Mount Hereford", "6077056"],
    ["mont Lidgbird", "Mount Lidgbird", "2160256"],
    ["Río Zaña", "Zaña River", "3692666"],
    ["Ōoka Gawa", "Ōoka River", "1853954"],
    ["pic Formosa", "Peak Formosa", "1003965"],
  ]) {
    for (const [term, alias] of [
      [a, b],
      [b, a],
    ]) {
      const geo = await worldPlaceFor(term);
      assert.equal(geo?.place, id, term);
      assert.ok(geo.aliases.map(fold).includes(fold(alias)), term);
      assert.deepEqual(geo.historical, []);
    }
  }
  const pilot = createPilot();
  async function results(term) {
    const plan = await analyze(term);
    assert.equal(plan.groups.length, 1);
    const group = plan.groups[0];
    const [pages, gulf] = await Promise.all([
      pilot.search(plan),
      gulfSupplement({ ...plan, supplement: true }),
    ]);
    const volumes = byVolume([...pages, ...gulf.hits]);
    const subject = comparisonSubject(group);
    const evidence = evidenceFor(volumeRows(volumes), subject.terms);
    return {
      group,
      volumes,
      subject,
      evidence,
      ids: volumes.map(({ volume }) => volume.id).sort(),
      pageKeys: volumes
        .flatMap(({ volume, pages }) =>
          pages.map((p) => volume.id + "@" + p.page),
        )
        .sort(),
    };
  }
  const ar = await results("خور العديد");
  const en = await results("Khor al Odaid");
  const verbatim = await results('"خور العديد"');
  assert.deepEqual(ar.ids, en.ids);
  assert.deepEqual(ar.pageKeys, en.pageKeys);
  for (const result of [ar, en]) {
    const { group, volumes, subject, evidence } = result;
    assert.equal(group.place, "290620");
    assert.equal(subject.basis, "authority");
    assert.ok(subject.linkedTerms.map(fold).includes("khor al odaid"));
    assert.ok(subject.linkedTerms.map(fold).includes("خور العديد"));
    assert.ok(result.ids.includes("FO 464/36"));
    assert.equal(
      volumes.filter((v) => v.volume.author === "Lorimer J. G.").length,
      3,
    );
    assert.equal(evidence.items.length, volumes.length);
    assert.ok(historicalComparison(evidence.items).origins.shared.size >= 3);
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
    const general = await discover(
      group.term,
      "",
      new AbortController().signal,
    );
    delete navigator.onLine;
    assert.equal(general.place, group.place);
    assert.deepEqual(
      general.aliases.map(fold).sort(),
      group.aliases.map(fold).sort(),
    );
  }
  assert.deepEqual(verbatim.group.aliases, []);
  assert.ok(
    verbatim.ids.length < ar.ids.length && verbatim.ids.includes("FO 464/36"),
  );
  for (const term of ["العديد", "Odaid", "Al Udeid", "عمان"]) {
    assert.notEqual((await worldPlaceFor(term))?.place, "290620");
    assert.equal(
      (await analyze(term)).groups.some((g) => g.place === "290620"),
      false,
    );
  }
  assert.ok(requests.every((p) => p.startsWith("./indices/")));
  console.log(
    "Odaid, verified local-only bilingual retrieval",
    ar.ids.length,
    "volumes and files,",
    ar.pageKeys.length,
    "pages. Quoted",
    verbatim.ids.length,
    "file(s).",
  );
} finally {
  globalThis.fetch = network;
}
