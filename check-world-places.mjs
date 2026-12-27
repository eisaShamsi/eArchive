import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { worldPlaceById, worldPlaceFor } from "./world-places.js";

const directory = "./public/indices/world-places/";
const stats = JSON.parse(await readFile(directory + "about.json", "utf8"));
assert.ok(stats.countriesAndTerritories.length >= 249);
assert.ok(stats.arabicLabels > 20000);
assert.ok(stats.historicalNames > 5000);
assert.ok(stats.labelLanguages.includes("ar"));
const previous = globalThis.fetch;
const requests = [];
globalThis.fetch = async (url) => {
  assert.match(url, /^\.\/indices\/world-places\/(names|places)-\d+\.bin$/);
  requests.push(url);
  return new Response(await readFile("./public/" + url));
};
try {
  const bombay = await worldPlaceFor("بُومبَاي");
  assert.equal(requests.length, 2, "one lookup shard and one record shard");
  assert.equal(bombay.place, "1275339");
  assert.equal(bombay.labels.en, "Mumbai");
  assert.ok(bombay.historical.includes("Bombay"));
  assert.ok(bombay.aliases.includes("مومباي"));
  assert.ok(!bombay.aliases.includes("بومباي"));
  assert.equal((await worldPlaceFor("بومباي")).place, bombay.place);
  assert.equal(requests.length, 2, "reuse cached shards");
  for (const [query, cc, english] of [
    ["كلكتا", "IN", "Kolkata"],
    ["Constantinople", "TR", "Istanbul"],
    ["Stalingrad", "RU", "Volgograd"],
    ["نهر النيل", "EG", "Nile River"],
    ["京都", "JP", "Kyoto"],
    ["Cape Town", "ZA", "Cape Town"],
    ["الأرجنتين", "AR", "Argentina"],
    ["المكسيك", "MX", "Mexico"],
    ["أستراليا", "AU", "Australia"],
    ["French Polynesia", "PF", "French Polynesia"],
    ["Burma", "MM", "Myanmar"],
  ]) {
    const result = await worldPlaceFor(query);
    assert.equal(result?.country, cc, query);
    assert.equal(result.labels.en, english, query);
    assert.ok(!result.aliases.some((s) => /^[A-Za-z]{1,2}$/.test(s)), query);
  }
  const istanbul = await worldPlaceById("745044");
  assert.deepEqual(istanbul.historical.slice(0, 3), [
    "Byzantium",
    "Constantinople",
    "Stamboul",
  ]);
  const sriLanka = await worldPlaceFor("Ceylon");
  assert.equal(sriLanka.labels.en, "Sri Lanka");
  assert.ok((await worldPlaceById("1227603")).aliases.includes("Ceylon"));
  // Only GeoNames' explicit historical flag warrants the historical badge.
  assert.ok(!sriLanka.historical.includes("Ceylon"));
  // Homonyms across countries require independent evidence about the entity.
  for (const term of ["عمان", "London", "Paris", "xx---unlisted", "USA", "123"])
    assert.equal(await worldPlaceFor(term), undefined, term);
  assert.equal((await worldPlaceById("2643743")).country, "GB");
  assert.equal((await worldPlaceById("6058560")).country, "CA");
  assert.equal(await worldPlaceById("../"), undefined);
  await assert.rejects(worldPlaceFor("Paris", "ar", AbortSignal.abort()), {
    name: "AbortError",
  });

  globalThis.fetch = async () => new Response("", { status: 503 });
  assert.equal(await worldPlaceFor("example nowhere"), undefined);
  console.log(
    "GeoNames lookup, ambiguity, lazy loading, abort and source failure checks passed",
  );
} finally {
  globalThis.fetch = previous;
}
