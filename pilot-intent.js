// Independent page-search pilot. Data comes only from packaged, same-site
// indexes. Never fall back to discover(): that path can send the question out.
import { archivalHeadings } from "./archival-headings.js";
import { language3 } from "./advanced.js";
import { questionIntent, questionPair } from "./question-intent.js";
import { authorityFor } from "./name-authority.js";
import { fold, literatureRequest, subjectVocabulary } from "./search-intent.js";
import { placeFor } from "./places.js";
import { packagedTopic, usableName } from "./topic-names.js";
import { worldPlaceById, worldPlaceFor } from "./world-places.js";

// Editorial links into GeoNames where unqualified, folded keys collide.
// Preserve the distinction between the city عمّان and the country عُمان.
const places = new Map([
  ["عمّان", "250441"],
  ["عَمّان", "250441"],
  ["عَمَّان", "250441"],
  ["amman", "250441"],
  ["عُمان", "286963"],
  ["عُمَان", "286963"],
  ["سلطنة عمان", "286963"],
  ["muscat", "287286"],
  ["مسقط", "287286"],
  ["بيروت", "276781"],
  ["beirut", "276781"],
  ["beyrouth", "276781"],
]);
const ids = { Q406: "745044", Q84: "2643743", Q878: "290557" };
// Small bilingual subject vocabulary for historical sources. This supplements
// exact authority names and never turns a connected entity into an alias.
const vocab = [
  ...Object.values(subjectVocabulary),
  ["سفن", "السفن", "سفينة", "ships", "ship", "steamers", "vessels", "navires"],
  [
    "الملاحة البحرية",
    "الملاحة",
    "النقل البحري",
    "shipping",
    "maritime",
    "steamers",
    "sailing",
    "navigation maritime",
  ],
  ["اللؤلؤ", "لؤلؤ", "pearls", "pearl", "perles"],
  [
    "الخليج العربي",
    "بحر الخليج",
    "خليج فارس",
    "الخليج الفارسي",
    "Arabian Gulf",
    "Persian Gulf",
    "golfe Persique",
  ],
  [
    "قلعة بهلا",
    "قلعة بهلاء",
    "حصن بهلا",
    "حصن بهلاء",
    "Bahla Fort",
    "Bahla Castle",
    "Fort de Bahla",
  ],
  ["أبوظبي", "أبو ظبي", "Abu Dhabi"],
  ["الشارقة", "الشارجة", "Sharjah", "Sharga", "Charjah"],
  ["ابن رشد", "Averroes", "Ibn Rushd"],
];
const words = new Map(
  vocab.flatMap((forms) => forms.map((term) => [fold(term), forms])),
);

const maxPhrase = Math.max(
  ...[...words.keys()].map((name) => name.split(" ").length),
);

function uniqueAliases(values, term) {
  const seen = new Set([fold(term)]);
  return values
    .filter((v) => {
      if (!usableName(v) || /^[A-Za-z]{1,2}$/.test(v)) return false;
      const key = fold(v);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8);
}

function literal(term) {
  return { term, aliases: [], historical: [] };
}

async function resolve(term, signal) {
  signal?.throwIfAborted();
  const key = fold(term);
  const placeId = places.get(term.toLowerCase());
  if (key === "عمان" && !placeId) return { ...literal(term), ambiguous: true };
  if (words.has(key))
    return { ...literal(term), aliases: uniqueAliases(words.get(key), term) };
  const uae = await placeFor(term);
  if (uae?.aliases?.length) return { ...literal(term), ...uae };
  const topic = !placeId && (await packagedTopic(term));
  signal?.throwIfAborted();
  if (topic?.ambiguous) return { ...literal(term), ambiguous: true };
  const id = placeId || ids[topic?.entity];
  // Retain the existing curated topic / place disambiguations. Consult the
  // wider name authority before guessing that an unknown name is a place.
  if (!topic?.entity && !id) {
    const record = await authorityFor(term, signal);
    signal?.throwIfAborted();
    if (record) {
      const aliases = uniqueAliases(record.aliases, term);
      // Diacritics can fold into the same posting (Āl Bū ↔ Al Bu). Retain
      // the original spelling in the historical note without a duplicate hit.
      const keys = new Set(aliases.map(fold));
      return {
        ...record,
        term,
        aliases,
        historical: record.historical.filter((v) => keys.has(fold(v))),
      };
    }
  }
  const geo = id
    ? await worldPlaceById(id, "en", signal, key)
    : await worldPlaceFor(term, "en", signal);
  signal?.throwIfAborted();
  const { labels = {}, variants = {} } = topic || {};
  if (topic?.entity && geo && !id) {
    // Only combine independently matched authorities if a second name agrees.
    const candidates = new Set(
      [labels.en, labels.mul, labels.ar, labels.fr, ...(variants.en || [])]
        .filter(Boolean)
        .map(fold),
    );
    if (!geo.aliases.some((a) => candidates.has(fold(a))))
      return { ...literal(term), ambiguous: true };
  }
  // The historical name of Amman also denotes a contemporary US city.
  // Without temporal/place context, do not broaden all hits to Philadelphia.
  const names = (geo?.aliases || []).filter(
    (a) => !(geo.place === "250441" && fold(a) === "philadelphia"),
  );
  const aliases = uniqueAliases(
    [
      labels.en,
      labels.mul,
      labels.ar,
      ...names,
      labels.fr,
      ...(variants.en || []).slice(0, 2),
      ...(variants.ar || []).slice(0, 1),
      labels.es,
      labels.de,
      labels.tr,
      labels.fa,
      labels.ru,
      labels.hi,
      labels.zh,
    ],
    term,
  );
  return {
    term,
    aliases,
    historical: aliases.filter((v) => geo?.historical.includes(v)),
    ...(topic?.entity ? { entity: topic.entity } : {}),
    ...(geo?.place ? { place: geo.place } : {}),
  };
}

const material = new Map(
  Object.entries({
    book: "كتاب كتب مجلد مجلدات book books volume volumes livre livres libro libros livro livros buch bücher",
    newspaper:
      "صحيفة صحف جريدة جرائد newspaper newspapers journaux periódico periódicos jornal jornais zeitung zeitungen",
    magazine:
      "مجلة مجلات دورية دوريات magazine magazines periodical periodicals journal journals revue revues revista revistas zeitschrift zeitschriften",
    records:
      "وثيقة وثائق مراسلة مراسلات سجل سجلات document documents records correspondence documento documentos dokument dokumente",
    manuscript:
      "مخطوط مخطوطة مخطوطات manuscript manuscripts manuscrit manuscrits manuscrito manuscritos handschrift handschriften",
    report:
      "تقرير تقارير report reports rapport rapports informe informes bericht berichte",
  }).flatMap(([kind, names]) => names.split(" ").map((n) => [fold(n), kind])),
);

function dates(text, plan, notes, bibliography) {
  function bounds(lo, hi) {
    if (lo !== undefined) plan.from = Math.max(lo, plan.from ?? 0);
    if (hi !== undefined) plan.to = Math.min(hi, plan.to ?? 9999);
    return " ";
  }
  const year = "(\\d{3,4})م?(?![\\p{L}\\d])";
  const prefix = "(?<![\\p{L}\\d])";
  const range = new RegExp(
    prefix +
      "(?:(?:من|بين|from|between|entre|zwischen|de|von)\\s+)?(?:(?:عامي?|سنتي|سنة|الأعوام)\\s+)?" +
      year +
      "(?:\\s*[-–—]\\s*|\\s+(?:و|حتى|[إا]لى|and|to|through|et|y|e|und|a|à|bis)\\s*)(?:(?:عام|سنة)\\s+)?" +
      year,
    "giu",
  );
  text = text.replace(range, (_, a, b) => bounds(+a, +b));
  const month = new RegExp(
    prefix +
      "(?:(?:في|يوم|بتاريخ|لشهر)\\s+)?(?:\\d{1,2}\\s+)?(?:يناير|فبراير|مارس|أبريل|إبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر)\\s+" +
      year,
    "gu",
  );
  text = text.replace(month, (_, n) => {
    notes.add("اقتصر مرشّح التاريخ على السنة. راجع الشهر واليوم في الأصل.");
    return bounds(+n, +n);
  });
  const relative = new RegExp(
    prefix +
      "(?:و(?=[ء-ي]))?(قبل|بعد|منذ|من|[إا]لى|حتى|before|after|since|from|until|through|in|avant|après|apres|depuis|en|antes de|después de|desde|hasta|vor|nach|seit|im jahr|في|لعام|عام|سنة)\\s+(?:(?:عام|سنة|the year)\\s+)?" +
      year,
    "giu",
  );
  text = text.replace(relative, (match, word, number) => {
    // The bibliography parser already separated explicit publication dates.
    // Single years left in its topic can identify events, e.g. an oil crisis.
    if (bibliography) return match;
    const n = +number;
    switch (word.toLowerCase()) {
      case "قبل":
      case "avant":
      case "antes de":
      case "vor":
      case "before":
        return bounds(undefined, n - 1);
      case "بعد":
      case "après":
      case "apres":
      case "después de":
      case "nach":
      case "after":
        return bounds(n + 1);
      case "منذ":
      case "من":
      case "since":
      case "depuis":
      case "desde":
      case "seit":
      case "from":
        return bounds(n);
      case "إلى":
      case "الى":
      case "حتى":
      case "hasta":
      case "until":
      case "through":
        return bounds(undefined, n);
      default:
        return bounds(n, n);
    }
  });
  if (plan.from > plan.to)
    notes.add("الفترة الزمنية غير متسقة. راجع سنة البداية والنهاية.");
  if (plan.from || plan.to)
    notes.add("تخص السنوات تاريخ المادة المفهرسة وقد يختلف عن تاريخ الحدث.");
  return text;
}

const separator =
  /^(?:في|عن|حول|بشان|ضمن|بين|الي|خلال|من|and|in|on|about|between|to|from|و|[،,؛;+])$/;
const excluding =
  /^(?:و?(?:استبعد|استثناء|باستثناء|بدون|دون|عدا|ماعدا)|except|exclude|excluding|without|not|sans|sauf|sin|excepto|ohne|außer)$/;
const filler =
  /^(?:اريد|اعرض|ابحث|اوجد|هات|تتناول|تذكر|تتحدث|تخص|find|show|search|give|for|the|me|لي|التي|فقط|only)$/;
function materialFor(token) {
  const key = fold(token || "");
  return (
    material.get(key.replace(/^ال/, "")) ||
    material.get(key.replace(/^و(?:ال)?/, ""))
  );
}

function parse(text, plan, literals, notes) {
  const parts = [];
  let current = [],
    negative = false,
    or = false,
    lastType = false;
  function end() {
    if (current.length)
      parts.push({
        term: current.join(" "),
        or,
        afterSeparator: parts.length > 0,
      });
    if (current.length) or = false;
    current = [];
  }
  const tokens =
    text.match(
      /\uE000\d+\uE001|[\p{L}\p{M}\p{N}]+(?:[-'’./][\p{L}\p{M}\p{N}]+)*|[،,؛;+|]/gu,
    ) || [];
  for (let i = 0; i < tokens.length; i++) {
    let token = tokens[i];

    // Resolve multi-word subject names before a preposition splits them.
    // For example, "الغوص على اللؤلؤ" is a single subject.
    if (!negative && !current.length) {
      for (let n = Math.min(maxPhrase, tokens.length - i); n >= 2; n--) {
        const candidate = tokens.slice(i, i + n).join(" ");
        if (!/[،,؛;+|]/.test(candidate) && words.has(fold(candidate))) {
          token = candidate;
          i += n - 1;
          break;
        }
      }
    }
    const k = fold(token) || token;
    const materialType = materialFor(token);
    const next = fold(tokens[i + 1] || "");
    if (lastType && /^(?:sur|sobre|uber|acerca)$/.test(k)) {
      if (k === "acerca" && next === "de") i++;
      lastType = false;
      continue;
    }
    if (excluding.test(k)) {
      end();
      negative = true;
      continue;
    }
    if (negative && k === "travel" && materialFor(next) === "book") {
      notes.add("ينطبق استبعاد كتب الرحلات على فئة الكتب كلها في هذه العينة.");
      continue;
    }
    if (
      negative &&
      !materialType &&
      !(lastType && /^(?:and|و|or|او)$/.test(k))
    ) {
      notes.add("يقتصر الاستبعاد على أنواع المواد. لم يُطبّق استبعاد الكلمات.");
      negative = false;
      while (i + 1 < tokens.length && !/[،,؛;]/.test(tokens[i + 1])) i++;
      continue;
    }
    if (materialType) {
      end();
      (negative ? plan.excludeTypes : plan.types).push(materialType);
      lastType = true;
      if (negative && materialType === "book" && next === "الرحلات") {
        i++;
        notes.add(
          "ينطبق استبعاد كتب الرحلات على فئة الكتب كلها في هذه العينة.",
        );
      }
      if (!materialFor(next) && !/^(?:and|و|or|او)$/.test(next))
        negative = false;
      continue;
    }
    if (/^(?:او|or|\|)$/.test(k)) {
      end();
      or = !materialFor(next);
      continue;
    }
    // Fold merges the preposition على with the person's name علي.
    if (
      (["comparison", "relations", "commerce"].includes(plan.focus) &&
        /^(?:et|y|und|e|versus|vs|with|مع|مقابل)$/.test(k)) ||
      separator.test(k) ||
      token.replace(/[\u064B-\u065F]/g, "") === "على"
    ) {
      end();
      if (k !== "و" && k !== "and") negative = false;
      continue;
    }
    if (token.startsWith("\uE000")) {
      end();
      parts.push({
        term: literals[Number(token.slice(1, -1))],
        literal: true,
        or,
      });
      or = false;
      continue;
    }
    if (
      !current.length &&
      next &&
      k === "موضوع" &&
      /^(عن|حول|بشان)$/.test(fold(tokens[i - 1] || ""))
    )
      continue;
    if (filler.test(k)) {
      if (/^(?:تتناول|تذكر|تتحدث|تخص|التي)$/.test(k)) end();
      continue;
    }
    if (/^و?(?:ال)?مراجع$/.test(k)) {
      end();
      if (["الطبيه", "العلميه", "التاريخيه"].includes(next)) {
        i++;
        notes.add(
          "العينة غير مصنفة حسب التخصص. تحقّق من مجال المرجع في السجل الأصلي.",
        );
      }
      continue;
    }
    if (
      /^(?:الانجليزيه|الانكليزيه|العربيه|الفرنسيه)$/.test(k) &&
      /^المراجع/.test(fold(tokens[i - 2] || ""))
    ) {
      plan.language = language3(token.replace("الإنكليزية", "الإنجليزية"));
      continue;
    }
    if (
      /^(?:اثر|تاثير|وتاثير|دور|علاقه|impact|effect)$/.test(k) ||
      (k === "اثار" && tokens.slice(i + 1).some((t) => t === "على"))
    ) {
      end();
      if (next === "ظهور" || next === "of") i++;
      notes.add(
        "البحث عن صلة بين الموضوعات يحتاج إلى مراجعة النص لإثبات اتجاه العلاقة.",
      );
      continue;
    }
    if (k === "عليها" && !next && parts.length) continue;
    if (
      lastType &&
      /^(?:البريطانيه|بريطانيه|الامريكيه|امريكيه|الفرنسيه|فرنسيه|المحليه|محليه)$/.test(
        k,
      )
    ) {
      notes.add(
        "لم نتحقّق من جهة إصدار الوثائق. راجع بلد المجموعة والجهة الحافظة.",
      );
      continue;
    }
    if (k === "اخبار" && materialFor(next) === "newspaper") {
      notes.add(
        "لم تُصنّف مواد العدد حسب أبواب الصحيفة. تحقّق من نوع النص في الصفحة.",
      );
      continue;
    }
    if (/^و?اعلانات$/.test(k)) {
      notes.add(
        "تحقّق من نوع الإعلان في صورة الصفحة. لا تفصل العينة الإعلانات عن الأخبار.",
      );
      continue;
    }
    if (
      k === "الرحلات" &&
      parts.some((p) => words.get(fold(p.term))?.includes("ships"))
    ) {
      notes.add("جرى البحث عن السفن. راجع نص الرحلة ومسارها في المصدر.");
      continue;
    }
    // Consider attached و as a conjunction later, after exact names have
    // had a chance to match. Never strip the first letter of an unknown name.

    lastType = false;
    negative = false;
    current.push(token);
  }
  end();
  if (or) notes.add("أضف تسمية بعد «أو» ثم أعد التحليل.");
  if (negative && !lastType) notes.add("حدّد نوع المادة المطلوب استبعادها.");
  return parts;
}

async function expandPart(part, signal) {
  if (part.literal || part.or) return [literal(part.term)];
  const whole = await resolve(part.term, signal);
  const known = (g) => g.ambiguous || g.place || g.entity || g.aliases.length;
  if (part.whole || known(whole)) return [whole];
  if (part.afterSeparator && /^و\p{L}/u.test(part.term)) {
    const withoutConjunction = await resolve(part.term.slice(1), signal);
    if (known(withoutConjunction)) return [withoutConjunction];
  }
  const halves = part.term.split(/ و(?=[\p{L}])/u);
  if (halves.length >= 2 && halves.length <= 6) {
    const resolved = await Promise.all(
      halves.map((name) => resolve(name, signal)),
    );
    if (resolved.every(known)) return resolved;
  }
  // Researchers often place names side by side. Keep the complete name first,
  // then consider a unique cut into two independently recognised concepts.
  // Never drop an unknown modifier, or divide quoted or ambiguous names.
  const tokens = part.term.split(" ");
  if (tokens.length < 2 || tokens.length > 6) return [whole];
  const cuts = [];
  for (let i = 1; i < tokens.length; i++) {
    const left = tokens.slice(0, i).join(" ");
    const right = tokens.slice(i).join(" ");
    // Bound the number of remote shard reads for long or unrecognised phrases.
    if (
      tokens.length > 2 &&
      !words.has(fold(right)) &&
      !words.has(fold(left)) &&
      !(await packagedTopic(left)) &&
      !(await packagedTopic(right))
    )
      continue;
    const [a, b] = await Promise.all([
      resolve(left, signal),
      resolve(right, signal),
    ]);
    if (a.ambiguous || b.ambiguous) continue;
    if (
      (known(a) && known(b)) ||
      (i > 1 && words.has(fold(left))) ||
      (tokens.length - i > 1 && words.has(fold(right)))
    )
      cuts.push([a, b]);
  }
  return cuts.length === 1 ? cuts[0] : [whole];
}

// Separate "Where is X mentioned in publication Y?" into the text to look up
// and source details. Never turn a publication title into required page words.
// Restrict a quoted title explicitly. Leave uncertain descriptions visible for
// human checking; they must never be reported as verified matches.
function mention(text, plan, notes, literals) {
  const title =
    /\s+في\s+((?:ال)?(?:كتاب|مجلة|صحيفة|جريدة|تقرير|مجلد|وثيقة|مخطوطة))\s+\uE000(\d+)\uE001\s*[؟?.!]*$/u;
  text = text.replace(title, (_, kind, id) => {
    plan.within = literals[Number(id)];
    return " في " + kind;
  });
  const tokens = text
    .trim()
    .replace(/[؟?.!]+$/u, "")
    .split(/\s+/);
  const keys = tokens.map(fold);
  let i = 0;
  if (
    /^(?:هل|اين|متي|كيف)$/.test(keys[i]) &&
    /^(?:ورد|وردت|ذكر|ذكرت|يذكر|تذكر|ظهر|ظهرت|يظهر|تظهر|كتب|اجتمع|اجتمعت)$/.test(
      keys[i + 1],
    )
  )
    i = 2;
  else if (
    /^(?:ابحث|فتش|اريد)$/.test(keys[i]) &&
    keys[i + 1] === "عن" &&
    /^(?:ذكر|اسم|مصطلح|كلمه|عباره|تسميه|لفظ)$/.test(keys[i + 2])
  )
    i = 2;
  if (!i) return text;
  if (keys[0] === "متي" && /^اجتمعت?$/.test(keys[1]) && keys.includes("مع"))
    return text;
  if (/^(?:ذكر|ورود)$/.test(keys[i])) i++;
  if (/^(?:اسم|اسما|اسمي|مصطلح|كلمه|عباره|تسميه|لفظ)$/.test(keys[i])) i++;
  if (i >= tokens.length) return text;
  const bound = keys.findIndex(
    (v, j) =>
      j > i &&
      v === "في" &&
      (materialFor(keys[j + 1]) ||
        /^(?:ال)?(?:مرجع|مراجع|نشره|صحافه|عدد|اعداد|مجموعه|دراسه|معجم|قاموس|محضر|نسخه)$/.test(
          keys[j + 1],
        )),
  );
  const limit = bound > 0 ? bound : tokens.length;
  const target = [];
  for (let j = i; j < limit; j++) {
    if (
      /^بال(?:انجليزيه|انكليزيه|فرنسيه|عربيه|المانيه|لاتينيه|اسبانيه|ايطاليه|فارسيه)$/.test(
        keys[j],
      )
    ) {
      plan.language = language3(
        tokens[j].slice(1).replace("الإنكليزية", "الإنجليزية"),
      );
      continue;
    }
    if (
      keys[j] === "باسمها" &&
      /^(?:السابق|القديم|التاريخي)$/.test(keys[j + 1])
    ) {
      notes.add(
        "تشمل المطابقة الأسماء المتاحة. تحقّق من تاريخ استخدام كل تسمية.",
      );
      j++;
      continue;
    }
    target.push(tokens[j]);
  }
  if (!target.length) return text;
  if (bound > 0) {
    const kind = materialFor(keys[bound + 1]);
    if (kind) plan.types.push(kind);
    let context = tokens.slice(bound + 1 + (kind ? 1 : 0)).join(" ");
    if (
      context &&
      /(?:استبعد|باستثناء|بدون|عن |\uE000|،|\|| دون | و | أو )/u.test(context)
    )
      return tokens.slice(i).join(" ");
    if (context) {
      plan.context = context;
      notes.add(
        "وصف المصدر الذي يتطلّب مراجعتك ولم يُستخدم شرطاً للمطابقة «" +
          context +
          "». يمكنك تقييد البحث بعنوان المادة أو معرّفها.",
      );
    }
  }
  return target.join(" ");
}

// Respect the two names explicitly separated by the question parser,
// including Arabic attached و even when neither name is in a dictionary.
// Don't divide an unrecognized compound name again during alias discovery.
function participants(intent, literals) {
  if (!intent.event && intent.focus !== "relations") return;
  const pair = questionPair(intent.subject, intent.focus);
  if (!pair || pair.some((s) => !s)) return;
  const parts = [];
  for (const side of pair) {
    const token = side.match(/^\uE000(\d+)\uE001$/u);
    if (token) {
      parts.push({ term: literals[Number(token[1])], literal: true });
      continue;
    }
    // Leave additional source filters, exclusions and mixed literal
    // phrases to the ordinary parser.
    if (
      side.includes("\uE000") ||
      side
        .split(/\s+/)
        .some((word) => materialFor(word) || excluding.test(fold(word)))
    )
      return;
    parts.push({ term: side, whole: true });
  }
  return parts;
}

export async function analyze(query, signal) {
  signal?.throwIfAborted();
  const plan = { types: [], excludeTypes: [], groups: [], notes: [] };
  const literals = [],
    notes = new Set();
  let text = query
    .replace(/[\uE000\uE001]/g, "")
    .trim()
    .replace(/"([^"]+)"|«([^»]+)»|“([^”]+)”/gu, (_, a, b, c) => {
      literals.push((a || b || c).trim());
      return " \uE000" + (literals.length - 1) + "\uE001 ";
    });
  if (literals.length)
    notes.add(
      "أبقينا ما بين علامتي الاقتباس دون توسعة. يطابق الفهرس كلمات الصفحة ولا يثبت تجاورها.",
    );
  text = text.replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15));
  const request = literatureRequest(text);
  if (request) {
    text = request.subject;
    if (request.language) plan.language = request.language;
    if (request.from) plan.from = Number(request.from);
    if (request.to) plan.to = Number(request.to);
    for (const type of ["book", "report", "journal"]) {
      if (request.formats.includes(type))
        plan.types.push(type === "journal" ? "magazine" : type);
    }
  }
  text = dates(text, plan, notes, !!request);
  text = mention(text, plan, notes, literals);
  // A question frame can enclose a query or follow a source restriction.
  // Never rewrite quoted names or the members of an explicit alternative list.
  const explicit = /(?:^|\s)(?:أو|او|or)(?=\s|$)|\|/iu.test(text);
  const intent = explicit
    ? { subject: text, focus: "", entityType: "" }
    : questionIntent(text);
  plan.focus = intent.focus;
  plan.entityType = intent.entityType;
  if (intent.event) plan.event = intent.event;
  const parts =
    participants(intent, literals) ||
    parse(intent.subject, plan, literals, notes);
  if (!explicit && parts.length && !parts[0].literal && !intent.focus) {
    const nested = questionIntent(parts[0].term);
    if (nested.focus || nested.entityType) {
      plan.focus = nested.focus;
      plan.entityType ||= nested.entityType;
      if (nested.event) plan.event = nested.event;
      const pair = participants(nested, literals);
      if (pair) parts.splice(0, 1, ...pair);
      else parts[0].term = nested.subject;
    }
  }
  for (const field of ["types", "excludeTypes"])
    plan[field] = [...new Set(plan[field])];
  if (plan.types.some((t) => plan.excludeTypes.includes(t)))
    notes.add("نوع مادة مطلوب ومستبعد معاً. راجع نطاق البحث.");
  if (!parts.length) notes.add("حدّد موضوعاً للبحث بجانب مرشّحات المادة والفترة.");
  if (parts.filter((p) => !p.or).length > 6) {
    notes.add("يتجاوز السؤال ستة محاور. اختصره أو قسّمه ثم أعد البحث.");
  } else {
    // In an explicit OR list use only the names the researcher entered.
    const groups = await Promise.all(
      parts.map((p, i) =>
        parts[i + 1]?.or ? [literal(p.term)] : expandPart(p, signal),
      ),
    );
    signal?.throwIfAborted();
    groups.forEach((values, i) => {
      const last = plan.groups.at(-1);
      if (parts[i].or && last) {
        const alias = values[0].term;
        if (last.aliases.length >= 8 && !last.aliases.includes(alias))
          notes.add("استُخدمت ثماني تسميات بديلة كحد أقصى. راجع القائمة.");
        last.aliases = [...new Set([...last.aliases, alias])].slice(0, 8);
        last.historical = last.historical.filter((v) =>
          last.aliases.includes(v),
        );
      } else plan.groups.push(...values);
    });
  }
  // Attested headings help retrieve pairs but do not change the
  // authority's definition of an entity, explicit OR lists or quoted text.
  if (
    !explicit &&
    plan.groups.length === 2 &&
    parts.length === 2 &&
    (plan.event || plan.focus === "relations")
  ) {
    plan.groups.forEach((g, i) => {
      if (parts[i].literal || g.ambiguous) return;
      const extra = archivalHeadings(g.term);
      if (!extra.length) return;
      const aliases = uniqueAliases([...g.aliases, ...extra], g.term);
      if (aliases.length > g.aliases.length) {
        g.authorityAliases ??= g.aliases;
        g.aliases = aliases;
      }
    });
  }
  if (plan.groups.length > 6) {
    notes.add("يتجاوز السؤال ستة محاور. اختصره أو قسّمه ثم أعد البحث.");
    plan.groups = [];
  }
  if (plan.groups.some((g) => g.ambiguous && fold(g.term) === "عمان"))
    notes.add(
      "هل تقصد سلطنة عُمان أم مدينة عمّان؟ أدخل الاسم بالتشكيل كما هنا وأعد التحليل، أو عدّل التسميات بنفسك.",
    );
  if (plan.groups.some((g) => g.ambiguous && fold(g.term) !== "عمان"))
    notes.add("اسم ملتبس. حدّد المقصود أو أضف تسمياته بنفسك.");
  if (
    !literals.length &&
    plan.groups.some((g) => !g.ambiguous && !g.aliases.length)
  )
    notes.add(
      "أبقينا الكلمات التي لم نجد لها تسميات مؤكدة كما وردت. يمكنك إضافة البدائل يدوياً.",
    );
  if (plan.groups.length > 1)
    notes.add(
      "اجتماع الأسماء في الصفحة لا يثبت العلاقة بينها أو ورودها في المقال نفسه.",
    );
  else if (
    !literals.length &&
    plan.groups.some((g) => [g.term, ...g.aliases].some((s) => s.includes(" ")))
  )
    notes.add(
      "قد تتباعد كلمات التسمية الواحدة في الصورة. تحقّق من موضعها في الأصل.",
    );
  if (plan.language)
    notes.add(
      "يعتمد شرط اللغة على بيانات المادة كاملة، وقد تضم صفحات بلغات أخرى.",
    );
  plan.notes = [...notes];
  return plan;
}
