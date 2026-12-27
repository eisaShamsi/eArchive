import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { authorityFor } from "./name-authority.js";

const original = globalThis.fetch;
const files = [];
globalThis.fetch = async (url) => {
  files.push(url);
  assert.match(url, /^\.\/indices\/name-authority\/(names|items)-\d+\.bin$/);
  return new Response(await readFile("public/" + url));
};

try {
  for (const spelling of [
    "آل بوشامس",
    "آل بو شامس",
    "آل بُو شَامِس",
    "البوشامس",
  ]) {
    const entry = await authorityFor(spelling);
    assert.ok(entry.aliases.includes("Al Bu Shamis"));
    assert.ok(entry.historical.includes("Āl Bū Shāmis"));
    assert.ok(entry.links[0].includes("/n1378/"));
    assert.ok(entry.links[1].endsWith("page=82"));
    assert.ok(!entry.aliases.includes("الشوامس"));
  }
  for (const spelling of ["Al Bu Shamis", "Āl Bū Shāmis", "al-bu-shamis"]) {
    const entry = await authorityFor(spelling);
    assert.ok(entry.aliases.includes("آل بوشامس"));
    assert.ok(entry.aliases.includes("آل بو شامس"));
  }
  assert.equal(files.length, 0);
  for (const spelling of ["شامس", "الشوامس", "Shawamis", "Bani Shams"]) {
    assert.ok(!(await authorityFor(spelling))?.aliases.includes("آل بوشامس"));
  }

  for (const [query, id, expected] of [
    ["يثرب", "Q35484", "Medina"],
    ["شركة الهند الشرقية", "Q83164", "East India Company"],
    ["الثورة العربية الكبرى", "Q239060", "Arab Revolt"],
    ["وودرو ويلسون", "Q34296", "Woodrow Wilson"],
    ["تلوث الهواء", "Q131123", "air pollution"],
    ["French Revolutionary Wars", "Q207318", "حروب الثورة الفرنسية"],
    ["Mexican War of Independence", "Q68750", "حرب الاستقلال المكسيكية"],
    ["Walt Disney Productions", "Q7414", "The Walt Disney Company"],
  ]) {
    const entry = await authorityFor(query);
    assert.equal(entry?.entity, id, query);
    assert.ok(entry.aliases.includes(expected), query);
    assert.equal(entry.links[0], "https://www.wikidata.org/wiki/" + id);
  }
  assert.ok(
    (await authorityFor("المدينة المنورة")).historical.includes("يثرب"),
  );
  assert.ok((await authorityFor("eBay")).historical.includes("AuctionWeb"));
  assert.equal((await authorityFor("عمان")).ambiguous, true);
  assert.equal(await authorityFor("unlisted entity 23863619"), undefined);
  await assert.rejects(authorityFor("آل بوشامس", AbortSignal.abort()), {
    name: "AbortError",
  });
  assert.ok(
    files.every((file) =>
      /^\.\/indices\/name-authority\/(names|items)-\d+\.bin$/.test(file),
    ),
  );
  console.log(
    "Packaged multilingual names, history, homonyms and same-origin checks passed",
  );
} finally {
  globalThis.fetch = original;
}
