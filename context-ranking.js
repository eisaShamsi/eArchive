// Intent can reorder already-qualified evidence. It cannot create a hit,
// make two different fields into a passage, or prove a causal relationship.
import concepts from "./semantic-concepts.json" with { type: "json" };
import { fold } from "./search-intent.js";

const clitic = /^[وبفل](?=[ء-ي]{2})/u;
const prefix = (word) => word.replace(clitic, "");
export function cueVocabulary(focus) {
  if (!Object.hasOwn(concepts, focus)) return new Map();
  const words = new Map();
  for (const term of concepts[focus][1].split(/\s+/)) {
    const key = fold(term);
    if (!key) continue;
    const canonical = key.replace(/^ال(?=[ء-ي]{3})/u, "");
    words.set(key, canonical);
    if (/^[ء-ي]{3}/u.test(key)) {
      const base = canonical;
      for (const p of ["", "ال", "و", "وال", "ف", "فال", "ب", "بال", "لل"])
        if (!words.has(p + base)) words.set(p + base, canonical);
    }
  }
  return words;
}

// Suppress words contributed by the question itself, including all
// translations. Repetition and Arabic proclitics count only once.
export function cueFilter(focus, names) {
  if (!Object.hasOwn(concepts, focus)) return;
  const words = cueVocabulary(focus);
  const excluded = new Set(
    fold(names.join(" "))
      .split(" ")
      .map((t) => words.get(t)),
  );
  return (token) => {
    const key = words.get(token);
    return key && !excluded.has(key) ? key : undefined;
  };
}

function locations(tokens, forms) {
  const hits = [];
  for (let i = 0; i < tokens.length; i++) {
    const first = tokens[i];
    for (const form of forms) {
      if (form[0] !== first && form[0] !== prefix(first)) continue;
      if (form.every((word, j) => !j || word === tokens[i + j])) {
        hits.push([i, i + form.length - 1]);
        break;
      }
    }
  }
  return hits;
}

function contextIn(text, groups, cue, field, weight) {
  const original = String(text).match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const tokens = original.map(fold);
  const anchors = groups.map((g) => locations(tokens, g));
  if (anchors.some((a) => !a.length)) return;
  const found = new Map();
  // For each cue, require a complete form of each topic in the same
  // neighbourhood. Advance pointers monotonically even in long transcripts.
  const pointers = anchors.map(() => 0);
  for (let i = 0; i < tokens.length; i++) {
    const key = cue(tokens[i]);
    if (!key) continue;
    let distance = 0;
    for (const [g, hits] of anchors.entries()) {
      const gap = ([a, b]) => Math.max(a - i, i - b, 0);
      let k = pointers[g];
      while (k + 1 < hits.length && gap(hits[k + 1]) <= gap(hits[k])) k++;
      pointers[g] = k;
      distance = Math.max(distance, gap(hits[k]));
    }
    if (distance > 24 || found.get(key)?.distance <= distance) continue;
    // One occurrence of "food security" cannot represent both that
    // phrase and the other subject "security" in a comparison.
    if (anchors.length === 2) {
      const [a, b] = anchors[0][pointers[0]],
        [c, d] = anchors[1][pointers[1]];
      if (a <= d && c <= b) continue;
    }
    found.set(key, { distance, term: original[i] });
  }
  const matches = [...found.values()]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3);
  if (!matches.length) return;
  return {
    weight:
      weight * (matches[0].distance <= 8 ? 1 : 0.65) +
      0.12 * (matches.length - 1),
    note:
      "سياق السؤال في " + field + " · " + matches.map((m) => m.term).join("، "),
  };
}

export function contextRanker(info) {
  if (
    !info ||
    info.exact ||
    info.manual ||
    !Object.hasOwn(concepts, info.questionFocus)
  )
    return;
  const names = [[info.subject, ...info.aliases]];
  if (info.focus.length) names.push(info.focus);
  const cue = cueFilter(info.questionFocus, names.flat());
  const groups = names.map((names) =>
    names
      .map((name) => fold(name).split(" "))
      .sort((a, b) => b.length - a.length),
  );
  return (book) => {
    if (book.pageContext?.focus === info.questionFocus) {
      const terms = book.pageContext.words
        .filter((t) => cue(fold(t)))
        .slice(0, 3);
      if (terms.length)
        return {
          weight: 0.5 + 0.1 * terms.length,
          note: "في النص المفهرس · " + terms.join("، "),
        };
    }
    const fields = [
      [book.excerpt, "المقتطف", 0.88],
      // Skip boilerplate such as the OCR warning and the volume title
      // repeated above every page of a scan.
      ...(!book.fullTextQuery
        ? [
            [book.title, "العنوان", 1],
            [book.alternate, "العنوان البديل", 0.96],
            [book.summary, "الملخص", 0.82],
          ]
        : []),
    ];
    let best;
    for (const [text, label, weight] of fields) {
      if (!text) continue;
      const hit = contextIn(text, groups, cue, label, weight);
      if (hit && (!best || hit.weight > best.weight)) best = hit;
    }
    return best;
  };
}

// Award a volume's title match to its strongest page once. A second scan
// can still earn credit from its own text. Preserve explicit format penalties.
export function rankResults(list, info, baseRank, typed = false) {
  const context = contextRanker(info);
  const representatives = new Map();
  const rows = list.map((book) => {
    const base = baseRank(book),
      hit = context?.(book);
    const scan =
      context && book.scanVolume && !typed && base > 0 && Number.isFinite(base);
    const row = {
      book,
      note: hit?.note,
      score: (scan ? 2 : base) - (hit?.weight || 0),
    };
    if (scan && base === 1) {
      const prior = representatives.get(book.scanVolume);
      if (!prior || row.score < prior.score)
        representatives.set(book.scanVolume, row);
    }
    // Only an exact title can attain zero.
    row.score = base === 0 ? 0 : Math.max(0.1, row.score);
    return row;
  });
  for (const row of representatives.values()) row.score -= 1;
  return rows.sort((a, b) => a.score - b.score);
}
