// These are leads for source criticism. Sharing a file or a passage does not
// establish who copied whom, or which account of the event is accurate.
const digits = (s) =>
  String(s ?? "").replace(/[٠-٩۰-۹]/g, (d) => d.charCodeAt(0) & 15);

const month =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const day = "(?:0?[1-9]|[12]\\d|3[01])";
const year = "([1-9]\\d{3})";
const endpoint = new RegExp(
  `^(?:(?:${day} )?${month} |${month} ${day},? )?${year}(?: ${month}(?: ${day})?)?(?: *(?:CE|AD|م))?$`,
  "i",
);

// Only parse the catalogue date. Never substitute a year found in a title,
// identifier or quotation. Omit approximate, mixed-calendar or disputed dates.
function period(item) {
  if (item.mismatch) return;
  const value = digits(item.year).trim().replace(/\s+/g, " ");
  if (!value || value.length > 80) return;
  const iso = value.match(
    /^([1-9]\d{3})-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/,
  );
  const ends = iso
    ? [Number(iso[1])]
    : value.split(/ *[-–—] */).map((s) => Number(s.match(endpoint)?.[1]));
  const [from, to = from] = ends;
  if (ends.length <= 2 && from <= to) return { id: item.id, from, to };
}

function fileKey(value) {
  const s = digits(value).trim().toUpperCase();
  // Keep the whole piece number. Only strip an explicit folio, never a
  // hierarchical component such as the final /3 in IOR/L/PS/20/C91/3.
  const ior = s.match(
    /^(IOR(?:\/[A-Z\d().-]+){2,10}\/\d+[A-Z]?(?:\(\d+\))?)(?:,?\s+FF?\.?\s*\d+[A-Z]?(?:-\d+[A-Z]?)?)?$/,
  );
  if (ior) return ior[1];
  const tna = s.match(
    /^(?:TNA[-/ ])?(FO|FCO|CO|WO|CAB|PREM|AIR|ADM)[-/ ](\d+)[-/](\d+[A-Z]?)$/,
  );
  if (tna) return tna.slice(1).join("/");
}

// evidenceFor keeps one hit per work. A catalogue copy can carry the
// only shelf mark or DOI, even if a different copy won on text quality.
function* referenceKeys(item) {
  for (const record of [item, ...(item.copies || [])]) {
    for (const field of [
      record.reference,
      record.author,
      record.id,
      ...(record.ids || []),
    ]) {
      const value = digits(field).trim();
      const doi = value.match(
        /^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/[^\s?#]+)$/i,
      );
      const key = doi
        ? "doi:" + doi[1].toLowerCase()
        : fileKey(value.replace(/^tna:/i, ""));
      if (key) yield key;
    }
  }
}

// The source may be missing from the results. Require a local attribution
// cue plus a complete identifier in each witness, never a bibliography alone.
const attribution =
  /(?:\b(?:quoted from|citing|source|according to|adapted from|based on|d['’]après|selon|extrait de|fuente|según|citado en|fonte|segundo|quelle|laut)\b|来源|來源|引自|根据|出典|источник|согласно|نقلا? عن|بحسب|استنادا? إلى|وفقا? ل|المصدر|ورد في|منبع|स्रोत)/giu;
// Sticky match: don't skip intervening clauses, words or other references.
const citedId =
  /\s*(?::\s*)?(?:[(\[]\s*)?(?:(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[\w.()/-]+)|(IOR(?:\/[A-Z\d().-]+){3,11}|(?:TNA[-/ ])?(?:FO|FCO|CO|WO|CAB|PREM|AIR|ADM)[-/ ]\d+[-/]\d+[A-Z]?))(?=$|[\s,،;؛。、\])]|[.](?:\s|$))/iuy;
function citations(text, join, witness) {
  const clean = digits(text.normalize("NFKC")).replace(/[ـ\u064b-\u065f]/g, "");
  for (const cue of clean.matchAll(attribution)) {
    const before = clean.slice(Math.max(0, cue.index - 24), cue.index);
    if (/(?:\b(?:not|no|non|pas|nicht)|ليس|لم|لا|غير|не)\s+$/iu.test(before))
      continue;
    citedId.lastIndex = cue.index + cue[0].length;
    const match = citedId.exec(clean);
    if (!match) continue;
    let id = (match[1] || match[2]).replace(/\.$/, "");
    if (id.endsWith(")") && !id.includes("(")) id = id.slice(0, -1);
    const key = match[1] ? "doi:" + id.toLowerCase() : fileKey(id);
    if (key) join(key, "citation", witness);
  }
}

const words = (s) =>
  digits(s)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .match(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}])+/gu) || [];
const boilerplate =
  /\b(?:all rights reserved|public domain|creative commons|digitized by|terms of use|copyright|downloaded from|for more information)\b|جميع الحقوق محفوظة|版权所有|保留所有权利|todos los derechos reservados|tous droits réservés/iu;

function safeLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {
    /* Only link to an identifiable source. */
  }
}

// Accept a single substituted, dropped or inserted character in a long
// word. Changes to digits, omitted words or reordered clauses fail.
function oneTypo(a, b) {
  if (a.length > b.length) [a, b] = [b, a];
  if (a.length < 4 || b.length - a.length > 1 || !/^\p{L}+$/u.test(a + b))
    return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1);
}

function nearCopy(a, b) {
  let errors = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (++errors > 2 || !oneTypo(a[i], b[i])) return false;
  }
  return errors > 0;
}

// Index three disjoint anchors. With at most two errors at least one
// survives. Bound candidates even for a catalogue full of repeated headers.
function similarPassages(index, tokens, witness, connect) {
  const n = tokens.length;
  const seen = new Set();
  for (const start of [0, Math.floor(n / 2) - 2, n - 5]) {
    const key = [n, start, ...tokens.slice(start, start + 5)].join(" ");
    const candidates = index.get(key) || [];
    for (const previous of candidates) {
      if (previous.witness.id === witness.id || seen.has(previous.tokens))
        continue;
      seen.add(previous.tokens);
      if (nearCopy(tokens, previous.tokens)) {
        connect(previous.witness.id, witness.id, {
          reason: "similar",
          sample: [previous.witness, witness],
        });
      }
    }
    if (candidates.length < 3 && index.size < 15000) {
      candidates.push({ tokens, witness });
      index.set(key, candidates);
    }
  }
}

function comparePassage(item, passage, join, anchors, connect) {
  if (passage.indexOnly || passage.weight !== 3) return;
  const text = String(passage.text || "").slice(0, 2000);
  if (!text) return;
  const witness = {
    id: item.id,
    url: safeLink(passage.url) || safeLink(item.url),
    page: passage.page,
    source: item.reference || item.author || item.title,
    title: item.title,
    text,
  };
  citations(text, join, witness);
  if (boilerplate.test(text)) return;
  // Exact contiguous windows survive clipping at either end. Require enough
  // detail outside of the matched name so a long query cannot link its hits.
  const tokens = words(text).slice(0, 128);
  const subject = new Set(words(String(passage.term || "").slice(0, 2000)));
  // Han script is tokenized by character; require a longer run of glyphs.
  const han = tokens.filter((t) => /\p{Script=Han}/u.test(t)).length >= 24;
  const width = han ? 24 : 11;
  const details = new Set(
    tokens.filter(
      (t) =>
        !subject.has(t) &&
        (han
          ? /\p{Script=Han}/u.test(t)
          : t.length >= 3 &&
            !/^(?:the|and|with|for|from|that|has|this|its|was|are|كان|منه|ذلك|هذه|هذا|التي|الذي)$/.test(
              t,
            )),
    ),
  );
  if (details.size < (han ? 15 : 5)) return;
  for (let i = 0; i + width <= tokens.length; i++) {
    const window = tokens.slice(i, i + width);
    const phrase = window.join(" ");
    if (phrase.length < 45) continue;
    if (new Set(window.filter((t) => details.has(t))).size >= (han ? 15 : 5))
      join(phrase, "text", witness);
  }
  if (
    !han &&
    tokens.length >= 20 &&
    details.size >= 9 &&
    tokens.join(" ").length >= 90
  )
    similarPassages(anchors, tokens, witness, connect);
}

export function sourceLineage(items) {
  const chronology = [];
  const owners = new Map(),
    phrases = new Map(),
    cited = new Map(),
    anchors = new Map(),
    parent = new Map(),
    reasons = new Map(),
    connections = [];
  function root(id) {
    while (parent.get(id) !== id) {
      parent.set(id, parent.get(parent.get(id)));
      id = parent.get(id);
    }
    return id;
  }
  function connect(a, b, example) {
    const left = root(a),
      right = root(b);
    if (left === right) return;
    parent.set(right, left);
    reasons.set(left, example);
    // Keep one verifiable link per merge, even if the two ends of the
    // resulting group have no overlap with one another.
    connections.push({ a, b, ...example });
  }

  for (const item of items) {
    parent.set(item.id, item.id);
    const date = period(item);
    if (date) chronology.push(date);
    for (const key of referenceKeys(item)) {
      if (owners.has(key))
        connect(owners.get(key), item.id, {
          reason: "reference",
          reference: key,
        });
      else owners.set(key, item.id);
    }
  }
  for (const item of items) {
    function join(key, reason, witness) {
      if (reason === "citation") {
        if (owners.has(key))
          connect(owners.get(key), item.id, {
            reason,
            reference: key,
            citedBy: witness,
          });
        else if (cited.has(key)) {
          const previous = cited.get(key);
          connect(previous.id, item.id, {
            reason,
            reference: key,
            sample: [previous, witness],
          });
        } else if (cited.size < 10000) cited.set(key, witness);
        return;
      }
      const previous = phrases.get(key);
      // Cap memory on large catalogues even when every window is unique.
      if (!previous) {
        if (phrases.size < 50000) phrases.set(key, witness);
      } else if (previous.id !== item.id)
        connect(previous.id, item.id, { reason, sample: [previous, witness] });
    }
    let remaining = 8;
    for (const copy of [item, ...(item.copies || []).slice(0, remaining - 1)]) {
      if (!remaining) break;
      const owner = copy === item ? item : { ...copy, id: item.id };
      comparePassage(owner, copy, join, anchors, connect);
      remaining--;
      for (const passage of (copy.otherExcerpts || []).slice(0, remaining)) {
        comparePassage(owner, passage, join, anchors, connect);
        remaining--;
      }
    }
  }

  const groups = new Map();
  for (const id of parent.keys()) {
    const key = root(id);
    if (!reasons.has(key)) continue;
    if (!groups.has(key)) groups.set(key, { ids: [], ...reasons.get(key) });
    groups.get(key).ids.push(id);
  }
  for (const edge of connections) {
    const group = groups.get(root(edge.a));
    if (group.ids.length > 2) (group.connections ??= []).push(edge);
  }
  chronology.sort((a, b) => a.from - b.from || a.to - b.to);
  return { groups: [...groups.values()], chronology };
}
