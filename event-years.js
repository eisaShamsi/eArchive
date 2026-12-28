// A closed set of subject–event–year constructions. @ is the exact subject
// of this comparison and # a single year. No wildcard for intervening nouns:
// "Ali's son was born", "born in Cairo", etc. must not attach to Ali or Cairo.
const patterns = {
  birth: [
    /^(?:(?:ولد|ولدت|لم يولد|لم تولد) @|@ (?:ولد|ولدت|لم يولد|لم تولد)) #$/,
    /^@ (?:was|may have been|might have been) (?:not )?born #$/,
    /^@ (?:est|serait|n est pas) nee? #$/,
    /^(?:@ (?:no )?nacio|nacio @) #$/,
    /^@(?:(?:出生|生)于#年|[于在]?#年出生)$/,
  ],
  death: [
    /^(?:(?:توفي|توفيت|مات|ماتت|لم يتوف|لم تتوف|لم يمت|لم تمت) @|@ (?:توفي|توفيت|مات|ماتت|لم يتوف|لم تتوف|لم يمت|لم تمت)) #$/,
    /^@ (?:(?:(?:may|might) have )?(?:died|passed away)|did not (?:die|pass away)) #$/,
    /^@ (?:est|serait|n est pas) (?:mort|decede)e? #$/,
    /^(?:@ (?:no )?(?:murio|fallecio)|(?:murio|fallecio) @) #$/,
    /^@(?:(?:逝世|去世|卒)于#年|[于在]?#年(?:逝世|去世|病逝))$/,
  ],
  founded: [
    /^(?:(?:تاسست?|انشئت|لم تتاسس|لم يتاسس) @|@ (?:تاسست?|انشئت|لم تتاسس|لم يتاسس)) #$/,
    /^@ (?:was|may have been|might have been) (?:not )?(?:founded|established) #$/,
    /^@ (?:a ete|fut|aurait ete|n a pas ete) (?:fonde|cree)e? #$/,
    /^@ (?:no )?(?:fue fundad[ao]|se fundo) #$/,
    /^@(?:(?:成立|创立|创建|始建)于#年|[于在]?#年(?:成立|创立|创建))$/,
  ],
  opened: [
    /^(?:(?:افتتحت?|تم افتتاح|لم يفتتح|لم تفتتح) @|@ (?:افتتحت?|لم يفتتح|لم تفتتح)) #$/,
    /^@ (?:(?:was |may have been |might have been )?(?:not )?(?:opened|inaugurated)|did not open) #$/,
    /^@ (?:a ete|fut|aurait ete|n a pas ete) (?:inaugure|ouvert)e? #$/,
    /^@ (?:no )?(?:fue inaugurad[ao]|se inauguro) #$/,
    /^@(?:(?:开幕|开业|开放)于#年|[于在]?#年(?:开幕|开业|开放))$/,
  ],
};

function fold(text) {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ\u200c-\u200f]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩۰-۹]/g, (n) => n.charCodeAt(0) & 15)
    .replace(/(?<=\p{L})[-‐‑–—](?=\p{L})|[’']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const hedge =
  /^(?:(?:هل|ربما|لعل|يقال ان|قيل ان|يرجح ان|من المحتمل ان|perhaps|possibly|probably|reportedly|peut etre|quizas?|posiblemente)[,،]? |据说|可能|也许)/;
const modal =
  / (?:may|might|serait|aurait|probably|reportedly|perhaps|allegedly) |可能|也许/;
const approximate =
  / (?:about|around|circa|vers|hacia|نحو|حوالي) (?:عام |سن[هة] )?#$/;
const negative = /(?:^| )لم | (?:not|no|pas) |并非|没有|不是|并未|未在/;

function extract(sentence, subject) {
  let clause = fold(sentence)
    .replace(/[.!?؟。؛;]+$/u, "")
    .replace(/^¿/, "")
    .trim();
  if (!clause.includes(subject) || /[@#]/.test(clause)) return;
  // Reject year ranges, page annotations, combinations of calendars and
  // full dates. Never compare different calendars by converting a year.
  const dates = clause.match(/[0-9]+/g);
  if (dates?.length !== 1 || !/^[1-9]\d{2,3}$/.test(dates[0])) return;
  const year = Number(dates[0]);
  clause = clause.replace(subject, "@").replace(dates[0], "#");
  const era = clause.match(
    /#\s*(ه|هجري[هة]?|ah|a\.h|م|ميلادي[هة]?|ce|ad|a\.d|c\.e)(?=$|[ ,،])/,
  );
  const calendar = /^(?:ه|a\.?h)/.test(era?.[1] ?? "") ? "AH" : "CE";
  // Unmarked modern years are interpreted as CE. Earlier unmarked years
  // could plausibly denote a Hijri date in the same source.
  if ((!era && year < 1500) || year > (calendar === "AH" ? 1499 : 2099)) return;
  if (era) clause = clause.replace(era[0], "#");
  const uncertain =
    /[?؟？¿]/.test(sentence) ||
    hedge.test(clause) ||
    modal.test(clause) ||
    approximate.test(clause);
  clause = clause
    .replace(hedge, "")
    .replace(/^(?:in #|en #|في (?:عام|سن[هة]) #)[،,]? (.+)$/u, "$1 #")
    .replace(/^(?:the|la|el|le|l) @ /, "@ ")
    .replace(approximate, " #")
    .replace(
      / (?:in(?: the year)?|en(?: el ano)?|(?:في )?(?:عام|سن[هة])|في) #$/,
      " #",
    )
    .replace(/ (?:probably|reportedly|perhaps|allegedly) /, " ")
    .replace(" wasn t ", " was not ")
    .replace(" didn t ", " did not ");
  if (uncertain)
    clause = clause
      .replace(/^was @ /, "@ was ")
      .replace(/^did @ die /, "@ died ");
  const polarity = uncertain
    ? "uncertain"
    : negative.test(clause)
      ? "negated"
      : "stated";
  if (/\p{Script=Han}/u.test(clause)) {
    clause = clause
      .replaceAll(" ", "")
      .replace(/^@(?:并非|没有|不是|并未|未在|可能|也许)/, "@");
  }
  for (const [event, grammar] of Object.entries(patterns)) {
    if (grammar.some((re) => re.test(clause)))
      return { event, year, calendar, polarity, sentence };
  }
}

// Use only excerpt text, never a record's publication year or index labels.
// The source sentence is returned verbatim and can be inspected by the reader.
export function eventYears(text, term) {
  if (typeof text !== "string" || typeof term !== "string") return [];
  const subject = fold(term);
  if (
    subject.length < 2 ||
    subject.length > 180 ||
    !/\p{L}/u.test(subject) ||
    /[\p{N}@#]/u.test(subject)
  )
    return [];
  const facts = [];
  let start = 0;
  for (const match of text.matchAll(
    /[!?؟。！？؛;]+|\.(?=\s|[\p{Script=Arabic}\p{Script=Han}]|$)|\n\s*\n|$/gu,
  )) {
    const end = match.index + match[0].length;
    if (end - start <= 320) {
      const fact = extract(text.slice(start, end).trim(), subject);
      if (fact) facts.push(fact);
    }
    start = end;
  }
  return facts;
}
