import { placeFor } from "./places.js";
import { language2 } from "./advanced.js";
import { translation } from "./media.js";
import {
  nameKey,
  nameStatements,
  packagedTopic,
  usableName as usable,
} from "./topic-names.js";
import { worldPlaceFor, worldPlaceById } from "./world-places.js";
import {
  parseIntent,
  fold,
  literatureRequest,
  subjectLabels,
} from "./search-intent.js";
import { authorityFor } from "./name-authority.js";
import { questionIntent } from "./question-intent.js";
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
// Detect script, not nationality. A label lookup can still match any language.
const scripts = [
  ["fa", /[پچژگ]/],
  ["ur", /[ےڑٹڈں]/],
  ["ar", /\p{Script=Arabic}/u],
  ["uk", /[іІєЄїЇґҐ]/],
  ["ru", /\p{Script=Cyrillic}/u],
  ["ja", /[ぁ-ヿ]/],
  ["ko", /\p{Script=Hangul}/u],
  ["zh", /\p{Script=Han}/u],
  ["hi", /\p{Script=Devanagari}/u],
  ["el", /\p{Script=Greek}/u],
  ["he", /\p{Script=Hebrew}/u],
  ["bn", /\p{Script=Bengali}/u],
  ["am", /\p{Script=Ethiopic}/u],
  ["th", /\p{Script=Thai}/u],
  ["ta", /\p{Script=Tamil}/u],
  ["te", /\p{Script=Telugu}/u],
  ["ml", /\p{Script=Malayalam}/u],
  ["pa", /\p{Script=Gurmukhi}/u],
  ["hy", /\p{Script=Armenian}/u],
  ["ka", /\p{Script=Georgian}/u],
  ["km", /\p{Script=Khmer}/u],
  ["my", /\p{Script=Myanmar}/u],
  ["kn", /\p{Script=Kannada}/u],
  ["gu", /\p{Script=Gujarati}/u],
  ["si", /\p{Script=Sinhala}/u],
  ["lo", /\p{Script=Lao}/u],
];
const script = (s) =>
  scripts.find(([, pattern]) => pattern.test(s))?.[0] || "en";
const priority = (lang, preferred) => [
  ...new Set(
    [
      preferred,
      "en",
      "ar",
      lang,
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
    ].filter(Boolean),
  ),
];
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
  let failed = false;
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
    if (signal?.aborted) throw e;
    failed = true;
  }
  if (!entity) {
    const data = await api(
      "www.wikidata.org",
      { action: "wbsearchentities", language: lang, search: term, limit: 5 },
      signal,
    );
    const hits = (data.search || []).filter(
      (r) => nameKey(r.match?.text || r.label || "") === nameKey(term),
    );
    if (hits.length !== 1)
      return { ambiguous: hits.length > 1, failed, labels: {} };
    entity = hits[0].id;
  }
  if (!/^Q\d+$/.test(entity)) return { labels: {} };
  const answer = await api(
    "www.wikidata.org",
    {
      action: "wbgetentities",
      ids: entity,
      props: "labels|aliases|claims|descriptions",
    },
    signal,
  );
  const item = answer.entities?.[entity];
  if (
    !item ||
    item.claims?.P31?.some(
      (c) => c.mainsnak?.datavalue?.value?.id === "Q4167410",
    ) ||
    /disambiguation page/i.test(item.descriptions?.en?.value || "")
  )
    return { ambiguous: true, labels: {} };
  const labels = {};
  for (const l of Object.keys(item.labels || {})) {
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
  const variants = Object.fromEntries(
    Object.entries(item.aliases || {}).map(([code, values]) => [
      code,
      values.map((a) => a.value),
    ]),
  );
  const result = { entity, labels, variants, article, ...nameStatements(item) };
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
  const clean = (literatureRequest(q)?.subject ?? q)
    .trim()
    .replace(
      /^(?:[أا]بحث عن|[أا]ريد(?: معرفة)?|أحتاج إلى|find me|search for)\s+/i,
      "",
    )
    .replace(
      /^(?:كتب ومراجع|كتب|مراجع|دراسات|أبحاث|ابحاث|مقالات|مصادر|معلومات|بحث|books?|articles?|studies)\s+(?:(?:تتحدث|تتناول|تبحث|تدور)\s+)?(?:عن|حول|في|on|about)\s+(?:موضوع\s+)?/i,
      "",
    );
  const question = questionIntent(clean);
  const literal = question.subject.match(
    /^(?:"([^"]+)"|«([^»]+)»|“([^”]+)”)$/u,
  );
  const angle = {
    questionFocus: question.focus,
    entityType: question.entityType,
  };
  const quoted = literal && (literal[1] || literal[2] || literal[3]).trim();
  if (quoted)
    return {
      ...angle,
      subject: quoted,
      exact: true,
    };
  // Keep an explicit "history of X" modifier and other established
  // constraints. In a question the angle is a hint, not a mandatory word
  // that would eliminate pages mentioning X without repeating the question.
  const original = parseIntent(clean)?.subject || clean;
  const direct = splitTopic(original);
  if (
    direct.group &&
    (!question.entityType || fold(direct.subject) === fold(question.subject)) &&
    !/[؟?]$/u.test(clean)
  )
    return direct;
  if (question.focus || question.entityType) {
    const pair =
      question.focus === "effects"
        ? question.subject.match(/^(.+?)\s+(?:على|في|on|and)\s+(.+)$/iu)
        : ["comparison", "relations", "commerce"].includes(question.focus)
          ? question.subject.match(
              /^(.+?)\s+(?:(?:مع|مقابل|and|versus|vs|with|et|y|und)\s+|و\s*)(.+)$/iu,
            )
          : null;
    if (pair) return { ...angle, subject: pair[1], focus: pair[2] };
    return { ...angle, ...splitTopic(question.subject) };
  }
  return direct;
}
function splitTopic(subject) {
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
function combine(item, place) {
  return {
    ...item,
    place: place?.place,
    labels: { ...place?.labels, ...item.labels },
    local: place?.aliases || [],
    historical: [...(place?.historical || []), ...(item.historical || [])],
  };
}

async function identify(term, preferred, signal, lang, localOnly) {
  if (!usable(term)) return { labels: {} };
  // Unvocalized Arabic collapses Oman and Amman. Keep this collision even
  // when the offline country list contains only one of the two entities.
  if (term === "عمان") return { labels: {}, ambiguous: true };
  const regional = await placeFor(term).catch(() => null);
  if (regional?.aliases.length)
    return {
      place: regional.place,
      labels: {
        en: regional.aliases.find((s) => /^[a-z]/i.test(s)),
        ar: regional.aliases.find((s) => /^[ء-ي]/.test(s)),
      },
      local: regional.aliases,
    };
  const authority = await authorityFor(term, signal);
  if (authority)
    return {
      labels: {},
      local: authority.aliases,
      historical: authority.historical,
      entity: authority.entity,
      ambiguous: authority.ambiguous,
      source: authority.source,
      links: authority.links,
      snapshot: true,
    };
  const place = worldPlaceFor(term, preferred, signal).catch(() => undefined);
  const offline =
    localOnly || typeof navigator === "undefined" || navigator.onLine === false;
  let item = offline
    ? { labels: {} }
    : await resolve(term, preferred, signal, lang).catch(() => ({
        labels: {},
        failed: true,
      }));
  // Never guess past an explicit ambiguity. An outage is different from an
  // ambiguous answer. Only the former can fall back to the local dictionary.
  if (item.ambiguous) return item;
  let geo = await place;
  if (!item.entity && !geo) {
    const stored = await packagedTopic(term);
    if (stored?.ambiguous) return stored;
    if (stored?.entity) item = { ...stored, failed: item.failed };
  }
  if (item.entity) {
    const ids = item.geonames || [];
    if (!ids.includes(geo?.place)) {
      // A city and a person called by the same name must not be merged.
      geo = ids.length
        ? await worldPlaceById(ids[0], preferred, signal).catch(() => undefined)
        : undefined;
    }
  }
  return combine(item, geo);
}

function alternatives(main, term, lang, preferred) {
  const codes = priority(lang, preferred);
  const labels = main.labels;
  const variants = main.variants || {};
  const common = codes.flatMap(
    (c) => variants[c]?.filter(usable).slice(0, 2) || [],
  );
  const official = (main.official || []).filter((s) =>
    codes.includes(script(s)),
  );
  const historic = (main.historical || []).filter(usable);
  const candidates = [
    ...(main.source ? main.local : []),
    labels[preferred],
    labels.en,
    labels.mul,
    ...historic.slice(0, 3),
    variants.en?.[0],
    labels.ar,
    labels[lang],
    main.article,
    ...(main.local || []).slice(0, 6),
    ...(main.originals || []).slice(0, 3),
    ...(variants[lang] || []).slice(0, 2),
    ...(variants.ar || []).slice(0, 1),
    !main.source && translation(term),
    ...official.slice(0, 1),
    ...codes.map((c) => labels[c]),
    ...common,
    ...historic,
    ...(main.local || []),
    ...Object.values(labels),
  ];
  const unique = new Map();
  let length = 0;
  for (const name of candidates) {
    if (
      !usable(name) ||
      name.length < 2 ||
      /^([A-Z]{2,4}|[A-Za-z]{1,2})$/.test(name)
    )
      continue;
    const k = fold(name);
    if (
      !k ||
      k === fold(term) ||
      unique.has(k) ||
      length + name.length + 3 > 700
    )
      continue;
    unique.set(k, name);
    length += name.length + 3;
    if (unique.size === 12) break;
  }
  return [...unique.values()];
}

export async function discover(q, language, signal) {
  const info = decompose(q);
  if (info.exact)
    return { ...info, aliases: [], focus: [], phrases: [], pairs: [] };
  const labels = !info.focus && subjectLabels(info.subject);
  if (labels) {
    const aliases = labels.filter((s) => fold(s) !== fold(info.subject));
    return {
      ...info,
      aliases,
      focus: [],
      phrases: [],
      pairs: aliases,
      snapshot: true,
    };
  }
  const preferred = language2(language);
  // If a question has no recognized frame, keep the unresolved text out
  // of Wikipedia and Wikidata lookups, including compound-name retries.
  const localOnly =
    !info.questionFocus &&
    /[؟?]|^(?:كيف|هل|متى|من|أين|لماذا|ما|ماذا|what|how|who|where|why|when)\s/iu.test(
      (literatureRequest(q)?.subject || q).trim(),
    );
  const lookup = (term) =>
    identify(term, preferred, signal, info.lang, localOnly);
  let [main, secondary, whole] = await Promise.all([
    lookup(info.subject),
    lookup(info.group ? "" : info.focus),
    lookup(info.checkWhole),
  ]);
  if (
    info.checkWhole &&
    (whole.entity ||
      whole.source ||
      whole.place ||
      (!main.entity &&
        !secondary.entity &&
        !main.place &&
        !secondary.place &&
        !main.source &&
        !secondary.source))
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
    !main.source &&
    !main.place &&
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
      if (
        (topic.entity || topic.place) &&
        aspect.entity &&
        topic.entity !== aspect.entity
      ) {
        main = topic;
        secondary = aspect;
        info.subject = rest;
        info.focus = head;
      }
    }
  }
  const lang = info.lang || script(info.subject);
  const focus = info.focus ? [info.focus] : [],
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
  const aliases = main.ambiguous
    ? []
    : alternatives(main, info.subject, lang, preferred);
  const historical = aliases
    .map((a) => main.historical?.find((h) => fold(h) === fold(a)))
    .filter(Boolean);
  for (const name of aliases) {
    const code =
      Object.keys(main.labels).find(
        (c) => main.labels[c] === name && secondary.labels[c],
      ) || script(name);
    const aspect =
      secondary.labels[code] || (info.focus && code === lang ? info.focus : "");
    if (aspect) focus.push(aspect);
    if (!info.focus || aspect)
      pairs.push(
        info.group
          ? related(code, name, aspect)
          : [name, aspect].filter(Boolean).join(" "),
      );
  }
  const aspects = distinct([
    ...focus,
    ...alternatives(
      secondary,
      info.focus || "",
      script(info.focus || ""),
      preferred,
    ),
  ]).slice(0, 7);
  return {
    subject: info.subject,
    questionFocus: info.questionFocus,
    entityType: info.entityType,
    source: main.source,
    links: main.links,
    aliases,
    focus: aspects,
    phrases: distinct(phrases).filter((t) =>
      [info.subject, ...aliases].some((a) => t.includes(a)),
    ),
    pairs: distinct(pairs).filter((pair) =>
      aliases.some((a) => pair.includes(a)),
    ),
    entity: main.entity,
    place: main.place,
    historical,
    snapshot: main.snapshot,
    ambiguous: main.ambiguous || secondary.ambiguous,
    failed: main.failed || secondary.failed,
  };
}
