// CC0 Wikidata labels. The compact snapshot is a fallback, never a reason
// to override an explicit disambiguation page or merge unrelated entities.
export const nameKey = (s) =>
  s
    .normalize("NFKC")
    .replace(
      /[ـ\u064B-\u065F\u0670\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g,
      "",
    )
    .replace(/[أإآ]/g, "ا")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export const usableName = (s) =>
  typeof s === "string" &&
  s.length <= 100 &&
  /\p{L}/u.test(s) &&
  !/[|،,\n<>\u202A-\u202E\u2066-\u2069]/.test(s) &&
  !/^Q\d+$|https?:\/\//i.test(s);

export function topicIndex(records) {
  const index = new Map();
  for (const [id, names] of Object.entries(records)) {
    for (const forms of Object.values(names)) {
      for (const form of forms) {
        if (!usableName(form) || form.length < 2) continue;
        const key = nameKey(form);
        if (!index.has(key)) index.set(key, id);
        else if (index.get(key) !== id) index.set(key, null);
      }
    }
  }
  return (term) => {
    const key = nameKey(term);
    const id = index.get(key);
    if (id === null) return { ambiguous: true, labels: {} };
    if (!id) return;
    const labels = {},
      variants = {};
    for (const [code, [label, ...aliases]] of Object.entries(records[id])) {
      const unique = (s) => index.get(nameKey(s)) === id;
      if (unique(label)) labels[code] = label;
      const more = aliases.filter(unique);
      if (more.length) variants[code] = more;
    }
    return { entity: id, labels, variants, snapshot: true };
  };
}

let bundled;
export async function packagedTopic(term) {
  if (!bundled) {
    bundled = fetch("./indices/topic-names.bin", { credentials: "omit" })
      .then((r) => {
        if (!r.ok) throw Error("topic index");
        return new Response(
          r.body.pipeThrough(new DecompressionStream("gzip")),
        ).json();
      })
      .then(topicIndex)
      .catch(() => {
        bundled = undefined;
      });
  }
  return (await bundled)?.(term);
}

// Only literal names of this item are eligible. Predecessors, capital cities,
// related works, occupations and other linked entities are not synonyms.
export function nameStatements(item) {
  const claims = item.claims || {};
  const active = (prop) =>
    (claims[prop] || []).filter(
      (c) => c.rank !== "deprecated" && c.mainsnak?.datavalue,
    );
  const geonames = active("P1566")
    .map((c) => c.mainsnak.datavalue.value)
    .filter((v) => /^\d+$/.test(v));
  const historical = [],
    originals = [],
    official = [];
  for (const prop of [
    "P1477",
    "P1559",
    "P742",
    "P1705",
    "P1476",
    "P1448",
    "P2561",
  ]) {
    for (const c of active(prop)) {
      const val = c.mainsnak.datavalue.value;
      const text = typeof val === "string" ? val : val?.text;
      if (!usableName(text)) continue;
      const ended = c.qualifiers?.P582?.some((s) => {
        const date = s.datavalue?.value?.time;
        const match = date?.match(/^([+-]\d+)-/);
        return match && Number(match[1]) < new Date().getUTCFullYear();
      });
      if (ended) historical.push(text);
      else if (prop === "P1448" || prop === "P2561") official.push(text);
      else originals.push(text);
    }
  }
  return { geonames, historical, originals, official };
}
