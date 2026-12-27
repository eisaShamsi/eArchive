import { translation } from "./media.js";
import { language3 } from "./advanced.js";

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
// A request for a bibliography describes the output, not words required in
// the source. Consume only a recognised leading frame, never quoted text.
const literatureFormats = {
  book: ["book", "ebook"],
  study: ["journal", "research", "thesis", "report"],
  report: ["report"],
  reference: [
    "book",
    "ebook",
    "journal",
    "research",
    "thesis",
    "report",
    "reference",
    "manual",
  ],
};
const materials = new Map(
  Object.entries({
    book: "كتب books",
    study: "دراسات ابحاث بحوث مقالات articles studies papers",
    report: "تقارير reports",
    reference: "مراجع مصادر references sources literature",
  }).flatMap(([kind, names]) => names.split(" ").map((n) => [n, kind])),
);

// Use the same language names as the advanced form. Do not treat a two- or
// three-letter word in a research question as a language code.
function publicationLanguage(key) {
  if (!key || key.length < 4) return;
  if (/^[ء-ي]/.test(key)) {
    key = key.replace(/^ال/, "").replace(/ه$/, "ة");
    if (key === "انكليزية") key = "انجليزية";
    key = "ال" + key;
  }
  return language3(key);
}

// A single date needs an explicit publication cue. A bare year may be
// part of an event or title. Keep before/after exclusive as in the reader.
function publicationDates(keys, pos, published) {
  const relation = keys[pos++];
  if (/^(?:عامي?|سنه|سنتي|year)$/.test(keys[pos])) pos++;
  const year = keys[pos++]?.match(/^([1-9]\d{3})م?$/)?.[1];
  if (!year) return;
  if (/^(?:من|بين|from|between)$/.test(relation)) {
    const between = relation === "بين" || relation === "between";
    // The Arabic conjunction may be attached to the second year.
    const link = between ? /^(?:و|and)$/ : /^(?:الي|حتي|to|through)$/;
    const attached = between && /^و\d/.test(keys[pos]);
    if (!attached && !link.test(keys[pos++])) return;
    if (/^(?:عام|سنه|year)$/.test(keys[pos])) pos++;
    const to = keys[pos++]
      ?.slice(attached ? 1 : 0)
      .match(/^([1-9]\d{3})م?$/)?.[1];
    if (to && year <= to) return { end: pos, from: year, to };
  }
  if (!published) return;
  if (/^(?:سنه|عام|في|in)$/.test(relation))
    return { end: pos, from: year, to: year };
  if (/^(?:منذ|since)$/.test(relation)) return { end: pos, from: year };
  if (/^(?:بعد|after)$/.test(relation) && year !== "9999")
    return { end: pos, from: String(+year + 1) };
  if (/^(?:قبل|before)$/.test(relation))
    return { end: pos, to: String(+year - 1) };
}

export function literatureRequest(text) {
  const tokens = [...text.matchAll(/"[^"]*"\S*|«[^»]*»\S*|“[^”]*”\S*|\S+/gu)];
  const keys = tokens.map(([word]) =>
    /^["«“\uE000]/u.test(word)
      ? "#"
      : fold(word).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) & 15)),
  );
  const filters = {};
  function modifier(start, adjective = false) {
    let pos = start;
    if (keys[pos] === "التي") pos++;
    const published =
      /^(?:(?:ال)?(?:منشوره|صادره)|نشرت|صدرت|published|issued)$/.test(
        keys[pos],
      );
    if (published) pos++;
    else if (pos !== start) return;
    const key = keys[pos];
    if (!key) return;
    const explicit = /^(?:باللغه|in)$/.test(key);
    if (adjective || explicit || key.startsWith("بال")) {
      const language = publicationLanguage(
        explicit ? keys[pos + 1] : key.replace(/^ب(?=ال)/, ""),
      );
      if (language) return { end: pos + (explicit ? 2 : 1), language };
    }
    return publicationDates(keys, pos, published);
  }
  function accept({ end, ...values }) {
    if (values.language ? filters.language : filters.from || filters.to)
      return false;
    Object.assign(filters, values);
    return true;
  }
  let i = 0;
  function take(pattern) {
    const match = keys.slice(i).join(" ").match(pattern);
    if (!match) return false;
    i += match[0].trim().split(" ").length;
    return true;
  }
  // Recognise polite wrappers only when a material noun follows. No
  // substitutions are made inside the original subject or a quoted title.
  take(
    /^(?:من فضلك|رجاء|ارجو|هل (?:يمكنك|تستطيع)(?: ان)?|(?:can|could|would) you) /,
  );
  take(/^please /);
  const provide = take(/^(?:زودني|تزويدي|امدني|provide(?: me)? with) /);
  const command =
    provide ||
    take(
      /^(?:(?:احصر|احص|اكتب|اجمع|اعرض|اذكر|قدم|اعطني|اقترح|اقتراح|رشح|اوجد|ابحث|اريد|احتاج|ما هي|ما)(?: لي)?(?: عن| الي)?|(?:list|find|show|give|recommend|suggest|provide)(?: me)?|where can i find|i (?:need|am looking for)) /,
    );
  // A question such as "What are books made of?" still needs a topic cue.
  if (!command) take(/^(?:what are|what|which) /);
  const list =
    take(/^(?:قايمه|حصر|a list of|(?:a )?bibliography of) /) ||
    (provide && take(/^بقايمه /));
  if ((provide || list) && keys[i]?.startsWith("ب")) {
    const bare = keys[i].slice(1);
    if (
      materials.has(bare.replace(/^ال/, "")) ||
      /^(?:اهم|ابرز|افضل|جميع)$/.test(bare)
    )
      keys[i] = bare;
  }
  take(/^(?:كل|جميع|اهم|ابرز|افضل|all|some) /);
  take(/^the /);
  take(/^(?:key|main|relevant|major|most important) /);
  // A source descriptor is meaningful only immediately beside a recognised
  // format. In "books about academic writing" it belongs to the subject.
  const descriptor = /^(?:academic|scholarly|scientific|research|journal)$/;
  const materialAt = (at) => materials.has(keys[at]?.replace(/^ال/, ""));
  function sourceAt(at) {
    return materialAt(at) || (descriptor.test(keys[at]) && materialAt(at + 1));
  }
  if (sourceAt(i + 1)) {
    const language = publicationLanguage(keys[i]);
    if (language) {
      filters.language = language;
      i++;
    }
  }
  const first = descriptor.test(keys[i]) && materialAt(i + 1) ? i + 1 : i;
  const kinds = new Set();
  while (i < keys.length) {
    if (descriptor.test(keys[i]) && materialAt(i + 1)) i++;
    const kind = materials.get(keys[i].replace(/^ال/, ""));
    if (!kind) break;
    kinds.add(kind);
    i++;
    if (/^(?:ال)?(?:علميه|اكاديميه|بحثيه)$/.test(keys[i])) i++;
    if (keys[i] === "و" || keys[i] === "and") {
      if (!sourceAt(i + 1)) return null;
      i++;
    } else if (
      /^و./.test(keys[i]) &&
      materials.has(keys[i].replace(/^و(?:ال)?/, ""))
    )
      keys[i] = keys[i].slice(1);
    else if (!/[،,]$/.test(tokens[i - 1][0])) break;
  }
  if (!kinds.size) return null;
  take(/^(?:فقط|only) /);
  for (let item; (item = modifier(i, true));) {
    if (!accept(item)) return null;
    i = item.end;
  }
  if (filters.language) take(/^(?:فقط|only) /);
  const verb = take(
    /^(?:(?:التي |الذي )?(?:تناقش|ناقشت|تتناول|تناولت|تبحث|بحثت|تدرس|تغطي|تشرح|تعالج|تتحدث|تحدثت|تتطرق|تطرقت|تدور|تخص|تتعلق|المتعلقه|الصادره)|(?:that |which )?(?:discuss|address|cover|examine|explore|investigate)|discussing|covering|examining|dealing with|related to|should i (?:read|consult)) /,
  );
  const attached = verb && /^(?:تتعلق|المتعلقه)$/.test(keys[i - 1]);
  const separate = attached && take(/^ب /);
  const on = take(
    /^(?:عن|حول|بشان|بخصوص|في|الي|on|about|concerning|regarding) /,
  );
  const topic =
    take(/^(?:موضوع|بموضوع|مساله|the topic of|the subject of) /) ||
    (on && keys[i - 1] === "في" && take(/^مجال /));
  if (!(command || list || verb || on || topic) || i >= tokens.length)
    return null;
  if (
    !verb &&
    !on &&
    !topic &&
    kinds.size === 1 &&
    /^(?:ال)?(?:مصادر|sources)$/.test(keys[first])
  )
    return null;
  // Peel complete trailing clauses only, leaving the subject unmodified,
  // including quoted titles and the pilot's literal placeholders.
  let end = tokens.length;
  if (/^[؟?!]+$/u.test(tokens[end - 1][0])) end--;
  const initialEnd = end;
  for (;;) {
    let match;
    // At most eight tokens, e.g. التي نشرت بين عام 2000 و عام 2010.
    for (let j = Math.max(i + 1, end - 8); j < end; j++) {
      const item = modifier(j);
      if (item?.end === end) {
        if (!accept(item)) return null;
        match = j;
        break;
      }
    }
    if (!match) break;
    end = match;
    if (/^[،,]$/u.test(tokens[end - 1][0])) end--;
  }
  // Detach the preposition only after an explicit relation, e.g. تتعلق
  // بالتعليم. Leave names such as بيروت and ordinary subjects intact.
  const prefix =
    attached && !separate && !topic && !on
      ? tokens[i][0].match(/^ب[ـ\p{M}]*(?=ال)/u)?.[0].length || 0
      : 0;
  const subject = text
    .slice(tokens[i].index + prefix, tokens[end]?.index)
    .trim()
    .replace(end < initialEnd ? /[،,؟?!]+$/u : /[؟?!]+$/u, "")
    .trim();
  if (!subject || !/[\p{L}\p{N}\uE000]/u.test(subject)) return null;
  return {
    subject,
    formats: [...new Set([...kinds].flatMap((k) => literatureFormats[k]))],
    ...filters,
  };
}

// Equivalent labels only. Related national development literature is
// catalogued separately and is never an automatic full-text match.
export const subjectVocabulary = {
  nationalStrategy: [
    "التخطيط الوطني الاستراتيجي",
    "التخطيط الاستراتيجي الوطني",
    "national strategic planning",
    "strategic national planning",
    "التخطيط الاستراتيجي القومي",
    "التخطيط القومي الاستراتيجي",
    "التخطيط الاستراتيجي على المستوى الوطني",
    "strategic planning at the national level",
    "planification stratégique nationale",
    "planificación estratégica nacional",
  ],
  nationalDevelopment: [
    "التخطيط الإنمائي الوطني",
    "التخطيط التنموي الوطني",
    "التخطيط الوطني للتنمية",
    "التخطيط للتنمية الوطنية",
    "national development planning",
    "planification du développement national",
  ],
};
const subjectIndex = new Map(
  Object.values(subjectVocabulary).flatMap((group) =>
    group.map((s) => [fold(s), group]),
  ),
);
export function subjectLabels(subject) {
  return subjectIndex.get(fold(subject));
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
  const group =
    subjectLabels(subject) || equivalents.find((names) => names.includes(name));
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
  const request = literatureRequest(text);
  if (request)
    return { ...subjectTerms(request.subject), formats: request.formats };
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
