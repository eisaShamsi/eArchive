import { familyFields, familyTypes } from "./family-query.js";
const digit = (s) =>
  String(s ?? "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const fold = (s) =>
  digit(s)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .trim();
const codes = {
  ara: "ar arabic العربية عربي",
  eng: "en english الإنجليزية الانجليزية",
  fre: "fr fra french français الفرنسية",
  ger: "de deu german deutsch الألمانية",
  spa: "es spanish español الإسبانية",
  tur: "tr turkish التركية",
  per: "fa fas persian farsi الفارسية",
  urd: "ur urdu الأردية",
  chi: "zh zho chinese الصينية",
  rus: "ru russian الروسية",
  por: "pt portuguese البرتغالية",
  ita: "it italian الإيطالية",
  jpn: "ja japanese اليابانية",
  lat: "la latin اللاتينية",
  ota: "ottoman العثمانية",
  hin: "hi hindi الهندية",
  dut: "nl nld dutch الهولندية",
  pol: "pl polish البولندية",
  vie: "vi vietnamese الفيتنامية",
  tam: "ta tamil التاميلية",
  ind: "id indonesian الإندونيسية",
  heb: "he hebrew العبرية",
  mal: "ml malayalam മലയാളം المالايالامية الماليالامية",
  may: "ms msa malay melayu الملايو الماليزية",
  tha: "th thai ไทย ภาษาไทย التايلاندية",
  mar: "mr marathi मराठी الماراثية",
  san: "sa sanskrit संस्कृत संस्कृतम् السنسكريتية",
  nep: "ne nepali नेपाली النيبالية",
  pan: "pa punjabi panjabi ਪੰਜਾਬੀ پنجابی البنجابية",
  tel: "te telugu తెలుగు التيلوغوية",
  afr: "af afrikaans الأفريقانية الأفريكانية",
  amh: "am amharic አማርኛ الأمهرية",
  gre: "el ell greek ελληνικά اليونانية",
  rum: "ro ron romanian română الرومانية",
  swe: "sv swedish svenska السويدية",
  fin: "fi finnish الفنلندية",
};
const languageCodes = new Map(
  Object.entries(codes).flatMap(([key, names]) =>
    [key, ...names.split(" ")].map((alias) => [fold(alias), key]),
  ),
);
export const languageOptions = Object.keys(codes);
export function language3(value) {
  return languageCodes.get(fold(value)) || "";
}
export function languageName(code) {
  const aliases = codes[language3(code)];
  return aliases?.split(" ").find((word) => /[ء-ي]/.test(word)) || code;
}
export const language2 = (c) => {
  const short = codes[language3(c)]?.split(" ")[0];
  return short?.length === 2 ? short : "";
};
export const ranges = {
  title: "العناوين فقط",
  summary: "الأوصاف والملخصات فقط",
  body: "داخل النصوص المتاحة فقط",
  topic: "الموضوع في العنوان والملخص والنص",
  literature: "الموضوع في الكتب والمراجع والدراسات",
};
export const fields = [
  ...familyFields,
  "from",
  "to",
  "author",
  "publisher",
  "title",
  "within",
  "subject",
  "synonyms",
  "focus",
];
export function readFilters(input) {
  const state = {};
  for (const k of fields) {
    const v = digit(input[k])
      .trim()
      .slice(
        0,
        ["synonyms", "focus"].includes(k) ? 700 : k === "subject" ? 240 : 120,
      );
    if (k === "familyMode" && v !== "exact") continue;
    if (k === "familyType" && !Object.hasOwn(familyTypes, v)) continue;
    if (k === "within" && !Object.hasOwn(ranges, v)) continue;
    if (v && (!["from", "to"].includes(k) || (/^\d{1,4}$/.test(v) && +v > 0)))
      state[k] = v;
  }
  if (!state.within && (state.subject || state.synonyms || state.focus))
    state.within = "topic";
  for (const key of ["countries", "archives"]) {
    const values = Array.isArray(input[key])
      ? input[key]
      : String(input[key] || "").split(",");
    const ids = [
      ...new Set(values.map((x) => String(x).trim()).filter(Boolean)),
    ].sort();
    if (ids.length) state[key] = ids;
  }
  return state;
}
export function publicationLanguages(value) {
  return fold(value)
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
    .map((x) => languageCodes.get(x) || x);
}
export function publicationYears(value) {
  return (
    digit(value)
      .match(/(?<!\d)\d{3,4}(?!\d)/g)
      ?.map(Number) || []
  );
}
export function matches(b, { language, from, to, author, publisher, title }) {
  if (language) {
    const keys = publicationLanguages(b.language);
    const requested = fold(language);
    if (!keys.includes(languageCodes.get(requested) || requested)) return false;
  }
  if (from || to) {
    const value = b.year || b.dateRange;
    const years = publicationYears(value);
    if (
      !years.length ||
      Math.max(...years) < +(from || 0) ||
      Math.min(...years) > +(to || 9999)
    )
      return false;
  }
  return (
    (!title || fold([b.title, b.alternate].join(" ")).includes(fold(title))) &&
    (!author || fold(b.author).includes(fold(author))) &&
    (!publisher || fold(b.publisher).includes(fold(publisher)))
  );
}
export function describe(f = {}) {
  return [
    f.familyType && familyTypes[f.familyType],
    f.familyPlace && "المكان «" + f.familyPlace + "»",
    f.familyMode && "عبارة متطابقة",
    f.within && ranges[f.within],
    f.synonyms && "تسميات بديلة «" + f.synonyms + "»",
    f.focus && "محور البحث «" + f.focus + "»",
    f.from && "من " + f.from,
    f.to && "إلى " + f.to,
    f.title && "العنوان «" + f.title + "»",
    f.author && "المؤلف أو المرجع «" + f.author + "»",
    f.publisher && "الناشر «" + f.publisher + "»",
  ]
    .filter(Boolean)
    .join(" · ");
}
