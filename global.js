import snapshot from "./globalDocs.json" with { type: "json" };
const ar = new Intl.DisplayNames(["ar"], { type: "region" });
const en = new Intl.DisplayNames(["en"], { type: "region" });
export const providers = {
  wh: [
    "ملفات التراث العالمي · اليونسكو",
    "https://whc.unesco.org/ar/list/",
    "ملفات المواقع بالعربية والإنجليزية · سنة الإدراج",
  ],
  fr: [
    "الوثائق الدبلوماسية الأمريكية · FRUS",
    "https://history.state.gov/historicaldocuments/ebooks",
    "مجلدات مكتبة مكتب المؤرخ بوزارة الخارجية الأمريكية · بداية الفترة التاريخية",
  ],
  un: [
    "كلمات الوفود · الأمم المتحدة",
    "https://gadebate.un.org/ar",
    "صفحات الكلمات المدرجة في خريطة الموقع · بيانات وصفية",
  ],
  cc: [
    "الدساتير · Constitute",
    "https://www.constituteproject.org/constitutions",
    "النصوص الدستورية والمسودات العامة المدرجة في الفهرس",
  ],
  wb: [
    "وثائق البنك الدولي",
    "https://documents.worldbank.org/",
    "أحدث 100 وثيقة متاحة كحد أقصى لكل بلد",
  ],
};
export const countrySources = new Map();
for (const key of Object.keys(snapshot)) {
  if (key.length !== 4) continue;
  const code = key.slice(2),
    name = providers[key.slice(0, 2)][0] + " · " + ar.of(code);
  countrySources.set(key, { code, name, kinds: ["globalDocs"] });
}
export function globalRecord([key, id, year, text, lang, type]) {
  const code = key.slice(2),
    country = ar.of(code),
    source = providers[key.slice(0, 2)][0] + " · " + country;
  const common = { year, source };
  if (key.startsWith("wh"))
    return {
      ...common,
      title: text,
      alternate: lang,
      summary: type,
      category: "ملف تراث عالمي",
      author: "اليونسكو",
      url: "https://whc.unesco.org/ar/list/" + id + "/",
    };
  if (key.startsWith("fr"))
    return {
      ...common,
      title: text,
      language: "en",
      category: "مجلد وثائق دبلوماسية",
      author: "مكتب المؤرخ بوزارة الخارجية الأمريكية",
      url: "https://history.state.gov/historicaldocuments/" + id,
    };
  if (key.startsWith("un"))
    return {
      ...common,
      title:
        "كلمة وفد " +
        country +
        " في الجمعية العامة للأمم المتحدة · الدورة " +
        id.split("/")[0],
      author: country,
      category: "خطاب",
      url: "https://gadebate.un.org/en/" + id,
    };
  if (key.startsWith("cc"))
    return {
      ...common,
      year: year || id.match(/_(\d{4})/)?.[1] || "",
      title:
        (lang === "draft" ? "مسودة دستور " : "دستور ") + country + " · " + text,
      author: country,
      category: "وثيقة دستورية",
      url: "https://www.constituteproject.org/constitution/" + id,
    };
  return {
    ...common,
    title: text,
    language: lang,
    author: "البنك الدولي",
    category: type || "وثيقة",
    url: id,
    format: /report/i.test(type) ? "report" : "records",
  };
}
export function globalText(row) {
  const r = globalRecord(row);
  return [
    r.source,
    en.of(row[0].slice(2)),
    r.title,
    r.year,
    r.category,
    r.author,
    r.alternate,
    r.summary,
    row[0].startsWith("un")
      ? "United Nations general debate statement خطاب كلمة الأمم المتحدة " +
        row[1].split("/")[1]
      : row[0].startsWith("cc")
        ? "دستور constitution"
        : row[0].startsWith("wh")
          ? "UNESCO World Heritage تراث عالمي يونسكو"
          : row[0].startsWith("fr")
            ? "FRUS Foreign Relations United States وثائق دبلوماسية أمريكية " +
              row[1]
            : "World Bank " + (r.format === "report" ? "تقرير تقارير" : ""),
  ].join(" ");
}

export function browseCountry(id, term = "") {
  const query =
    term ||
    { un: "خطاب", cc: "دستور", wb: "World Bank", wh: "UNESCO", fr: "FRUS" }[
      id.slice(0, 2)
    ];
  return (
    "./search.html?" +
    new URLSearchParams({
      scope: "records",
      countries: id.slice(2),
      archives: id,
      q: query,
    })
  );
}
