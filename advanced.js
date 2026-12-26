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
  swe: "sv swedish السويدية",
  fin: "fi finnish الفنلندية",
};
const languageCodes = new Map(
  Object.entries(codes).flatMap(([key, names]) =>
    [key, ...names.split(" ")].map((alias) => [fold(alias), key]),
  ),
);
export const language2 = (c) =>
  codes[c]?.split(" ")[0].length === 2 ? codes[c].split(" ")[0] : "";
export const ranges = {
  title: "العناوين فقط",
  summary: "الأوصاف والملخصات فقط",
  body: "داخل النصوص المتاحة فقط",
  topic: "الموضوع في العنوان والملخص والنص",
  literature: "الموضوع في الكتب والمراجع والدراسات",
};
export const fields = [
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
export function matches(b, { language, from, to, author, publisher, title }) {
  if (language) {
    const keys = fold(b.language)
      .split(/[^\p{L}]+/u)
      .map((x) => languageCodes.get(x) || x);
    if (!keys.includes(languageCodes.get(language) || language)) return false;
  }
  if (from || to) {
    const value = b.year || b.dateRange;
    const years = digit(value)
      .match(/(?<!\d)\d{3,4}(?!\d)/g)
      ?.map(Number);
    if (
      !years ||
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
