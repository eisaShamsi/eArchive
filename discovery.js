import { placeFor } from "./places.js";
import { language2 } from "./advanced.js";
import { translation } from "./media.js";
import { parseIntent } from "./search-intent.js";
const key = (s) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[ـ\p{M}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
const distinct = (values) => [
  ...new Map(values.filter(Boolean).map((s) => [key(s), s])).values(),
];
const cache = new Map();
const script = (s) =>
  /[پچژگ]/.test(s)
    ? "fa"
    : /\p{Script=Arabic}/u.test(s)
      ? "ar"
      : /\p{Script=Cyrillic}/u.test(s)
        ? "ru"
        : /[ぁ-ヿ]/.test(s)
          ? "ja"
          : /\p{Script=Han}/u.test(s)
            ? "zh"
            : /\p{Script=Devanagari}/u.test(s)
              ? "hi"
              : /\p{Script=Greek}/u.test(s)
                ? "el"
                : /\p{Script=Hebrew}/u.test(s)
                  ? "he"
                  : /\p{Script=Hangul}/u.test(s)
                    ? "ko"
                    : "en";
const usable = (s) =>
  s && s.length <= 100 && !/[|،,\n<>]/.test(s) && !/^Q\d+$/.test(s);
async function api(site, params, signal) {
  const url = new URL("https://" + site + "/w/api.php");
  url.search = new URLSearchParams({ ...params, format: "json", origin: "*" });
  const res = await fetch(url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!res.ok) throw Error("lookup unavailable");
  const data = await res.json();
  if (data.error) throw Error("lookup failed");
  return data;
}
// Resolve article redirects and alternative labels through a stable item identifier.
async function resolve(term, preferred, signal, lang = script(term)) {
  const id = lang + ":" + preferred + ":" + term;
  if (cache.has(id)) return cache.get(id);
  const langs = distinct([
    preferred,
    lang,
    "ar",
    "en",
    "fr",
    "de",
    "es",
    "fa",
    "tr",
    "ru",
    "zh",
    "hi",
    "it",
    "pt",
    "ja",
    "ur",
    "ko",
    "he",
    "nl",
    "sv",
    "el",
    "id",
    "bn",
  ]);
  let entity, article;
  try {
    const data = await api(
      lang + ".wikipedia.org",
      {
        action: "query",
        titles: term,
        redirects: "1",
        prop: "pageprops",
        ppprop: "wikibase_item|disambiguation",
      },
      signal,
    );
    const page = Object.values(data.query?.pages || {})[0];
    if (page?.pageprops?.disambiguation !== undefined)
      return { ambiguous: true, labels: {} };
    if (page?.ns === 0) {
      entity = page.pageprops?.wikibase_item;
      article = page.title;
    }
  } catch (e) {
    if (signal.aborted) throw e;
  }
  if (!entity) {
    const data = await api(
      "www.wikidata.org",
      { action: "wbsearchentities", language: lang, search: term, limit: 5 },
      signal,
    );
    const hits = (data.search || []).filter(
      (r) => key(r.match?.text || r.label || "") === key(term),
    );
    if (hits.length !== 1) return { ambiguous: hits.length > 1, labels: {} };
    entity = hits[0].id;
  }
  if (!/^Q\d+$/.test(entity)) return { labels: {} };
  const answer = await api(
    "www.wikidata.org",
    {
      action: "wbgetentities",
      ids: entity,
      props: "labels|aliases|descriptions",
      languages: langs.join("|"),
    },
    signal,
  );
  const item = answer.entities?.[entity];
  if (!item || /disambiguation page/i.test(item.descriptions?.en?.value || ""))
    return { ambiguous: true, labels: {} };
  const labels = {};
  for (const l of langs) {
    const label = item.labels?.[l]?.value;
    if (usable(label)) labels[l] = label;
  }
  // Use an attested definite form when translating into Arabic.
  if (lang !== "ar" && labels.ar) {
    const bare = (text) => key(text).replace(/(^| )ال/g, "$1");
    const definite = item.aliases?.ar?.find(
      ({ value }) =>
        usable(value) &&
        value.startsWith("ال") &&
        bare(value) === bare(labels.ar),
    );
    if (definite) labels.ar = definite.value;
  }
  const aliases = (item.aliases?.[lang] || [])
    .map((a) => a.value)
    .filter((a) => usable(a) && a.length > 2 && key(a) !== key(term));
  const result = { entity, labels, aliases, article };
  if (cache.size >= 80) cache.delete(cache.keys().next().value);
  cache.set(id, result);
  return result;
}
const contextLanguages = ["ar", "en", "fr", "de", "es"];
const contexts = [
  ["تاريخ", "history", "histoire", "Geschichte", "historia"],
  ["أسباب", "causes", "causes", "Ursachen", "causas"],
  ["آثار", "effects", "effets", "Auswirkungen", "efectos"],
  ["تطور", "development", "évolution", "Entwicklung", "desarrollo"],
  ["نشأة", "origins", "origines", "Ursprünge", "orígenes"],
  ["اقتصاد", "economy", "économie", "Wirtschaft", "economía"],
  ["جغرافيا", "geography", "géographie", "Geographie", "geografía"],
  ["هندسة", "engineering", "ingénierie", "Ingenieurwesen", "ingeniería"],
  ["سيرة", "biography", "biographie", "Biografie", "biografía"],
  ["عمارة", "architecture", "architecture", "Architektur", "arquitectura"],
  ["أهمية", "importance", "importance", "Bedeutung", "importancia"],
];
export function decompose(q) {
  const clean = q
    .trim()
    .replace(
      /^(?:أبحث عن|ابحث عن|أريد|اريد|أحتاج إلى|find me|search for)\s+/i,
      "",
    )
    .replace(
      /^(?:كتب ومراجع|كتب|مراجع|دراسات|أبحاث|ابحاث|مقالات|مصادر|معلومات|بحث|books?|articles?|studies)\s+(?:(?:تتحدث|تتناول|تبحث|تدور)\s+)?(?:عن|حول|في|on|about)\s+(?:موضوع\s+)?/i,
      "",
    );
  const subject = (parseIntent(clean)?.subject || clean)
    .replace(/^[«“"]|[»”"]$/g, "")
    .trim();
  const relation = subject.match(
    /^(?:(?:أثر|تأثير|اثر|تاثير|دور|علاقة)\s+(.+?)\s+(?:على|في)|(?:impact|effect|influence) of (.+?) on)\s+(.+)$/iu,
  );
  if (relation)
    return { subject: relation[1] || relation[2], focus: relation[3] };
  const parts = subject.match(/^(\S+)\s+(.+)$/i);
  const group =
    parts && contexts.find((g) => g.some((w) => key(w) === key(parts[1])));
  if (group) {
    const matches = contextLanguages.filter(
      (_, i) => key(group[i]) === key(parts[1]),
    );
    const lang =
      matches.includes("fr") && /^(?:de|du|des)\s/i.test(parts[2])
        ? "fr"
        : matches[0];
    const connectors = {
      en: /^of\s+(?:the\s+)?/i,
      fr: /^(?:de\s+(?:la\s+|l[’'])?|du\s+|des\s+)/i,
      es: /^(?:de\s+(?:(?:la|las|los)\s+)?|del\s+)/i,
      de: /^(?:der|des|von)\s+/i,
    };
    const name = connectors[lang]
      ? parts[2].replace(connectors[lang], "").trim()
      : parts[2];
    if (name)
      return { subject: name, focus: parts[1], group, lang, original: subject };
  }
  const pair = subject.match(
    /^(.+?)\s+(?:في|عند|in|during|au|dans|en)\s+(.+)$/i,
  );
  if (pair) return { subject: pair[1], focus: pair[2], checkWhole: subject };
  return { subject };
}
export async function discover(q, language, signal) {
  const info = decompose(q);
  if (!info.focus) {
    const local = await placeFor(info.subject);
    if (local?.aliases.length)
      return { subject: info.subject, ...local, focus: [], phrases: [], pairs: [] };
  }
  const preferred = language2(language);
  const lookup = async (term) => {
    if (!term || !usable(term) || !navigator.onLine) return { labels: {} };
    try {
      return await resolve(term, preferred, signal, info.lang);
    } catch {
      return { labels: {}, failed: true };
    }
  };
  let [main, secondary, whole] = await Promise.all([
    lookup(info.subject),
    lookup(info.group ? "" : info.focus),
    lookup(info.checkWhole),
  ]);
  if (
    info.checkWhole &&
    (whole.entity || (!main.entity && !secondary.entity))
  ) {
    info.subject = info.checkWhole;
    info.focus = "";
    main = whole;
    secondary = { labels: {} };
  }
  // For unlisted compound topics, accept a split only if both parts resolve independently.
  if (
    !info.focus &&
    !info.checkWhole &&
    !main.entity &&
    !main.failed &&
    !main.ambiguous &&
    !parseIntent(q)
  ) {
    const words = info.subject.split(/\s+/);
    if (
      words.length >= 2 &&
      words.length <= 6 &&
      words[0].length > 2 &&
      /^[ء-ي]/.test(info.subject)
    ) {
      const [head, ...tail] = words;
      const rest = tail.join(" ");
      const [aspect, topic] = await Promise.all([lookup(head), lookup(rest)]);
      if (topic.entity && aspect.entity && topic.entity !== aspect.entity) {
        main = topic;
        secondary = aspect;
        info.subject = rest;
        info.focus = head;
      }
    }
  }
  const lang = info.lang || script(info.subject);
  const names = [info.subject],
    focus = info.focus ? [info.focus] : [],
    pairs = [];
  if (main.entity && main.entity === secondary.entity)
    secondary = { labels: {} };
  if (info.group)
    secondary.labels = {
      ...secondary.labels,
      ...Object.fromEntries(
        contextLanguages.flatMap((l, i) =>
          info.group[i] ? [[l, info.group[i]]] : [],
        ),
      ),
    };
  // Keep the direction of a modifier: history of X differs from using X to teach history.
  const phrases = info.original ? [info.original] : [];
  function related(code, name, aspect) {
    const connectors = {
      ar: [""],
      en: [" of ", " of the "],
      es: [" de ", " de la ", " del ", " de los ", " de las "],
      fr: [" de ", " de l’", " du ", " des ", " de la "],
      de: [" der ", " des ", " von "],
    };
    const forms = (connectors[code] || []).map(
      (link) => aspect + (link || " ") + name,
    );
    if (code === "en") forms.push(name + " " + aspect);
    if (!forms.length) forms.push(name + " " + aspect);
    phrases.push(...forms);
    if (code === "fr" && /^[aeiouyœ]/.test(key(name)))
      return aspect + " de l’" + name;
    return forms[0];
  }
  if (info.group) related(lang, info.subject, info.focus);
  for (const [code, label] of Object.entries(main.labels)) {
    if (code === lang) continue;
    names.push(label);
    const aspect = secondary.labels[code];
    if (aspect) focus.push(aspect);
    if (!info.focus || aspect)
      pairs.push(
        info.group
          ? related(code, label, aspect)
          : [label, aspect].filter(Boolean).join(" "),
      );
  }
  const native = distinct([
    main.labels[lang],
    main.article,
    ...(main.aliases || []),
  ]).filter((n) => usable(n) && key(n) !== key(info.subject));
  names.splice(2, 0, ...native.slice(0, 1));
  if (info.group && native.length)
    pairs.push(related(lang, native[0], info.focus));
  const translated = translation(info.subject);
  if (translated) names.splice(1, 0, translated);
  const aliases = distinct(names)
    .filter((n) => key(n) !== key(info.subject))
    .slice(0, 6);
  const aspects = distinct([
    ...focus,
    ...Object.values(secondary.labels),
  ]).slice(0, 7);
  return {
    subject: info.subject,
    aliases,
    focus: aspects,
    phrases: distinct(phrases).filter((t) =>
      [info.subject, ...aliases].some((a) => t.includes(a)),
    ),
    pairs: distinct(pairs).filter((pair) =>
      aliases.some((a) => pair.includes(a)),
    ),
    entity: main.entity,
    ambiguous: main.ambiguous || secondary.ambiguous,
    failed: main.failed || secondary.failed,
  };
}
