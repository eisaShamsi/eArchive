// Compare headcounts only. The place, year, and count must occur together in
// a complete statement. Do not infer a year from the catalogue or a place
// from the preceding sentence, or expand a rounded figure in millions.
function fold(value) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ\u200c-\u200f]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩۰-۹]/g, (c) => c.charCodeAt(0) & 15)
    .replace(/[’‘]/g, "'")
    .replace(/[‐‑]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

// Each grammar uses @ for the literal place name, # for the dated phrase
// and % for the validated integer. A leading/trailing date is accepted too.
const grammars = [
  {
    date: /(?<!\S)(?:(?:في )?(?:عام|سن[ةه]) |في )(\d{4})(?: ?م| ميلادي[ةه]?)?(?=$|[ ,،])/,
    separators: "٬, ",
    forms: [
      /^(?:بلغ|كان|لم يبلغ|لم يكن) (?:عدد سكان|تعداد سكان) @(?: #)? %(?: نسم[ةه]| شخصا)?$/,
      /^(?:عدد سكان|تعداد سكان) @(?: #)?(?: بلغ| كان| هو| لم يبلغ| لم يكن)? %(?: نسم[ةه]| شخصا)?$/,
      /^@(?: #)? (?:بلغ|كان|لم يبلغ|لم يكن) عدد سكانها? %(?: نسم[ةه]| شخصا)?$/,
    ],
  },
  {
    date: /(?<!\S)(?:in (?:the year )?|as of )(\d{4})(?: ce| ad)?(?=$|[ ,])/,
    separators: ", ",
    forms: [
      /^(?:(?:the )?population of @|@'s population)(?: #)? (?:was|is|may have been|might have been)(?: not)? %(?: people| inhabitants| residents)?$/,
      /^@(?: #)? (?:had|has|did not have|may have had|might have had) (?:a population of %(?: people| inhabitants| residents)?|% (?:inhabitants|residents))$/,
    ],
  },
  {
    date: /(?<!\S)en (\d{4})(?=$|[ ,])/,
    separators: " ",
    forms: [
      /^(?:la )?population (?:de |d')@(?: #)? (?:n'(?:etait|est) pas|etait|est) de %(?: habitants)?$/,
      /^(?:la )?population (?:de |d')@(?: #)? s'elevait a %(?: habitants)?$/,
      /^@(?: #)? (?:comptait|avait|ne comptait pas|n'avait pas) (?:une population de %(?: habitants)?|% habitants)$/,
    ],
  },
  {
    date: /(?<!\S)en (?:el ano )?(\d{4})(?=$|[ ,])/,
    separators: ". ",
    forms: [
      /^(?:la )?poblacion de @(?: #)? (?:no )?(?:era|fue|es) de %(?: habitantes)?$/,
      /^@(?: #)? (?:no )?(?:tenia|tuvo|tiene|contaba con) (?:una poblacion de %(?: habitantes)?|% habitantes)$/,
    ],
  },
  {
    date: /(?:在|于|於)?(\d{4})年/,
    separators: ",",
    han: true,
    forms: [
      /^@#?的?(?:人口|人口数|人口數)(?:为|為|是|有|不是|并非|並非)%人$/,
      /^@的?人口#(?:为|為|是|有|不是|并非|並非)%人$/,
      /^@#?(?:有|没有|沒有)%(?:名?居民|人)$/,
    ],
  },
  {
    date: /(?:(?<!\S)im jahre? |^|(?<=hatte ))(\d{4})(?=$|[ ,])/,
    separators: ". ",
    forms: [
      /^@(?: #)? hatte(?: nicht)? % einwohner$/,
      /^hatte @ (?:nicht )?% einwohner$/,
      /^@ hatte(?: #)?(?: nicht)? % einwohner$/,
      /^die einwohnerzahl von @ betrug(?: #)?(?: nicht)? %$/,
    ],
  },
  {
    date: /(?<!\S)em (\d{4})(?=$|[ ,])/,
    separators: ". ",
    forms: [
      /^(?:a )?populacao de @(?: #)? (?:nao )?(?:era|foi|e) de %(?: habitantes)?$/,
      /^@(?: #)? (?:nao )?(?:tinha|tem|contava com) % habitantes$/,
    ],
  },
];

function headcount(raw, separators) {
  // A comma in a French or Spanish decimal must never inflate the count.
  if (!/^[1-9]\d{0,10}$/.test(raw)) {
    const groups = raw.match(/^[1-9]\d{0,2}([.,٬ ])\d{3}(?:\1\d{3}){0,2}$/);
    if (!groups || !separators.includes(groups[1])) return;
  }
  const value = Number(raw.replace(/\D/g, ""));
  if (value <= 99_999_999_999) return value;
}

const hedge =
  /^(?:(?:هل|ربما|يقال ان|perhaps|possibly|peut-etre|quizas?|talvez)[,،]? |据说|據說|可能)/;
const negative =
  /(?:^| )(?:لم|not|pas|no|nicht|nao)(?: |$)|不是|并非|並非|没有|沒有/;

function extract(sentence, subject) {
  if (/…|\.\./.test(sentence)) return;
  let clause = fold(sentence)
    .replace(/[.!?؟。؛;]+$/, "")
    .replace(/^¿/, "")
    .trim();
  if (!clause.includes(subject) || /[@#%]/.test(clause)) return;
  clause = clause.replace(subject, "@");
  const uncertain =
    /[?؟？¿]/.test(sentence) ||
    hedge.test(clause) ||
    / (?:may|might) have |[吗嗎]$/.test(clause);
  clause = clause.replace(hedge, "");
  if (uncertain)
    clause = clause
      .replace(/^was ((?:the )?population of @|@'s population) /, "$1 was ")
      .replace(/^did @ have /, "@ had ")
      .replace(/[吗嗎]$/, "");
  for (const { date, forms, separators, han } of grammars) {
    const match = date.exec(clause);
    if (!match) continue;
    const year = Number(match[1]);
    if (year < 1500 || year > 2099) continue;
    let frame = clause.replace(date, "#");
    if (han)
      frame = frame
        .replace(/ *([#@\p{Script=Han}]) */gu, "$1")
        .replace(/^#,?|#$/g, "");
    else frame = frame.replace(/#[,،] /, "# ").replace(/^# | #$/g, "");
    const numbers = frame.match(/\d(?:[\d, .٬]*\d)?/g);
    if (numbers?.length !== 1) continue;
    const value = headcount(numbers[0], separators);
    if (!value) continue;
    const template = frame.replace(numbers[0], "%");
    if (!forms.some((rule) => rule.test(template))) continue;
    const polarity = uncertain
      ? "uncertain"
      : negative.test(template)
        ? "negated"
        : "stated";
    return {
      event: "population",
      year,
      calendar: "CE",
      value,
      polarity,
      sentence,
    };
  }
}

export function populationFacts(text, term) {
  if (typeof text !== "string" || typeof term !== "string") return [];
  const subject = fold(term);
  if (
    subject.length < 2 ||
    subject.length > 180 ||
    !/\p{L}/u.test(subject) ||
    /[\p{N}@#%]/u.test(subject)
  )
    return [];
  const facts = [];
  let start = 0;
  for (const mark of text.matchAll(
    /[!?؟。！？؛;]+|\.(?=\s|[\p{Script=Arabic}\p{Script=Han}]|$)|\n\s*\n|$/gu,
  )) {
    const end = mark.index + mark[0].length;
    if (end - start <= 320) {
      const fact = extract(text.slice(start, end).trim(), subject);
      if (fact) facts.push(fact);
    }
    start = end;
  }
  return facts;
}
