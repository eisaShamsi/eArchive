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

// Require direct attribution and a matching identifier in this result set.
// A list of bibliographic references or an author's name alone is insufficient.
const attribution =
  /(?:\b(?:quoted from|citing|source|according to|d['’]après|según)|来源|نقل[اً]{0,2} عن|المصدر|ورد في)\s*[:：]?\s*(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[\w.()/-]+|IOR(?:\/[A-Z\d().-]+){3,11}|(?:TNA[-/ ])?(?:FO|FCO|CO|WO|CAB|PREM|AIR|ADM)[-/ ]\d+[-/]\d+[A-Z]?)(?![\w/])/giu;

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

function comparePassage(item, passage, join) {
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
  for (const [, raw] of digits(text).matchAll(attribution)) {
    const id = raw.replace(/\.$/, "");
    const key = id.startsWith("10.") ? "doi:" + id.toLowerCase() : fileKey(id);
    if (key) join(key, "citation", witness);
  }
  if (boilerplate.test(text)) return;
  // Exact contiguous windows survive clipping at either end. Require enough
  // detail outside of the matched name so a long query cannot link its hits.
  const tokens = words(text).slice(0, 128);
  const subject = new Set(words(passage.term));
  // Han script is tokenized by character; require a longer run of glyphs.
  const han = tokens.filter((t) => /\p{Script=Han}/u.test(t)).length >= 24;
  const width = han ? 24 : 11;
  for (let i = 0; i + width <= tokens.length; i++) {
    const window = tokens.slice(i, i + width);
    const phrase = window.join(" ");
    if (phrase.length < 45) continue;
    const details = new Set(
      window.filter(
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
    if (details.size >= (han ? 15 : 5)) join(phrase, "text", witness);
  }
}

export function sourceLineage(items) {
  const chronology = [];
  const owners = new Map(),
    phrases = new Map(),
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
    for (const field of [
      item.reference,
      item.author,
      item.id,
      ...(item.ids || []),
    ]) {
      const value = String(field || "");
      const key = /^doi:10\.\d{4,9}\//i.test(value)
        ? value.toLowerCase()
        : fileKey(value.replace(/^tna:/i, ""));
      if (!key) continue;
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
    for (const copy of [item, ...(item.copies || [])]) {
      if (!remaining) break;
      const owner = copy === item ? item : { ...copy, id: item.id };
      comparePassage(owner, copy, join);
      remaining--;
      for (const passage of (copy.otherExcerpts || []).slice(0, remaining)) {
        comparePassage(owner, passage, join);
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
