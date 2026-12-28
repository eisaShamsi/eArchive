// A place named as the starting point is not the place being located.
// Require an explicit measured relation *after* the matched subject and
// retain original landmark spelling, even where the OCR looks doubtful.
import { claimContext } from "./claim-context.js";

const fold = (s) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩۰-۹]/g, (n) => n.charCodeAt(0) & 15)
    .replace(/٫/g, ".");
const words = (s) =>
  Array.from(s.matchAll(/[\p{L}\p{M}\p{N}]+(?:[.٫]\p{N}+)?/gu), (m) => ({
    raw: m[0],
    key: fold(m[0]),
    at: m.index,
    end: m.index + m[0].length,
  })).filter((w) => w.key);

const units = new Map([
  ["mi", /^(?:mi|miles?|ميل|ميلا|اميال)$/],
  ["km", /^(?:km|kilomet(?:er|re)s?|كم|كيلومتر|كيلومترا|كيلومترات)$/],
  ["m", /^(?:m|met(?:er|re)s?|متر|مترا|امتار)$/],
]);
const numbers =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
const cardinal = new Map([
  ["north", "N"],
  ["south", "S"],
  ["east", "E"],
  ["west", "W"],
  ["شمال", "N"],
  ["جنوب", "S"],
  ["شرق", "E"],
  ["غرب", "W"],
]);
function bearing(parts) {
  if (
    parts.length === 1 &&
    /^(?:[nsew]|[ns][ew]|([ns])\1[we]|([ew])[ns]\2)$/.test(parts[0])
  )
    return parts[0].toUpperCase();
  const letters = parts
    .flatMap((s) => s.replace(/(north|south)(west|east)/, "$1 $2").split(" "))
    .map((s) =>
      cardinal.get(s.replace(/^(?:ال)?(شمال|جنوب|شرق|غرب)ي?$/, "$1")),
    );
  if (letters.some((x) => !x)) return;
  const direction = letters.join("");
  if (/^(?:[NSEW]|[NS][EW]|([NS])\1[WE]|([EW])[NS]\2)$/.test(direction))
    return direction;
}
function relation(tail) {
  const keys = tail.map((w) => w.key);
  let i = 0;
  const take = (re) => (re.test(keys[i] || "") ? keys[i++] : "");
  take(/^(?:perhaps|probably|possibly|reportedly|ربما|قد)$/);
  take(/^(?:is|was|lies|يقع|تقع|يبعد|تبعد|كان|كانت|ليس|ليست)$/);
  take(/^(?:not|never|perhaps|probably|possibly|reportedly)$/);
  take(/^(?:located|situated)$/);
  take(/^(?:علي|ب)$/);
  take(/^(?:بعد|بمسافه|بمسافة|مسافة)$/);
  const approximate = !!take(
    /^(?:about|approximately|roughly|around|نحو|حوالي|قرابة|تقريبا|نحوا)$/,
  );
  let value, unit;
  if (take(/^(?:ميلين|ميلان)$/)) {
    value = 2;
    unit = "mi";
  } else {
    const n = keys[i++] || "";
    value = /^\d{1,6}(?:\.\d{1,3})?$/.test(n) ? Number(n) : numbers.indexOf(n);
    if (!(value > 0)) return;
    for (const [name, re] of units)
      if (take(re)) {
        unit = name;
        break;
      }
    if (!unit) return;
  }
  if (take(/^(?:from|عن|من)$/))
    return { value, unit, approximate, direction: "", i };
  const arabicTo = take(/^الي$/);
  const start = i;
  while (
    i - start < 3 &&
    keys[i] &&
    !/^(?:of|from|من|عن)$/.test(keys[i]) &&
    bearing([keys[i]])
  )
    i++;
  const direction = bearing(keys.slice(start, i));
  if (!direction) return;
  const arabicDirection = /\p{Script=Arabic}/u.test(keys[start]);
  if (arabicTo && !arabicDirection) return;
  if (!take(/^(?:of|from|من|عن)$/) && (!arabicDirection || arabicTo)) return;
  return { value, unit, approximate, direction, i };
}

// Only include definite place-name tokens. An ambiguous trailing phrase
// should not produce a landmark that could be compared to another record.
function place(text, tail) {
  let end = 0;
  for (const w of tail) {
    if (end && !/^(?:\s+|['’‑-])$/u.test(text.slice(end, w.at))) break;
    if (
      /^(?:and|or|but|which|where|near|the|it|ثم|او|حيث|التي|الذي|وكان|وكانت|ويقع|وتقع|علي|من|عن|في|عام|سنة|وهي|وهو)$/.test(
        w.key,
      )
    )
      break;
    if (
      !/^[\p{Lu}\p{Script=Arabic}]/u.test(w.raw) &&
      !/^(?:al|el|de|la|bin)$/.test(w.key)
    )
      break;
    end = w.end;
  }
  if (!end) return;
  const landmark = text.slice(tail[0].at, end);
  if (
    landmark.length > 90 ||
    /^\p{N}/u.test(landmark) ||
    /^(?:al|el|the|of|the city|هذه|هذا|ذلك|هنا|هناك|المدينة|القرية|الموقع)$/i.test(
      fold(landmark),
    )
  )
    return;
  return landmark;
}

export function distanceFacts(text, term) {
  const out = [];
  if (
    typeof text !== "string" ||
    typeof term !== "string" ||
    !/(?:mile|kilomet|met(?:er|re)|\b(?:km|mi|m)\b|ميل|ميال|متر|متار|كم)/iu.test(
      fold(text),
    )
  )
    return out;
  const needle = words(term);
  if (!needle.length || needle.length > 28) return out;
  for (const part of text.split(/(?<=[;؛!?؟。]|\.(?!\p{N}))|\n+/u)) {
    const sentence = part.trim();
    const tokens = words(sentence);
    for (let start = 0; start + needle.length < tokens.length; start++) {
      if (!needle.every((w, j) => w.key === tokens[start + j].key)) continue;
      const before = sentence.slice(0, tokens[start].at);
      // A named site reached by a route is common in boundary descriptions.
      if (
        before &&
        !/(?:[,،:*]\s*|\bruns (?:west|east|north|south) to\s+|^(?:ربما |قد |لا |لم |هل )?(?:يقع|تقع|تبعد|يبعد|تكن|يكن|كان|كانت|ليس|ليست)\s+)$/i.test(
          fold(before),
        )
      )
        continue;
      const skip = start + needle.length;
      const tail = tokens.slice(skip, skip + 22);
      const parsed = relation(tail);
      if (!parsed || !tail[parsed.i]) continue;
      const { i, ...fact } = parsed;
      const span = sentence.slice(tokens[skip - 1].end, tail[i].at);
      if (/[،,/:~–—+<>]|-\s*\p{N}/u.test(span)) continue;
      const landmark = place(sentence, tail.slice(i));
      if (!landmark) continue;
      const { kind } = claimContext(sentence, term);
      const polarity =
        kind === "literal"
          ? "stated"
          : kind === "negated"
            ? "negated"
            : "uncertain";
      out.push({ ...fact, landmark, polarity, sentence });
    }
  }
  return out;
}
