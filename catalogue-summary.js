// Treat provider responses as text, including JATS, HTML and Open Library's
// {type:"/type/text", value:...} fields. Never mount or fetch remote markup.
const entities = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
function decode(entity, value) {
  if (Object.hasOwn(entities, value)) return entities[value];
  const n = Number(value.slice(1).replace(/^x/i, "0x"));
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)
    ? String.fromCodePoint(n)
    : entity;
}
export function catalogueText(value, limit = 6000) {
  const input = typeof value === "string" ? value : value?.value;
  if (typeof input !== "string") return "";
  return input
    .slice(0, limit * 3)
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)\s*>/gi, " ")
    .replace(/<\/?[a-zA-Z][^<>]*>/g, " ")
    .replace(
      /&(amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g,
      decode,
    )
    .replace(/[\s\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]+/gu, " ")
    .trim()
    .slice(0, limit)
    .replace(/[\ud800-\udbff]$/, "");
}

export function firstDescription(value) {
  for (const item of Array.isArray(value) ? value.slice(0, 12) : [value]) {
    const text = catalogueText(item);
    if (text) return text;
  }
  return "";
}

export function subjectTerms(value) {
  const terms = new Set();
  for (const item of Array.isArray(value) ? value.slice(0, 24) : [value]) {
    const term = catalogueText(item, 120);
    if (term && !/^https?:\/\//i.test(term)) terms.add(term);
    if (terms.size === 6) break;
  }
  return [...terms];
}

const kinds = new Set([
  "abstract",
  "description",
  "extract",
  "metadata",
  "notice",
]);
export function summaryFields(input, text) {
  const subjects = subjectTerms(input.subjects ?? input.subject);
  return {
    ...(text &&
      kinds.has(input.summaryKind) && { summaryKind: input.summaryKind }),
    ...(subjects.length && { subjects }),
  };
}

export function openAlexAbstract(record) {
  const words = [];
  for (const [word, positions] of Object.entries(
    record.abstract_inverted_index || {},
  )) {
    if (!Array.isArray(positions)) continue;
    for (const i of positions)
      if (Number.isSafeInteger(i) && i >= 0 && i < 1500) words[i] = word;
  }
  return words.join(" ").trim();
}
