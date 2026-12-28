// The two topics must occur in one field of one original record. Never join
// names across catalogue copies, adjacent pages or separate OCR fragments.
import { claimContext } from "./claim-context.js";
import { preciseMention } from "./comparison-subject.js";

const key = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩۰-۹]/gu, (n) => n.charCodeAt(0) & 15)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function names(group) {
  const values = group.exact || group.ambiguous ? [] : group.aliases || [];
  return [...new Set([group.term, ...values].map(key))]
    .filter((t) => t.length >= 2 && t.length <= 180 && /\p{L}/u.test(t))
    .sort((a, b) => b.length - a.length);
}

// Only the words directly connecting the mentions (or a verb immediately
// before the first in verb-initial languages) can describe the pair.
const bridges = {
  visit:
    /^(?:(?:did )?(?:not |never )?visit(?:ed|s)?|(?:a |n a pas )?visite|(?:no )?visito|زار(?:ت)?|لم [يت]زر|访问了?|到访)$/,
  arrival:
    /^(?:arrived (?:in|at)|reached|est arrivee? a|llego a|وصلت? الي|抵达|到达)$/,
  travel:
    /^(?:travel(?:l?ed|s) to|went to|sailed to|viajo a|s est rendu[e]? a|سافرت? الي|توجهت? الي|前往)$/,
  residence:
    /^(?:(?:lived|resided|settled) in|(?:a vecu|habitait) a|(?:vivio|residio) en|(?:اقامت?|سكنت?|عاشت?) في|住在|定居于)$/,
  meeting:
    /^(?:(?:met|meeting) with|met|rencontro|a rencontre|se reunio con|التقت? مع|التقي(?: مع)?|قابلت?|会见了?)$/,
  signature:
    /^(?:(?:signed|a signe|firmo)(?: the| le| el| la)?|وقعت?(?: علي)?|签署了?)$/,
  birth:
    /^(?:(?:was |was not )?born in|(?:est )?nee? (?:a|en)|nacio en|ولدت? في|出生于)$/,
  death:
    /^(?:died in|(?:est )?decedee? (?:a|en)|murio en|توفيت? في|ماتت? في|逝世于)$/,
  role: /^(?:(?:(?:was|is|as) (?:the )?)?(?:ruler|governor|president|king|mayor|sultan) of|(?:كان )?(?:حاكم|سلطان|امير|ملك|رئيس|والي)|(?:roi|president|gouverneur|rey|presidente) de)$/,
  claim:
    /^(?:claims? (?:sovereignty|authority) over|claimed (?:sovereignty|authority) over|(?:ي?طالب) بالسياد[ةه] علي)$/,
};
const prefixes = {
  visit:
    /(?:^| )(?:وزار|زار|زارت|يزور|لم يزر|لم تزر|زيار[هة]|visit (?:by|of)|visita de|visite de)$/,
  arrival: /(?:^| )(?:وصلت?|وصول|arrival of)$/,
  travel: /(?:^| )(?:سافرت?|سفر|توجهت?|رحل[ةه]|journey of)$/,
  residence: /(?:^| )(?:اقامت?|سكنت?|عاشت?|اقام[هة])$/,
  birth: /(?:^| )(?:ولدت?|ميلاد)$/,
  death: /(?:^| )(?:توفيت?|وفا[هة]|ماتت?)$/,
  meeting: /(?:^| )(?:التقي|التقت|قابلت?|لقاء|اجتماع|meeting of)$/,
  signature: /(?:^| )(?:وقعت?|توقيع)$/,
};
const joins = {
  visit: /^(?:|الي|ل|to|a)$/,
  travel: /^(?:الي|to)$/,
  arrival: /^(?:الي|في|in|at)$/,
  residence: /^في$/,
  birth: /^في$/,
  death: /^في$/,
  meeting: /^(?:|مع|ب|and|with)$/,
  signature: /^(?:|علي)$/,
};

function relation(left, between) {
  for (const [type, pattern] of Object.entries(bridges))
    if (pattern.test(between)) return type;
  for (const [type, pattern] of Object.entries(prefixes))
    if (joins[type].test(between) && pattern.test(left)) return type;
}

// Dates label the cited context, never a tenure, a person's lifetime or the
// date of a catalogue record. Reject ranges, weak numeric IDs and mixed eras.
function contextYear(sentence) {
  const line = sentence
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/[٠-٩۰-۹]/gu, (n) => n.charCodeAt(0) & 15);
  const matches = [...line.matchAll(/(?<!\d)([1-9]\d{2,3})(?!\d)/g)];
  if (matches.length !== 1) return {};
  const m = matches[0],
    year = Number(m[0]);
  const before = line.slice(0, m.index),
    after = line.slice(m.index + m[0].length);
  if (/\d\s*[-–—/]\s*$/.test(before) || /^\s*[-–—/]\s*\d/.test(after))
    return {};
  if (
    /^\s*(?:people|men|miles|km|metres|meters|ريال|ميل|شخص)(?!\p{L})/iu.test(
      after,
    )
  )
    return {};
  const era = after.match(
    /^\s*(هجري[هة]?|ه|ah|م|ميلادي[هة]?|ce|ad)(?!\p{L})/u,
  )?.[1];
  const calendar = era && /^(?:ه|ah)/.test(era) ? "AH" : "CE";
  if (year > (calendar === "AH" ? 1499 : 2099) || (!era && year < 1500))
    return {};
  if (
    !era &&
    !after.startsWith("年") &&
    !/(?:^|[\s,،])(?:عام|سنه|سنة|في|in|en|during|january|february|september|october|november|december|march|april|may|june|july|august|مايو|يناير|فبراير|مارس|ابريل|يونيو|يوليو|اغسطس|سبتمبر|اكتوبر|نوفمبر|ديسمبر)\s+$/u.test(
      before,
    ) &&
    !/(?:^|\s)(?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2},\s*$/u.test(
      before,
    )
  )
    return {};
  return { year, calendar };
}

function occurrences(text, set) {
  const found = [];
  for (const term of set) {
    const han = /\p{Script=Han}/u.test(term);
    let i = -1;
    while ((i = text.indexOf(term, i + 1)) >= 0) {
      const end = i + term.length;
      if (
        !han &&
        ((i && text[i - 1] !== " ") || (end < text.length && text[end] !== " "))
      )
        continue;
      found.push({ term, start: i, end });
      if (found.length >= 32) return found;
    }
  }
  return found;
}

function mention(sentence, a, b, allow) {
  const line = key(sentence);
  const first = occurrences(line, a);
  if (!first.length) return;
  const second = occurrences(line, b);
  let lead;
  for (const one of first)
    for (const two of second) {
      const [l, r] = one.start < two.start ? [one, two] : [two, one];
      if (l.end > r.start || r.start - l.end > 140) continue;
      if (!lead) lead = {};
      if (
        !allow ||
        !preciseMention(one.term, sentence) ||
        !preciseMention(two.term, sentence)
      )
        continue;
      const event = relation(
        line.slice(0, l.start).trim(),
        line.slice(l.end, r.start).trim(),
      );
      if (!event) continue;
      const kinds = [
        claimContext(sentence, one.term).kind,
        claimContext(sentence, two.term).kind,
      ];
      const polarity =
        kinds.includes("uncertain") || /[?؟？]/u.test(sentence)
          ? "uncertain"
          : kinds.includes("negated")
            ? "negated"
            : "literal";
      return { event, polarity, ...contextYear(sentence) };
    }
  return lead;
}

export function historicalLinks(items, groups, requested) {
  if (groups.length !== 2) return;
  const [first, second] = groups;
  const left = names(first),
    right = names(second);
  const a = left.filter((t) => !right.includes(t)),
    b = right.filter((t) => !left.includes(t));
  if (!a.length || !b.length) return;
  const allow =
    !first.ambiguous &&
    !second.ambiguous &&
    !(first.entity && first.entity === second.entity) &&
    !(first.place && first.place === second.place);
  const rows = [];
  const rank = (r) =>
    r.event
      ? r.event === requested
        ? 0
        : 1
      : r.kind === "index"
        ? 4
        : r.kind === "excerpt"
          ? 2
          : 3;
  for (const item of items) {
    const seen = new Set();
    for (const r of [item, ...item.copies]) {
      if (!r.context) continue;
      const source = r.reference || r.title;
      for (const part of r.context) {
        const base = {
          id: item.id,
          source,
          title: r.title,
          url: part.url,
          page: part.page,
          kind: part.kind,
          recordYear: r.year,
        };
        if (part.kind === "index") {
          const labels = part.labels.map(key);
          if (
            a.some((t) => labels.includes(t)) &&
            b.some((t) => labels.includes(t))
          ) {
            const k = JSON.stringify([part.page, part.url]);
            if (!seen.has(k)) rows.push(base);
            seen.add(k);
          }
          continue;
        }
        for (const fragment of part.text.split(
          /(?<=[!?؟。！？؛;])|(?<=\.)(?=\s|$)|\n+/u,
        )) {
          const sentence = fragment.trim();
          if (!sentence || sentence.length > 480) continue;
          const found = mention(sentence, a, b, allow);
          if (!found) continue;
          const id = JSON.stringify([part.page, key(sentence)]);
          if (seen.has(id)) continue;
          seen.add(id);
          rows.push({ ...base, ...found, sentence });
        }
      }
    }
  }
  const order = (r) => (r.calendar === "AH" ? 1 : r.year ? 0 : 2);
  rows.sort(
    (x, y) =>
      rank(x) - rank(y) ||
      order(x) - order(y) ||
      (x.year || 0) - (y.year || 0) ||
      Number(y.kind === "excerpt") - Number(x.kind === "excerpt"),
  );
  const visible = [],
    seen = new Set();
  for (const row of rows) {
    const id = JSON.stringify([row.id, row.page]);
    if (!row.event && seen.has(id)) continue;
    seen.add(id);
    visible.push(row);
  }
  return {
    rows: visible,
    topics: [first.term, second.term],
    requested,
    ambiguous: !allow,
  };
}
