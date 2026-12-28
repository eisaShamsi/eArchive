// Only recognise source cues at the edges. Preserve the original spelling for
// discovery, citations and search history. Never infer kinship from a name.
export const familyTypes = {
  chart: "مشجّر أو جدول نسب",
  census: "تعداد سكاني",
  birth: "سجلات الميلاد",
  marriage: "سجلات الزواج",
  death: "سجلات الوفاة",
  register: "سجلات ووثائق عائلية",
  history: "كتب ودراسات الأنساب",
  mention: "ورود الاسم في وثيقة",
};
export const familyFields = ["familyType", "familyPlace", "familyMode"];
export const familyKey = (text) =>
  String(text ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[ـ\p{M}]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const cues = [
  [
    "chart",
    /^(?:(?:مشجرات|مشجره|مشجر|مشجرة|المشجرات|المشجرة|شجره|شجرة|شجرات|اشجار|جدول|جداول|مخطط|مخططات) (?:الانساب|انساب|النسب|نسب|العايلات|العايلة|عايلة|عايله|الاسرة|اسرة)|مشجر او جدول نسب|مشجرات|مشجرة|مشجر|شجرة|family trees?|genealogical (?:charts?|tables?|trees?)|pedigree charts?|arbre genealogique|arbol genealogico|家谱|族谱|家譜|族譜)(?: |$)/,
  ],
  [
    "birth",
    /^(?:سجلات (?:المواليد|الميلاد|الولادات)|سجل (?:المواليد|الميلاد)|birth (?:records?|registers?)|actes? de naissance|registros? de nacimiento)(?: |$)/,
  ],
  [
    "marriage",
    /^(?:(?:سجلات|سجل|عقود) (?:الزواج|الانكحة)|marriage (?:records?|registers?)|actes? de mariage|registros? de matrimonio)(?: |$)/,
  ],
  [
    "death",
    /^(?:(?:سجلات|سجل) (?:الوفيات|الوفاة)|death (?:records?|registers?)|actes? de deces|registros? de defuncion)(?: |$)/,
  ],
  [
    "census",
    /^(?:(?:سجلات )?(?:ال)?تعداد(?: سكاني| السكان| السكاني)?|census(?: records?)?|recensement|censo)(?: |$)/,
  ],
  [
    "register",
    /^(?:سجلات ووثايق عايلية|سجلات (?:النفوس|الاسر|العايلات)|وثايق عايلية|family records?|vital records?|parish registers?)(?: |$)/,
  ],
  [
    "history",
    /^(?:كتب ودراسات الانساب|كتب الانساب|علم الانساب|الانساب|انساب|نسب|تاريخ (?:عايلة|اسرة|قبيلة)|genealogy|family history|genealogie|genealogia)(?: |$)/,
  ],
];
export function familyRequest(value) {
  const raw = value.trim();
  if (/^["«“].*["»”]$/u.test(raw))
    return { subject: raw.slice(1, -1), exact: true };
  const chinese = raw.match(/^(.+?)(?:家谱|族谱|家譜|族譜)$/u);
  if (chinese) return { subject: chinese[1].trim(), type: "chart" };
  const words = raw.match(/[\p{L}\p{N}\p{M}]+/gu) || [];
  const key = familyKey(raw);
  const query = key.replace(
    /^(?:(?:اريد|اعرض|ابحث|احصر|اعطني|هات|ما هي|ما هو|هل توجد|find|show|search)(?: لي| me)?(?: عن| for)? )/,
    "",
  );
  const suffix = query.match(
    / (family tree|family history|genealogy|census records|birth records|marriage records|death records|家谱|族谱)$/,
  );
  for (const [type, pattern] of cues) {
    const cue = (suffix?.[1] || query).match(pattern);
    if (!cue) continue;
    let subject = suffix
      ? query.slice(0, suffix.index)
      : query.slice(cue[0].length);
    if (!suffix)
      subject = subject.replace(
        /^(?:(?:عن|في|ل|of|for|in|de|des|the|لعايلة|لاسرة|لقبيلة|قبيلة|عايلة|اسرة) )+/,
        "",
      );
    // Do not treat a generic tree or a non-genealogical use of "نسب" as a family request.
    if (
      /^(?:شجرة|نسب)$/.test(cue[0].trim()) &&
      !/^(?:ال |بني |بنو |قبيلة |عايلة |اسرة |العايلة|النسب)/.test(
        query.slice(cue[0].length),
      ) &&
      subject
    )
      return { subject: raw };
    if (!subject && ["نسب", "شجرة"].includes(cue[0].trim()))
      return { subject: raw };
    const n = subject ? subject.split(" ").length : 0;
    const start = suffix
      ? key.split(" ").length - query.split(" ").length
      : words.length - n;
    return {
      type,
      subject: n ? words.slice(start, start + n).join(" ") : "",
      browse: !n,
    };
  }
  return { subject: raw };
}

// These alternatives concern word boundaries only. They must not be
// conflated with an authority record or a claim about a family relationship.
export function familySpellings(name) {
  const forms = [
    name.replace(/(^| )آل بو (\S+)/g, "$1آل بو$2"),
    name.replace(/(^| )آل بو([ء-ي]+)/g, "$1آل بو $2"),
    name.replace(/(^| )عبد (ال[ء-ي]+)/g, "$1عبد$2"),
    name.replace(/(^| )عبد(ال[ء-ي]+)/g, "$1عبد $2"),
    name.replace(/(^| )ابن /g, "$1بن "),
    name.replace(/(^| )بن /g, "$1ابن "),
  ];
  return [...new Set(forms)].filter((form) => form !== name);
}

// Retrieval vocabulary from the paired titles and reviewed descriptions in
// genealogy/qdl.json, IOR/L/PS/20/C91/3. Folios identify the source of each
// heading. Modern spellings (e.g. Qawasim) are search aids, not assertions
// of descent. Never expand a personal surname or join a branch to its tribe.
const familyHeadings = [
  // f 2A, also IOR/L/PS/20/C57 f 5 and IOR/R/15/6/50 f 45
  [
    "آل بو سعيد",
    "آل بوسعيد",
    "آل بوسعيدي",
    "آل بو سعيدي",
    "Al Bū Sa’īdi",
    "Al Bu Saidi",
    "Al Bu Said",
  ],
  // ff 4 and 9. Keep the family qualifier on the singular Qāsimi.
  [
    "القواسم",
    "آل القاسمي",
    "أسرة القاسمي",
    "Qawasim",
    "Al Qawasim",
    "Qāsimi Family",
  ],
  // ff 5 and 6A list Bani Yas separately in parentheses.
  ["بني ياس", "بنو ياس", "Bani Yās", "Banu Yas"],
  ["آل بو فلاح", "آل بوفلاح", "Al Bū Falāh", "Albu Falah"],
  [
    "آل بو فلاسة",
    "آل بوفلاسة",
    "Al Bū Falāsah",
    "Al Bu Falasa",
    "Albu Falasah",
  ],
  ["آل بو خريبان", "آل بوخريبان", "Al Bū Kharaiban"], // f 8A
  ["آل ثاني", "Āl Thāni"], // f 10A
  ["آل خليفة", "Āl Khalīfah", "Al Khalifa"], // ff 11, 12A, 12B
  // f 13, also IOR/R/15/5/18 ff 144 and 148 in genealogy/gulf.json
  [
    "آل صباح",
    "آل الصباح",
    "Al Sabah",
    "Āl Subāh",
    "As-Subah family",
    "Subah Family",
  ],
  ["آل سعود", "Āl Sa’ūd", "Al Saud"], // ff 14–18
  ["آل رشيد", "Āl Rashid"], // f 19
];
const headingsByName = new Map();
for (const headings of familyHeadings)
  for (const name of headings) headingsByName.set(familyKey(name), headings);
// Accept the romanization of «آل القاسمي» on input only. Do not look for
// the personal surname "Al Qasimi" when a researcher searches for Qawasim.
headingsByName.set("al qasimi", headingsByName.get("qawasim"));

export function familyAliases(name) {
  if (/^["«“].*["»”]$/u.test(String(name ?? "").trim())) return [];
  const key = familyKey(name);
  return (headingsByName.get(key) || []).filter((n) => familyKey(n) !== key);
}
