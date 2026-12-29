import { sectors } from "./ui-locales/academic.js";
import { fold } from "./search-intent.js";

// LCC prefixes are used only to group journals for discovery. Retain the
// source's finer classification and keywords for original-language searches.
const headings = {
  military: "U V",
  health: "R",
  economics: "HB HC HD HF HG HJ",
  science: "Q",
  technology: "T",
  engineering: "TA TC TD TE TF TG TH TJ TK TL TN VM",
  agriculture: "S",
  education: "L",
  law: "K",
  media: "Z",
  transport: "HE",
  government: "J",
  diplomacy: "JZ",
  history: "C D E F",
  social: "B G H",
  religion: "BL BM BP BQ BR BS BT BV BX",
  arts: "N M",
  languages: "P",
  general: "A",
};
const subjects = {
  ...sectors,
  science: [
    "العلوم الطبيعية",
    "natural sciences",
    "sciences naturelles",
    "ciencias naturales",
    "自然科学",
  ],
  education: [
    "التربية والتعليم",
    "education",
    "éducation",
    "educación",
    "教育",
  ],
  languages: [
    "اللغات والآداب",
    "language and literature",
    "langues et littérature",
    "lenguas y literatura",
    "语言文学",
  ],
  health: [
    "الطب والصحة",
    "medicine and health",
    "médecine et santé",
    "medicina y salud",
    "医学与健康",
  ],
  economics: [
    "الاقتصاد والأعمال",
    "economics and business",
    "économie et gestion",
    "economía y negocios",
    "经济与商业",
  ],
  engineering: ["الهندسة", "engineering", "ingénierie", "ingeniería", "工程学"],
  agriculture: [
    "العلوم الزراعية",
    "agricultural sciences",
    "sciences agricoles",
    "ciencias agrícolas",
    "农业科学",
  ],
  history: ["التاريخ", "history", "histoire", "historia", "历史"],
  technology: ["التقنية", "technology", "technologie", "tecnología", "技术"],
  social: [
    "العلوم الاجتماعية",
    "social sciences",
    "sciences sociales",
    "ciencias sociales",
    "社会科学",
  ],
  math: ["الرياضيات", "Mathematics", "Mathématiques", "Matemáticas", "数学"],
  physics: ["الفيزياء", "Physics", "Physique", "Física", "物理学"],
  biology: ["علم الأحياء", "Biology", "Biologie", "Biología", "生物学"],
  philosophy: ["الفلسفة", "Philosophy", "Philosophie", "Filosofía", "哲学"],
  psychology: [
    "علم النفس",
    "Psychology",
    "Psychologie",
    "Psicología",
    "心理学",
  ],
  geography: ["الجغرافيا", "Geography", "Géographie", "Geografía", "地理学"],
  computing: [
    "علوم الحاسوب",
    "Computer science",
    "Informatique",
    "Informática",
    "计算机科学",
  ],
  chemistry: ["الكيمياء", "Chemistry", "Chimie", "Química", "化学"],
  libraries: [
    "المكتبات والمعلومات",
    "Library and information science",
    "Bibliothéconomie et sciences de l’information",
    "Biblioteconomía y documentación",
    "图书情报学",
  ],
  nursing: ["التمريض", "Nursing", "Soins infirmiers", "Enfermería", "护理学"],
  pharmacy: ["الصيدلة", "Pharmacy", "Pharmacie", "Farmacia", "药学"],
  publicHealth: [
    "الصحة العامة",
    "Public health",
    "Santé publique",
    "Salud pública",
    "公共卫生",
  ],
  transportStudies: [
    "النقل والاتصالات",
    "Transportation and communication",
    "Transports et communication",
    "Transporte y comunicación",
    "交通与通信",
  ],
  archaeology: [
    "علم الآثار",
    "Archaeology",
    "Archéologie",
    "Arqueología",
    "考古学",
  ],
  sociology: [
    "علم الاجتماع",
    "Sociology",
    "Sociologie",
    "Sociología",
    "社会学",
  ],
  anthropology: [
    "علم الإنسان",
    "Anthropology",
    "Anthropologie",
    "Antropología",
    "人类学",
  ],
  politics: [
    "العلوم السياسية",
    "Political science",
    "Science politique",
    "Ciencia política",
    "政治学",
  ],
  music: ["الموسيقى", "Music", "Musique", "Música", "音乐"],
  navy: [
    "العلوم البحرية",
    "Naval science",
    "Sciences navales",
    "Ciencias navales",
    "海军学",
  ],
};
const detailed = {
  B: "philosophy",
  BF: "psychology",
  CC: "archaeology",
  G: "geography",
  GN: "anthropology",
  HM: "sociology",
  HE: "transportStudies",
  J: "politics",
  M: "music",
  QA: "math",
  QC: "physics",
  QD: "chemistry",
  QH: "biology",
  QK: "biology",
  QL: "biology",
  RA: "publicHealth",
  RS: "pharmacy",
  RT: "nursing",
  Z: "libraries",
  V: "navy",
};
const classification = Object.fromEntries(
  Object.entries(headings).flatMap(([name, str]) =>
    str.split(" ").map((p) => [p, name]),
  ),
);
const cache = new Map();
function topic(code) {
  if (cache.has(code)) return cache.get(code);
  const key = code.match(/^[A-Z]+/)?.[0] || "";
  let group = classification[key] || classification[key[0]] || "other";
  let subject = detailed[key];
  if (/^QA7[56]/.test(code)) {
    group = "technology";
    subject = "computing";
  }
  if (/^(?:P87|PN4699)/.test(code)) group = "media";
  if (/^GE/.test(code)) group = "environment";
  if (/^GV557/.test(code)) group = "sports";
  if (/^(GV1580|PN(?:15|16|19|20))/.test(code)) group = "arts";
  if (/^(?:GV181\.35|TX901)/.test(code)) group = "tourism";
  const id = subject || group;
  const result = { group, id, words: fold(subjects[id].join(" ")) };
  cache.set(code, result);
  return result;
}
const reviews = {
  double: [
    "تحكيم مزدوج التعمية",
    "double-anonymous review",
    "évaluation en double aveugle",
    "revisión por pares de doble anonimato",
    "双匿名评审",
  ],
  single: [
    "تحكيم أحادي التعمية",
    "single-anonymous review",
    "évaluation en simple aveugle",
    "revisión por pares de anonimato simple",
    "单匿名评审",
  ],
  open: [
    "تحكيم مفتوح",
    "open peer review",
    "évaluation ouverte par les pairs",
    "revisión por pares abierta",
    "开放同行评审",
  ],
  peer: [
    "تحكيم علمي",
    "peer review",
    "évaluation par les pairs",
    "revisión por pares",
    "同行评审",
  ],
  editor: [
    "مراجعة تحريرية",
    "editorial review",
    "évaluation éditoriale",
    "revisión editorial",
    "编辑审查",
  ],
};
const codes = ["ar", "en", "fr", "es", "zh"];
const names = codes.map(
  (code) => new Intl.DisplayNames([code], { type: "language" }),
);
const lists = codes.map((code) => new Intl.ListFormat(code));
export function journalBrief(row, i) {
  const fields = lists[i].format(
    row.topics.map((id) => subjects[id][i].toLocaleLowerCase(codes[i])),
  );
  const langs = lists[i].format(row.languages.map((code) => names[i].of(code)));
  const method = reviews[row.review]?.[i];
  return [
    "دورية مفتوحة الوصول. تشمل مجالاتها " +
      fields +
      ". تستقبل أبحاثًا ب" +
      langs +
      "." +
      (method ? " وتعتمد الدورية على " + method + "." : ""),
    "This open-access journal covers " +
      fields +
      ". It accepts submissions in " +
      langs +
      (method ? " and uses " + method : "") +
      ".",
    "Cette revue en libre accès porte sur " +
      fields +
      ". Elle accepte les manuscrits en " +
      langs +
      "." +
      (method ? " La revue pratique une " + method + "." : ""),
    "Esta revista de acceso abierto abarca " +
      fields +
      ". Acepta artículos en " +
      langs +
      "." +
      (method ? " Aplica un proceso de " + method + "." : ""),
    "这份开放获取期刊涵盖" +
      fields +
      "。接受的投稿语言有" +
      langs +
      "。" +
      (method ? "采用" + method + "。" : ""),
  ][i];
}
const distinct = (xs) => [...new Set(xs)];
export function journalRow([
  uid,
  title,
  alt,
  publisher,
  country,
  ror,
  issn,
  url,
  keywords,
  lcc,
  subjects,
  languages,
  review,
]) {
  const topics = lcc.map(topic);
  return {
    uid,
    title,
    alt,
    publisher,
    country,
    ror,
    issn,
    url,
    keywords,
    subjects,
    languages,
    review,
    topics: distinct(topics.map((x) => x.id)),
    sectors: distinct(topics.map((x) => x.group)),
    type: ror ? "linked" : "otherPublisher",
    words: fold(
      [
        title,
        alt,
        publisher,
        keywords,
        subjects,
        ...issn,
        ...issn.map((x) => x.replace("-", "")),
        ...topics.map((x) => x.words),
      ].join(" "),
    ),
  };
}
let data;
async function download() {
  const response = await fetch("./indices/academic-journals.bin");
  if (!response.ok) throw Error("Missing journals");
  const { rows } = await new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
  if (!rows?.length) throw Error("Invalid journal index");
  let start = performance.now();
  for (let i = 0; i < rows.length; i++) {
    rows[i] = journalRow(rows[i]);
    if (i % 100 === 0 && performance.now() - start > 15) {
      if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
      else await new Promise((resolve) => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
  return rows;
}
export function loadJournals() {
  return (data ??= download().catch((error) => {
    data = undefined;
    throw error;
  }));
}
