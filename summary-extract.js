// Pick intact sentences from one source. Never combine texts from different
// records, or replace the source abstract stored in the catalogue.
import { shorten } from "./result-description.js";

const segmenters = new Map();
function sentences(text, locale) {
  if (!Intl.Segmenter) return text.split(/(?<=[.!?؟])\s+|(?<=[。！？])/u);
  if (!segmenters.has(locale))
    segmenters.set(
      locale,
      new Intl.Segmenter(locale, { granularity: "sentence" }),
    );
  return Array.from(
    segmenters.get(locale).segment(text),
    (part) => part.segment,
  );
}

function words(text) {
  const tokens = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  // Character pairs give Chinese titles useful overlap without a word model.
  const pairs = [...tokens.matchAll(/(?=(\p{Script=Han}{2}))/gu)].map(
    (m) => m[1],
  );
  const latinAndArabic = (tokens.match(/\p{L}{4,}/gu) || [])
    .filter((word) => !/\p{Script=Han}/u.test(word))
    .map((word) => word.replace(/^و?ال(?=[ء-ي]{3})/u, ""));
  return new Set([...pairs, ...latinAndArabic]);
}

const findings =
  /\b(?:findings?|results?|conclusions?|shows?|found|conclu\w*|résultats?|résultados?|resultados?|muestran?|demuestran?|montre\w*)\b|النتائج|خلصت|تشير|أظهرت|تبيّن|تظهر|结果|研究发现|结论/iu;
const scope =
  /\b(?:examines?|investigates?|describes?|aims?|explores?|étudie|analyse|examina|analiza|estudia)\b|يبحث|تبحث|تدرس|يتناول|تتناول|يستعرض|تهدف|探讨|分析|研究了/iu;
const boilerplate =
  /^(?:©|doi\b|isbn\b|https?:|www\.|copyright\b|all rights reserved|حقوق النشر|جميع الحقوق|版权所有)/iu;

export function extractOverview(text, record, locale, compact = false) {
  const max = locale === "zh" ? (compact ? 90 : 230) : compact ? 185 : 480;
  if (text.length <= max) return text;
  const topics = Array.isArray(record.subjects)
    ? record.subjects.slice(0, 6)
    : [];
  const anchors = words(
    [record.title, ...topics].filter((v) => typeof v === "string").join(" "),
  );
  const candidates = [];
  const seen = new Set();
  for (const [index, part] of sentences(text, locale).entries()) {
    const line = part.trim();
    if (line.length > max || seen.has(line) || boilerplate.test(line)) continue;
    seen.add(line);
    const terms = words(line);
    if (terms.size < 2) continue;
    const overlap = [...terms].filter((word) => anchors.has(word)).length;
    const score =
      Math.min(4, overlap) * 2 +
      3 * Number(findings.test(line)) +
      3 * Number(scope.test(line)) +
      Number(index === 0) +
      Math.min(1, terms.size / 10);
    candidates.push({ line, terms, index, score });
  }
  if (!candidates.length) return shorten(text, max);
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  const [first, ...rest] = candidates;
  if (compact) return first.line;
  const second = rest.find(
    (s) =>
      s.line.length + first.line.length + 3 <= max &&
      [...s.terms].filter((t) => !first.terms.has(t)).length >=
        s.terms.size / 3,
  );
  if (!second) return first.line;
  const [a, b] = first.index < second.index ? [first, second] : [second, first];
  return a.line + (a.index + 1 === b.index ? " " : " … ") + b.line;
}
