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
function fold(text) {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[ـ\p{M}]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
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
    const names = [subject, translation(subject)].filter(Boolean).map(fold);
    return { kind, label, subject, names };
  }
  return null;
}

// An inferred domain is a ranking hint. Only explicit filters limit the format.
export function intentRank(b, intent) {
  const title = fold(b.title || "");
  if (b.fullTextQuery && intent.names.includes(fold(b.fullTextQuery))) return 5;
  const fields = new Set(
    fold(
      [title, b.alternate, b.summary, b.category, b.author, b.code].join(" "),
    ).split(" "),
  );
  const direct =
    b.format === intent.kind ||
    (intent.kind === "book" && (b.type === "الكتب" || b.format === "ebook"));
  let best = Infinity;
  for (const name of intent.names) {
    if (!name.split(" ").every((w) => fields.has(w))) continue;
    const inTitle = (" " + title + " ").includes(" " + name + " ");
    best = Math.min(
      best,
      (direct && inTitle ? 0 : 3) + (title === name ? 0 : inTitle ? 1 : 2),
    );
  }
  return best;
}
