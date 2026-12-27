import { translation } from "./media.js";

const labels = {
  television:
    "مسلسل تلفزيوني|مسلسل تلفزيوني إماراتي|مسلسل|مسلسلات|برنامج تلفزيوني|أرشيف التلفزيون|tv series",
  video: "فيلم وثائقي|فيلم|أفلام|فيديو|film|movie",
  radio: "برنامج إذاعي|مسلسل إذاعي|إذاعة|أرشيف الإذاعة|radio programme",
  audio: "تسجيل صوتي|تسجيلات صوتية|بودكاست|أغنية|podcast",
  book: "كتاب|كتب|رواية|book|novel",
  ebook: "كتاب إلكتروني|كتب إلكترونية|ebook",
  manuscript: "مخطوطة|مخطوط|مخطوطات|manuscript",
  report: "تقرير|تقارير|report",
  thesis: "رسالة ماجستير|رسالة دكتوراه|أطروحة|رسالة علمية|thesis",
  journal: "مقالة|مقال|دورية|بحث علمي|دراسة|article",
  newspaper: "صحيفة|جريدة|صحف|newspaper",
  magazine: "مجلة|مجلات|magazine",
  maps: "خريطة|خرائط|map|maps",
  photograph: "صورة فوتوغرافية|صورة|صور|photo|photograph",
  records: "وثيقة|وثائق|وثائق أرشيفية|document",
  plans: "مخططات هندسية|مخطط هندسي|مخطط|مخططات|blueprint",
  manual: "دليل المستخدم|كتيب المستخدم|manual",
};
export function fold(text) {
  return text
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[ـ\p{M}]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (n) => "٠١٢٣٤٥٦٧٨٩".indexOf(n))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
const prefixes = new Map();
for (const [kind, names] of Object.entries(labels)) {
  for (const label of names.split("|")) {
    prefixes.set(fold(label), kind);
    if (/^[ء-ي]/.test(label)) prefixes.set("ال" + fold(label), kind);
  }
}
export function parseIntent(text) {
  const words = text.match(/[\p{L}\p{N}\p{M}]+/gu) || [];
  if (
    /^(قصه|سيناريو|كواليس|حلقات)$/.test(fold(words[0] || "")) &&
    prefixes.has(fold(words[1] || ""))
  )
    words.shift();
  for (let n = Math.min(3, words.length); n > 0; n--) {
    const label = words.slice(0, n).join(" ");
    const kind = prefixes.get(fold(label));
    if (!kind) continue;
    if (fold(words[n] || "") === "عن") n++;
    const subject = words.slice(n).join(" ");
    if (!subject) return null;
    return { kind, label, ...subjectTerms(subject) };
  }
  return null;
}

// Match the same name across catalogues without accepting the building type alone.
const equivalents = [
  [
    "قلعة بهلا",
    "قلعة بهلاء",
    "حصن بهلا",
    "حصن بهلاء",
    "Bahla Fort",
    "Bahla Castle",
    "Fort of Bahla",
    "Bahlā Fort",
    "Fort de Bahla",
    "Fortaleza de Bahla",
  ],
  ["أبو ظبي", "أبوظبي", "Abu Dhabi"],
  ["عمان عبر التاريخ", "Oman through history"],
  ["زايد بن سلطان", "Zayed bin Sultan"],
  ["ابن خلدون", "Ibn Khaldun", "Ibn Khaldoun"],
  ["الخليج العربي", "Arabian Gulf", "Persian Gulf"],
].map((names) => names.map(fold));

function subjectTerms(subject) {
  const name = fold(subject);
  const group = equivalents.find((names) => names.includes(name));
  const names = [
    ...new Set(
      [name, ...(group || []), translation(subject)].filter(Boolean).map(fold),
    ),
  ];
  return {
    subject,
    names,
    phrase: names.some((n) => /^(?:قلعه|حصن|مسجد|قصر|متحف|جامعه) /.test(n)),
  };
}

export function searchIntent(text) {
  const typed = parseIntent(text);
  if (typed) return typed;
  const subject = text
    .trim()
    .replace(/^[«“"]|[»”"]$/g, "")
    .trim();
  if (!fold(subject).includes(" ") || /^[0-9٠-٩ -]+$/.test(subject))
    return null;
  return subjectTerms(subject);
}

const stop = new Set(["عن", "من", "في", "و", "the", "and", "of", "in", "a"]);
function tokens(name) {
  const all = name.split(" ");
  const important = all.filter((t) => !stop.has(t));
  return important.length ? important : all;
}
function contains(words, token) {
  if (words.has(token)) return true;
  if (token.startsWith("ال") && words.has("لل" + token.slice(2))) return true;
  if (!/^[ء-ي]{3}/.test(token)) return false;
  return ["و", "ب", "ل", "ف", "ال", "وال", "بال"].some((prefix) =>
    words.has(prefix + token),
  );
}
export function titleMatches(record, intent) {
  const title = fold(record.title || "");
  return intent.names.some((name) => includesPhrase(title, name));
}
export function includesPhrase(field, name) {
  if (!name) return false;
  // Word boundaries are not represented by spaces in these writing systems.
  // Require a complete multi-character name, never a lone syllable.
  if (
    name.length >= 2 &&
    /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar} ]+$/u.test(
      name,
    )
  )
    return field.includes(name);
  return (
    (" " + field + " ").includes(" " + name + " ") ||
    (/^[ء-ي]/.test(name) &&
      ["و", "ب", "ل", "ف"].some((prefix) =>
        (" " + field + " ").includes(" " + prefix + name + " "),
      ))
  );
}
export function intentRank(b, intent) {
  const title = fold(b.title || "");
  const fields = [
    title,
    b.alternate,
    b.excerpt,
    b.summary,
    b.category,
    b.author,
    b.code,
    b.repository,
    b.publisher,
    b.year,
  ]
    .filter(Boolean)
    .map((x) => fold(String(x)));
  const all = new Set(fields.join(" ").split(" "));
  const direct =
    !!intent.kind &&
    (b.format === intent.kind ||
      (intent.kind === "book" && (b.type === "الكتب" || b.format === "ebook")));
  let best = Infinity;
  for (const name of intent.names) {
    const inTitle = includesPhrase(title, name);
    if (
      !inTitle &&
      !(intent.exactName || intent.phrase || intent.place || intent.entity
        ? fields.some((field) => includesPhrase(field, name))
        : tokens(name).every((t) => contains(all, t)))
    )
      continue;
    best = Math.min(
      best,
      (direct || !intent.kind ? 0 : 3) + (title === name ? 0 : inTitle ? 1 : 2),
    );
  }
  // Only locally intersected text postings or exact provider body queries
  // can support a hit that has no matching title or description.
  if (b.fullTextQuery && intent.names.includes(fold(b.fullTextQuery)))
    best = Math.min(best, 5);
  return best;
}
