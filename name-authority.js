// Search stays on the current origin. Citation links are returned to the
// reader and are never fetched as a side effect of typing or resolving names.
import { fold } from "./search-intent.js";

// Each row connects only directly attested names. A historical spelling
// does not imply that a people changed its official name. Lorimer, p.1304,
// distinguishes the section Shawāmis from this main division, and mentions
// a second section of the same name. Do not expand either into the division.
const archiveEntries = [
  {
    names: ["آل بوشامس", "آل بو شامس", "Al Bu Shamis", "Āl Bū Shāmis"],
    // Alternative word boundaries accepted on input only.
    keys: ["البوشامس", "البو شامس", "Albu Shamis"],
    historical: ["Āl Bū Shāmis"],
    source: "لوريمر، ص 1304 · الأرشيف الرقمي للخليج العربي، ص 82",
    links: [
      "https://archive.org/details/in.ernet.dli.2015.206964/page/n1378/mode/1up",
      "https://agda.ae/ar/archives/TNA/FO/464/36?page=82",
    ],
  },
];

const local = new Map();
for (const row of archiveEntries) {
  for (const name of [...row.names, ...(row.keys || [])]) {
    const key = fold(name);
    local.set(key, local.has(key) && local.get(key) !== row ? null : row);
  }
}

const partitions = 64;
const shards = new Map();
const wikidata = "Wikidata";

function partition(key) {
  let n = 0;
  for (const c of key) n = (n * 31 + c.codePointAt(0)) % partitions;
  return n;
}

async function load(part, signal) {
  signal?.throwIfAborted();
  if (shards.has(part)) return shards.get(part);
  const response = await fetch("./indices/name-authority/" + part + ".bin", {
    credentials: "omit",
    cache: "no-cache",
    signal: signal || AbortSignal.timeout(4000),
  });
  if (!response.ok) throw Error("Name authority unavailable");
  const data = await new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
  signal?.throwIfAborted();
  if (shards.size >= 12) shards.delete(shards.keys().next().value);
  shards.set(part, data);
  return data;
}

function collision(source) {
  return { aliases: [], historical: [], source, ambiguous: true };
}

export async function authorityFor(text, signal) {
  signal?.throwIfAborted();
  if (typeof text !== "string" || text.length > 120) return;
  const key = fold(text);
  if (key.length < 2 || !/\p{L}/u.test(key) || /^[a-z]{1,2}$/.test(key)) return;
  if (local.has(key)) {
    const entry = local.get(key);
    if (!entry) return collision("الأرشيف");
    const { names, historical, source, links } = entry;
    return {
      aliases: names.filter((n) => fold(n) !== key),
      historical: historical.filter((n) => fold(n) !== key),
      source,
      links: [...links],
    };
  }
  try {
    const keys = await load("names-" + partition(key), signal);
    if (!Object.hasOwn(keys, key)) return;
    const id = keys[key];
    if (!id) return collision(wikidata);
    const data = await load("items-" + (id % partitions), signal);
    if (!Object.hasOwn(data, id)) return;
    const [names, former] = data[id];
    if (!names.some((n) => fold(n) === key)) return;
    const aliases = names.filter((n) => fold(n) !== key).slice(0, 12);
    return {
      aliases,
      historical: former.filter((n) => aliases.includes(n)),
      entity: "Q" + id,
      source: wikidata,
      links: ["https://www.wikidata.org/wiki/Q" + id],
    };
  } catch {
    signal?.throwIfAborted();
  }
}
