// Display-only prose. Never copy a generated description into the source
// abstract, search index, citation, saved record or corroboration evidence.
import { language2 } from "./advanced.js";
import { locales, translations } from "./ui-language.js";

const dictionary = new Map(translations.map((row) => [row[0], row]));
const displayNames = new Map();
function nameOf(code, locale, type) {
  if (!code) return "";
  const key = locale + type;
  if (!displayNames.has(key))
    displayNames.set(
      key,
      new Intl.DisplayNames([locale], { type, fallback: "none" }),
    );
  return displayNames.get(key).of(code) || "";
}

const typeNames = {
  book: "كتاب",
  ebook: "كتاب إلكتروني",
  records: "سجل أرشيفي",
  journal: "الدوريات والمجلات والمقالات",
  research: "أبحاث ومواد علمية",
  manuscript: "مخطوطة",
  newspaper: "صحيفة",
  magazine: "مجلة",
  report: "تقرير",
  image: "صورة",
  photograph: "الصور الفوتوغرافية",
  audio: "تسجيل صوتي",
  video: "فيديو",
};
const phrases = {
  subjects: [
    "من موضوعات السجل {0}.",
    "The record is indexed under {0}.",
    "La notice est indexée sous {0}.",
    "La ficha está indexada bajo {0}.",
    "本条目的主题包括{0}。",
  ],
  attributed: [
    "يسجّل الفهرس «{0}» باسم {1}.",
    "The catalogue credits “{0}” to {1}.",
    "Le catalogue attribue « {0} » à {1}.",
    "El catálogo atribuye «{0}» a {1}.",
    "目录将《{0}》的作者列为{1}。",
  ],
  classified: [
    "يَرِد «{0}» ضمن فئة «{1}».",
    "The catalogue lists “{0}” under “{1}”.",
    "Le catalogue classe « {0} » dans la catégorie « {1} ».",
    "El catálogo clasifica «{0}» en la categoría «{1}».",
    "目录将《{0}》归入“{1}”类。",
  ],
  listed: [
    "عنوان المادة في الفهرس «{0}».",
    "The listed title is “{0}”.",
    "Le titre indiqué est « {0} ».",
    "El título registrado es «{0}».",
    "目录所列标题为《{0}》。",
  ],
  alternate: [
    "من عناوين المادة أيضًا «{0}».",
    "An alternative title is “{0}”.",
    "La notice donne aussi le titre « {0} ».",
    "Otro título registrado es «{0}».",
    "另一个标题为《{0}》。",
  ],
  edition: [
    "ترد طبعة «{0}» ضمن فئة «{1}».",
    "This edition from {0} is listed under “{1}”.",
    "Cette édition de {0} est classée dans la catégorie « {1} ».",
    "Esta edición de {0} está clasificada en «{1}».",
    "该版本由{0}出版，归入“{1}”类。",
  ],
  held: [
    "يَرِد السجل في «{0}» بالمعرّف {1}.",
    "The entry in {0} carries the identifier {1}.",
    "La notice de {0} porte l’identifiant {1}.",
    "La ficha de {0} lleva el identificador {1}.",
    "该条目在{0}中的标识符为{1}。",
  ],
  usedCopy: [
    "تصف «{0}» حالة النسخة المستعملة من «{1}» بأنها «{2}».",
    "{0} lists a used copy of “{1}” in the “{2}” condition category.",
    "{0} classe l’exemplaire d’occasion de « {1} » dans la catégorie « {2} ».",
    "{0} clasifica el ejemplar de segunda mano de «{1}» en la categoría «{2}».",
    "{0}将《{1}》二手本的品相标为“{2}”。",
  ],
  grouped: [
    "يفهرس «{0}» المادة ضمن «{1}».",
    "The entry from {0} falls under “{1}”.",
    "La notice de {0} relève de la catégorie « {1} ».",
    "La ficha de {0} pertenece a la categoría «{1}».",
    "来自{0}的条目属于“{1}”类。",
  ],
  dated: [
    "مصدر السجل «{0}»، والتاريخ المدرج {1}.",
    "The record from {0} lists the date as {1}.",
    "La notice de {0} indique la date {1}.",
    "La ficha de {0} indica la fecha {1}.",
    "来自{0}的条目标注的日期为{1}。",
  ],
  publisher: [
    "الناشر {0}",
    "Publisher {0}",
    "Éditeur {0}",
    "Editorial {0}",
    "出版方为{0}",
  ],
  source: ["المصدر {0}", "Source {0}", "Source {0}", "Fuente {0}", "来源为{0}"],
  reference: [
    "المرجع {0}",
    "Reference {0}",
    "Référence {0}",
    "Referencia {0}",
    "编号为{0}",
  ],
  date: [
    "التاريخ المدرج {0}",
    "Listed date {0}",
    "Date indiquée {0}",
    "Fecha registrada {0}",
    "记录日期为{0}",
  ],
  unknown: [
    "لا يتضمن السجل بيانات كافية لوصف المادة.",
    "The record has too little information to describe the item.",
    "La notice manque de données pour décrire le document.",
    "La ficha carece de datos suficientes para describir el material.",
    "本条目的资料不足，无法描述其内容。",
  ],
};

function field(value) {
  if (typeof value !== "string" && !Number.isFinite(value)) return "";
  const text = String(value).trim().replace(/\s+/gu, " ");
  return /^(?:https?:\/\/\S+|unknown|n\/?a|null|undefined|غير محدد|غير معروف|مجهول|دون تاريخ|[-.؟—]+)$/i.test(
    text,
  )
    ? ""
    : text;
}

// Prefer a complete sentence, otherwise cut at a word or Unicode boundary.
export function shorten(text, limit) {
  if (text.length <= limit) return text;
  let part = text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "");
  const ends = [...part.matchAll(/[.!?؟](?=\s)|[。！？]/gu)];
  if (ends.length && ends.at(-1).index >= 36)
    return part.slice(0, ends.at(-1).index + 1);
  const space = part.lastIndexOf(" ");
  if (space > part.length * 0.7) part = part.slice(0, space);
  return part.trimEnd() + "…";
}

export function catalogueDescription(r, locale, compact = false) {
  const index = Math.max(locales.indexOf(locale), 0);
  locale = locales[index];
  const phrase = (key, ...args) =>
    phrases[key][index].replace(/\{(\d+)\}/g, (_, n) => args[n]);
  const local = (text) => dictionary.get(text)?.[index] || text;
  const title = field(r.title);
  const format = field(r.format) || field(r.type);
  const type = Object.hasOwn(typeNames, format)
    ? typeNames[format]
    : field(r.type);
  const category = field(r.category);
  const year = field(r.dateRange) || field(r.year);
  const author = field(r.author);
  const publication = [
    "book",
    "ebook",
    "thesis",
    "journal",
    "research",
    "translations",
    "الكتب",
  ].includes(format);
  const mark =
    !publication && /^[A-Z]+(?:[ ./-]+[A-Z]+)*[ ./-]+\d/.test(author)
      ? author
      : "";
  const reference =
    field(r.reference) ||
    mark ||
    field(r.doi) ||
    field(r.code) ||
    field(r.isbn);
  const publisher = publication ? field(r.publisher) : "";
  const source =
    field(r.source) || field(r.refs?.[0]?.[0]) || field(r.repository);
  const alternate = field(r.alternate);
  const seen = new Set([
    title,
    year,
    source,
    author,
    reference,
    category,
    type,
  ]);
  const topics = Array.isArray(r.subjects)
    ? r.subjects.slice(0, 6).map(field)
    : [];
  const subjects = [...new Set(topics.filter((t) => t && !seen.has(t)))].slice(
    0,
    compact ? 2 : 4,
  );
  const parts = [];
  if (subjects.length)
    parts.push(
      phrase(
        "subjects",
        subjects
          .map((v) => shorten(local(v), 66))
          .join(["، ", ", ", ", ", ", ", "、"][index]),
      ),
    );
  const offer =
    r.condition === "used" && r.offers?.length === 1 ? r.offers[0] : null;
  const seller = field(offer?.[0]);
  const condition = field(offer?.[6]);
  const used = new Set();
  if (title && seller && condition && !parts.length) {
    parts.push(
      phrase(
        "usedCopy",
        shorten(seller, 40),
        shorten(title, compact ? 62 : 120),
        shorten(local(condition), 35),
      ),
    );
    used.add(seller);
  }
  if (compact && !parts.length) {
    if (alternate && alternate !== title)
      parts.push(phrase("alternate", shorten(alternate, 100)));
    else if (
      publisher &&
      category &&
      category !== title &&
      publisher !== title &&
      publisher !== year &&
      !/^\d+$/.test(publisher)
    ) {
      parts.push(
        phrase("edition", shorten(publisher, 68), shorten(local(category), 54)),
      );
      used.add(publisher);
    } else if (
      source &&
      source !== title &&
      reference &&
      reference !== source &&
      reference !== title
    ) {
      parts.push(
        phrase("held", shorten(local(source), 56), shorten(reference, 60)),
      );
      used.add(source);
      used.add(reference);
    } else if (source && source !== title && year && source !== year) {
      parts.push(
        phrase("dated", shorten(local(source), 68), shorten(year, 50)),
      );
      used.add(source);
      used.add(year);
    } else if (
      source &&
      source !== title &&
      (category || type) &&
      (category || type) !== title &&
      (category || type) !== source
    ) {
      parts.push(
        phrase(
          "grouped",
          shorten(local(source), 64),
          shorten(local(category || type), 64),
        ),
      );
      used.add(source);
    }
  }
  if (title && ((!compact && !(condition && seller)) || !parts.length)) {
    const name = shorten(title, compact ? 76 : 144);
    // Many archival providers store their shelfmark or date in "author".
    if (
      publication &&
      author &&
      author !== title &&
      author !== reference &&
      author !== year &&
      !/^\d+$/.test(author)
    )
      parts.push(phrase("attributed", name, shorten(author, 72)));
    else if ((category || type) && (category || type) !== title)
      parts.push(
        phrase("classified", name, shorten(local(category || type), 68)),
      );
    else parts.push(phrase("listed", name));
  }
  if (!compact && alternate && alternate !== title)
    parts.push(phrase("alternate", shorten(alternate, 110)));
  const facts = [];
  if (year && !used.has(year)) facts.push(phrase("date", shorten(year, 50)));
  if (reference && reference !== title && !used.has(reference))
    facts.push(phrase("reference", shorten(reference, 72)));
  if (
    publisher &&
    publisher !== title &&
    publisher !== source &&
    publisher !== year &&
    !used.has(publisher)
  )
    facts.push(phrase("publisher", shorten(publisher, 70)));
  if (
    source &&
    source !== title &&
    source !== year &&
    source !== reference &&
    !used.has(source)
  )
    facts.push(phrase("source", shorten(local(source), 80)));
  if (/^[A-Za-z]{2}$/.test(field(r.country)))
    facts.push(nameOf(field(r.country).toUpperCase(), locale, "region"));
  const language = language2(field(r.language));
  if (language) facts.push(nameOf(language, locale, "language"));
  const line = facts.filter(Boolean).join(" · ");
  if (line) parts.push(line);
  return shorten(
    parts.join(index === 4 ? "" : " ") || phrase("unknown"),
    compact ? 185 : 620,
  );
}

// Only the page index can attest to a text match. A query, expanded alias,
// title or search suggestion is never a substitute for a recorded hit.
export function indexedOverview(passages, locale) {
  if (!Array.isArray(passages) || !passages.length) return;
  const pages = new Set();
  const forms = new Map();
  for (const hit of passages) {
    if (!Number.isSafeInteger(hit?.page) || hit.page < 1) continue;
    pages.add(hit.page);
    const term = field(hit.term);
    if (term && forms.size < 2 && !forms.has(term.toLowerCase()))
      forms.set(term.toLowerCase(), shorten(term, 42));
  }
  if (!pages.size) return;
  const i = Math.max(0, locales.indexOf(locale));
  const join = ["، ", ", ", ", ", ", ", "、"][i];
  const words = [...forms.values()].join(join);
  const lead = words
    ? [
        `من الصيغ المطابقة في النص المفهرس «${words}». `,
        `Indexed matches include “${words}”. `,
        `Le texte indexé contient notamment « ${words} ». `,
        `El texto indexado incluye «${words}». `,
        `索引文本匹配项包括“${words}”。`,
      ][i]
    : "";
  const sequence =
    [...pages]
      .sort((a, b) => a - b)
      .slice(0, 4)
      .join(join) + (pages.size > 4 ? " …" : "");
  const count = pages.size;
  const positions = [
    `عدد الصفحات المطابقة ${count} (${sequence}).`,
    `${count} matching page${count === 1 ? "" : "s"} (${sequence}).`,
    `${count} page${count === 1 ? "" : "s"} avec correspondance (${sequence}).`,
    `${count} página${count === 1 ? "" : "s"} con coincidencias (${sequence}).`,
    `共${count}页匹配（${sequence}）。`,
  ][i];
  return lead + positions;
}
