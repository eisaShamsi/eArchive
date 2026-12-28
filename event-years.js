// A closed set of subject–event–year constructions. @ is the exact subject
// of this comparison and # a single year. No wildcard for intervening nouns:
// "Ali's son was born", "born in Cairo", etc. must not attach to Ali or Cairo.
// Each row follows the same order: ar, en, fr, es, zh, de, pt, tr.
const patterns = {
  birth: [
    /^(?:(?:ولد|ولدت|لم يولد|لم تولد) @|@ (?:ولد|ولدت|لم يولد|لم تولد)) #$/,
    /^@ (?:was|may have been|might have been) (?:not )?born #$/,
    /^@ (?:est|serait|n est pas) nee? #$/,
    /^(?:@ (?:no )?nacio|nacio @) #$/,
    /^@(?:(?:出生|生)于#年|[于在]?#年出生)$/,
    /^@ (?:wurde|ist) (?:nicht )?# geboren$/,
    /^@ (?:nao )?(?:nasceu|teria nascido) #$/,
    /^@ # (?:dogdu|dogmadi)$/,
  ],
  death: [
    /^(?:(?:توفي|توفيت|مات|ماتت|لم يتوف|لم تتوف|لم يمت|لم تمت) @|@ (?:توفي|توفيت|مات|ماتت|لم يتوف|لم تتوف|لم يمت|لم تمت)) #$/,
    /^@ (?:(?:(?:may|might) have )?(?:died|passed away)|did not (?:die|pass away)) #$/,
    /^@ (?:est|serait|n est pas) (?:mort|decede)e? #$/,
    /^(?:@ (?:no )?(?:murio|fallecio)|(?:murio|fallecio) @) #$/,
    /^@(?:(?:逝世|去世|卒)于#年|[于在]?#年(?:逝世|去世|病逝))$/,
    /^@ (?:(?:starb|verstarb) (?:nicht )?#|ist (?:nicht )?# (?:gestorben|verstorben))$/,
    /^@ (?:nao )?(?:morreu|faleceu|teria (?:morrido|falecido)) #$/,
    /^@ # (?:oldu|olmedi|vefat (?:etti|etmedi))$/,
  ],
  founded: [
    /^(?:(?:تاسست?|انشئت|لم تتاسس|لم يتاسس) @|@ (?:تاسست?|انشئت|لم تتاسس|لم يتاسس)) #$/,
    /^@ (?:was|may have been|might have been) (?:not )?(?:founded|established) #$/,
    /^@ (?:a ete|fut|aurait ete|n a pas ete) (?:fonde|cree)e? #$/,
    /^@ (?:no )?(?:fue fundad[ao]|se fundo) #$/,
    /^@(?:(?:成立|创立|创建|始建)于#年|[于在]?#年(?:成立|创立|创建))$/,
    /^@ wurde (?:nicht )?# gegrundet$/,
    /^@ (?:nao )?(?:foi|teria sido) (?:fundad|criad)[ao] #$/,
    /^@ # (?:kuruldu|kurulmadi)$/,
  ],
  opened: [
    /^(?:(?:افتتحت?|تم افتتاح|لم يفتتح|لم تفتتح) @|@ (?:افتتحت?|لم يفتتح|لم تفتتح)) #$/,
    /^@ (?:(?:was |may have been |might have been )?(?:not )?(?:opened|inaugurated)|did not open) #$/,
    /^@ (?:a ete|fut|aurait ete|n a pas ete) (?:inaugure|ouvert)e? #$/,
    /^@ (?:no )?(?:fue inaugurad[ao]|se inauguro) #$/,
    /^@(?:(?:开幕|开业|开放)于#年|[于在]?#年(?:开幕|开业|开放))$/,
    /^@ wurde (?:nicht )?# eroffnet$/,
    /^@ (?:nao )?(?:(?:foi|teria sido) (?:inaugurad[ao]|abert[ao])|abriu) #$/,
    /^@ # (?:acildi|acilmadi)$/,
  ],
  published: [
    /^(?:(?:صدرت?|نشرت?|تم نشر|لم [يت]صدر|لم [يت]نشر|لم يتم نشر) @|@ (?:صدرت?|نشرت?|تم نشرها?|لم [يت]صدر|لم [يت]نشر)) #$/,
    /^@ (?:was|may have been|might have been) (?:not )?(?:first )?published #$/,
    /^@ (?:(?:a ete|fut|aurait ete|n a pas ete) publiee?|(?:est|serait|n est pas) parue?) #$/,
    /^@ (?:no )?(?:fue publicad[ao]|se publico) #$/,
    /^@(?:(?:首次)?出版于#年|[于在]?#年(?:首次)?出版)$/,
    /^@ (?:wurde (?:nicht )?# (?:erstmals )?veroffentlicht|erschien (?:nicht )?(?:erstmals )?#)$/,
    /^@ (?:nao )?(?:foi|teria sido) publicad[ao] #$/,
    /^@ # (?:ilk kez )?yayi[nm]lan(?:di|madi)$/,
  ],
  closed: [
    /^(?:(?:اغلقت?|تم اغلاق|لم يغلق|لم تغلق|لم يتم اغلاق) @|@ (?:اغلقت?|لم يغلق|لم تغلق)) #$/,
    /^@ (?:(?:was |may have been |might have been )?(?:not )?closed|did not close) #$/,
    /^@ (?:(?:a ete|fut|aurait ete|n a pas ete) fermee?|(?:a|aurait|n a pas) ferme) #$/,
    /^@ (?:no )?(?:fue cerrad[ao]|(?:se )?cerro) #$/,
    /^@(?:(?:关闭|闭馆|停业)于#年|[于在]?#年(?:关闭|闭馆|停业))$/,
    /^@ wurde (?:nicht )?# geschlossen$/,
    /^@ (?:nao )?(?:(?:foi|teria sido) (?:fechad|encerrad)[ao]|fechou) #$/,
    /^@ # (?:kapan|kapatil)(?:di|madi)$/,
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
  /^(?:(?:هل|ربما|لعل|يقال ان|قيل ان|يرجح ان|من المحتمل ان|perhaps|possibly|probably|reportedly|peut etre|probablement|quizas?|posiblemente|probablemente|tal vez|provavelmente|talvez|vermutlich|wahrscheinlich|angeblich|belki|muhtemelen)[,،]? |据说|据称|可能|也许)/;
const modal = / (?:may|might|serait|aurait|teria) |可能|也许|大?约|吗$/;
const adverb =
  / (?:probably|reportedly|perhaps|allegedly|probablement|probablemente|provavelmente|wohl|vermutlich|wahrscheinlich|angeblich|belki|muhtemelen) /;
const approximate =
  / (?:about|around|circa|vers|hacia|por volta de|um|نحو|حوالي) (?:عام |سن[هة] )?#(?= |$)/;
const negative =
  /(?:^| )لم | (?:not|no|pas|nao|nicht) |(?:madi|medi)$|并非|没有|不是|并未|未在/;

// Ambiguous unvocalized نشر can also mean that a *person* published
// something. Require passive vowels or an explicit publication title.
function publicationSubject(sentence, subject, quoted) {
  return (
    quoted ||
    /^(?:ال)?(?:كتاب|رواية|صحيفة|جريدة|مجلة|ديوان|وثيقة|مخطوطة)(?: |$)/.test(
      subject,
    ) ||
    /(?:^|\s)(?:نُشِ?ر|[يت]ُنْ?شَ?ر)/.test(sentence)
  );
}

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
  const quoted = /«@»|“@”|"@"|《@》/u.test(clause);
  if (quoted)
    clause = clause.replace(
      /(?:(?:كتاب|رواية|صحيفة|جريدة|مجلة) )?(?:«@»|“@”|"@"|《@》)/u,
      "@",
    );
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
    adverb.test(clause) ||
    approximate.test(clause);
  clause = clause
    .replace(hedge, "")
    .replace(adverb, " ")
    .replace(/^(?:in #|en #|em #|في (?:عام|سن[هة]) #)[،,]? (.+)$/u, "$1 #")
    .replace(
      /^(?:im jahre? )?# (wurde|ist|starb|verstarb|erschien) (?:der |die |das )?@(?= |$)/,
      "@ $1 #",
    )
    .replace(/^(?:the|la|el|le|l|o|a|der|die|das) @ /, "@ ")
    .replace(approximate, " #")
    .replace(
      / (?:in(?: the year)?|en(?: el ano)?|em|no ano de|(?:في )?(?:عام|سن[هة])|في) #$/,
      " #",
    )
    .replace(/ im jahre? #(?= |$)/, " #")
    .replace(/ı/g, "i")
    .replace(/^# (?:[dt][ae]|yilinda) @ /, "@ # ")
    .replace(/^@ # (?:[dt][ae]|yilinda) /, "@ # ")
    .replace(" wasn t ", " was not ")
    .replace(" didn t ", " did not ");
  if (uncertain)
    clause = clause
      .replace(/^was @ /, "@ was ")
      .replace(/^did @ die /, "@ died ")
      .replace(/^did @ open /, "@ opened ")
      .replace(/^did @ close /, "@ closed ");
  if (
    /^(?:@ )?(?:نشرت?|لم [يت]نشر) /.test(clause) &&
    !publicationSubject(sentence, subject, quoted)
  )
    return;
  // Turkish "oldu" (happened) loses its distinction from "öldü" (died)
  // under accent folding. Do not infer death from an ambiguous spelling.
  if (
    /^@ # ol(?:du|medi)$/.test(clause) &&
    !/\söl(?:dü|medi)(?=\s|[.!?;]|$)/u.test(
      sentence.normalize("NFC").toLowerCase(),
    )
  )
    return;
  const polarity = uncertain
    ? "uncertain"
    : negative.test(clause)
      ? "negated"
      : "stated";
  if (/\p{Script=Han}/u.test(clause)) {
    clause = clause
      .replaceAll(" ", "")
      .replace(/^@(?:并非|没有|不是|并未|未在|可能|也许|大?约)/, "@")
      .replace(/吗$/, "");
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
