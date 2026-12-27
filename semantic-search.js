// Train once, score locally. Semantic similarity is never proof that an
// expression occurs on a page. Keep candidates out of the citation index.
import concepts from "./semantic-concepts.json" with { type: "json" };
import { fold } from "./catalogue-text.js";
import { bucket, inScope } from "./pilot-search.js";

const DIM = 80,
  SHARDS = 128,
  BLOCK = 4096;
const cache = new Map();
export const focuses = Object.entries(concepts).map(([key, [label]]) => [
  key,
  label,
]);

function unpack(data, size) {
  const raw = atob(data);
  if (raw.length !== size) throw Error("Vector size mismatch");
  return Int8Array.from(raw, (c) => c.charCodeAt(0));
}

async function load(info, name, signal) {
  signal?.throwIfAborted();
  const key = info.version + "/" + name;
  if (cache.has(key)) return cache.get(key);
  const r = await fetch("./indices/semantic/" + name + ".bin", {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!r.ok) throw Error("Unavailable semantic index");
  const data = await new Response(
    r.body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
  signal?.throwIfAborted();
  if (data.version !== info.version || data.dim !== DIM)
    throw Error("Stale semantic index");
  if (cache.size >= 36) cache.delete(cache.keys().next().value);
  cache.set(key, data);
  return data;
}

async function context(info, focus, signal) {
  if (!Object.hasOwn(concepts, focus)) return;
  const { scores, cues } = await load(info, focus, signal);
  return { scores: unpack(scores, info.pages), cues };
}

// Re-rank verified matches with intent predictions and a separate, stronger
// boost for directly observed context. Never discard a match on model failure.
export async function rankByIntent(hits, focus, info, signal) {
  signal?.throwIfAborted();
  if (!hits.length || !Object.hasOwn(concepts, focus)) return hits;
  const { scores, cues } = await context(info, focus, signal);
  const ranked = hits.map((hit) => {
    const words = cues[hit.id] || [];
    const prediction = scores[hit.id] / 127;
    const boost = 1 + 0.22 * prediction + 0.19 * Math.min(4, words.length);
    return { ...hit, score: hit.score * boost, context: words };
  });
  return ranked.sort((a, b) => b.score - a.score || a.id - b.id);
}

// The separately sourced archive supplement has phrase offsets and short
// excerpts, but no trained vectors. Use only words in a visible excerpt.
export function rankExcerpts(hits, focus) {
  if (!Object.hasOwn(concepts, focus)) return hits;
  const vocabulary = new Set(fold(concepts[focus][1]).split(" "));
  return hits
    .map((hit) => {
      const words = new Set(fold(hit.excerpt || "").split(" "));
      const context = [...words].filter((w) => vocabulary.has(w)).slice(0, 4);
      return { ...hit, context };
    })
    .sort((a, b) => b.context.length - a.context.length);
}

async function pooled(keys, visit, signal) {
  let i = 0;
  async function next() {
    while (i < keys.length) {
      signal?.throwIfAborted();
      await visit(keys[i++]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(keys.length, 5) }, next));
}

// Project each complete spelling independently. Missing terms must not
// collapse an unknown name to just its title, prefix or a common surname.
async function project(groups, info, signal) {
  const queries = groups.map((g) =>
    [g.term, ...(g.aliases || [])].map((label) => [
      ...new Set(fold(label).split(" ").filter(Boolean)),
    ]),
  );
  const needed = new Map();
  for (const word of queries.flat(2)) {
    const n = bucket(word, SHARDS);
    if (!needed.has(n)) needed.set(n, new Set());
    needed.get(n).add(word);
  }
  const words = new Map();
  await pooled(
    [...needed.keys()],
    async (n) => {
      const { terms } = await load(info, "t" + n, signal);
      for (const word of needed.get(n))
        if (Object.hasOwn(terms, word)) words.set(word, terms[word]);
    },
    signal,
  );
  return queries.map((choices) => {
    const out = [];
    for (const tokens of choices) {
      if (!tokens.length || !tokens.every((t) => words.has(t))) continue;
      const sum = new Float32Array(DIM);
      for (const token of tokens) {
        const [weight, encoded] = words.get(token);
        const v = unpack(encoded, DIM);
        for (let j = 0; j < DIM; j++) sum[j] += weight * v[j];
      }
      const norm = Math.hypot(...sum);
      if (norm)
        out.push({
          vector: sum.map((v) => v / norm),
          rarity: Math.max(...tokens.map((t) => words.get(t)[0])),
        });
    }
    // Downweight translations with far less training support. Very rare
    // spellings can resemble an entire language rather than the subject.
    const base = Math.min(...out.map((v) => v.rarity));
    return out.map(({ vector, rarity }) => {
      // Inverse participation ratio estimates how many independent latent
      // dimensions contribute. Softly discount a single dominant factor.
      const factors = 1 / vector.reduce((s, x) => s + x ** 4, 0);
      const support = Math.exp(-0.18 * (rarity - base));
      const weight = support * Math.min(1, factors / 9) ** 0.22;
      return vector.map((v) => v * weight);
    });
  });
}

function bestCosine(vectors, row, offset, norm) {
  let best = 0;
  for (const v of vectors) {
    let dot = 0;
    for (let k = 0; k < DIM; k++) dot += v[k] * row[offset + k];
    best = Math.max(best, dot / norm);
  }
  return best;
}

export async function explore(plan, hits, info, positions, signal) {
  signal?.throwIfAborted();
  const queries = await project(plan.groups, info, signal);
  if (!queries.length || queries.some((v) => !v.length))
    return { unknown: true, items: [] };
  const focus = await context(info, plan.focus, signal);
  const matches = new Set(hits.map((h) => h.id));
  const blocks = new Map();
  for (const volume of info.volumes) {
    if (!inScope(volume, plan)) continue;
    for (let id = volume.base; id < volume.base + volume.count; id++) {
      if (matches.has(id)) continue;
      const n = Math.floor(id / BLOCK);
      if (!blocks.has(n)) blocks.set(n, []);
      blocks.get(n).push({ id, volume });
    }
  }
  const best = new Map();
  await pooled(
    [...blocks.keys()],
    async (n) => {
      const data = await load(info, "p" + n, signal);
      const matrix = unpack(
        data.vectors,
        Math.min(BLOCK, info.pages - n * BLOCK) * DIM,
      );
      for (const { id, volume } of blocks.get(n)) {
        const offset = (id % BLOCK) * DIM;
        let norm = 0;
        for (let k = offset; k < offset + DIM; k++) norm += matrix[k] ** 2;
        if (!norm) continue;
        const scores = queries.map((v) =>
          bestCosine(v, matrix, offset, Math.sqrt(norm)),
        );
        const similarity = Math.min(...scores);
        if (similarity < 0.48) continue;
        const score =
          similarity + (focus ? (0.08 * focus.scores[id]) / 127 : 0);
        const old = best.get(volume.id);
        if (old && (old.score > score || (old.score === score && old.id < id)))
          continue;
        const pos = positions[id];
        if (!Number.isSafeInteger(pos) || pos < 0) throw Error("Invalid image");
        best.set(volume.id, {
          id,
          volume,
          page: pos + 1,
          score,
          url: volume.url + "/page/n" + pos + "/mode/1up",
        });
      }
    },
    signal,
  );
  signal?.throwIfAborted();
  return {
    items: [...best.values()]
      .sort((a, b) => b.score - a.score || a.id - b.id)
      .slice(0, 6),
  };
}
