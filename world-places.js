import { fold } from "./search-intent.js";

// Derived from GeoNames (CC BY 4.0). See index_world_places.py and the
// snapshot's indices/world-places/about.json for coverage and attribution.
const partitions = 128;
const cache = new Map();

function shard(key) {
  let n = 0;
  for (const c of key) n = (31 * n + c.codePointAt(0)) % partitions;
  return n;
}

async function load(file, signal) {
  signal?.throwIfAborted();
  if (cache.has(file)) return cache.get(file);
  const response = await fetch("./indices/world-places/" + file + ".bin", {
    credentials: "omit",
    cache: "no-cache",
    signal: signal || AbortSignal.timeout(4000),
  });
  if (!response.ok) throw Error("GeoNames shard unavailable");
  const data = await new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
  signal?.throwIfAborted();
  if (cache.size >= 12) cache.delete(cache.keys().next().value);
  cache.set(file, data);
  return data;
}

// Apply the same length check after punctuation and combining marks fold away.
function usable(key) {
  return key.length >= 2 && /\p{L}/u.test(key) && !/^[a-z]{1,2}$/.test(key);
}

function alternatives(place, row, preferred, key) {
  const [country, translations, former, local] = row;
  const labels = Object.fromEntries(
    Object.entries(translations).filter(([, name]) => usable(fold(name))),
  );
  const historical = former.filter((name) => usable(fold(name)));
  const unique = new Map();
  // Prefer current and former names to a long series of near-identical
  // translations. A former name is not a claim about modern boundaries.
  for (const term of [
    labels.en,
    labels.ar,
    labels[preferred],
    ...historical.slice(0, 3),
    ...local.slice(0, 3),
    ...Object.values(labels),
    ...historical,
    ...local,
  ]) {
    if (typeof term !== "string") continue;
    const normalized = fold(term);
    if (normalized !== key && usable(normalized) && !unique.has(normalized))
      unique.set(normalized, term);
  }
  return {
    place,
    country,
    labels,
    historical,
    aliases: [...unique.values()].slice(0, 12),
  };
}

// Wikidata's P1566 can disambiguate e.g. two different cities called London.
export async function worldPlaceById(id, preferred = "en", signal, key = "") {
  if (!/^[1-9]\d{0,9}$/.test(String(id))) return;
  try {
    const entries = await load("places-" + (Number(id) % partitions), signal);
    if (Object.hasOwn(entries, id))
      return alternatives(String(id), entries[id], preferred, key);
  } catch {
    signal?.throwIfAborted();
  }
}

export async function worldPlaceFor(term, preferred = "en", signal) {
  if (!term || term.length > 120) return;
  const key = fold(term);
  if (!usable(key)) return;
  try {
    const names = await load("names-" + shard(key), signal);
    if (Object.hasOwn(names, key))
      return await worldPlaceById(names[key], preferred, signal, key);
  } catch {
    signal?.throwIfAborted();
  }
}
