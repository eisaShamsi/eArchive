import { locales } from "./ui-language.js";
import {
  catalogueDescription,
  shorten,
  indexedOverview,
} from "./result-description.js";
import { extractOverview } from "./summary-extract.js";
import editorial from "./ui-locales/summaries.js";
import gulfBriefs from "./ui-locales/gulf-briefs.js";
import notices from "./ui-locales/summary-notices.js";
import genealogy, {
  arabicDescriptions,
} from "./ui-locales/genealogy-summaries.js";

const words = {
  matches: [
    "مواضع المطابقة في النص",
    "Indexed text matches",
    "Correspondances dans le texte",
    "Coincidencias en el texto",
    "索引文本匹配",
  ],
  selectedAbstract: [
    "مقتطف من ملخّص المصدر",
    "Selected sentences from the abstract",
    "Phrases extraites du résumé",
    "Frases del resumen original",
    "来源摘要选段",
  ],
  selectedDescription: [
    "مقتطف من وصف المصدر",
    "Selected sentences from the description",
    "Phrases extraites de la description",
    "Frases de la descripción",
    "来源说明选段",
  ],
  full: [
    "عرض النص المتاح كاملًا",
    "Show all available text",
    "Afficher tout le texte disponible",
    "Ver todo el texto disponible",
    "查看全部可用文本",
  ],
  catalogue: [
    "نبذة من بيانات الفهرس",
    "Catalogue overview",
    "Aperçu de la notice",
    "Reseña de la ficha",
    "目录信息概览",
  ],
  abstract: [
    "ملخّص المصدر",
    "Source abstract",
    "Résumé de la source",
    "Resumen de la fuente",
    "来源摘要",
  ],
  description: [
    "وصف المصدر",
    "Source description",
    "Description de la source",
    "Descripción de la fuente",
    "来源说明",
  ],
  editorial: [
    "نبذة الأرشيف",
    "Archive summary",
    "Résumé de l’archive",
    "Resumen del archivo",
    "档案馆简介",
  ],
  excerpt: [
    "مقتطف من النص المتاح",
    "Excerpt from the available text",
    "Extrait du texte disponible",
    "Extracto del texto disponible",
    "可用文本摘录",
  ],
  viewExcerpt: [
    "عرض المقتطف الأصلي",
    "Show original excerpt",
    "Afficher l’extrait original",
    "Mostrar extracto original",
    "查看原文摘录",
  ],
  original: [
    "عرض الملخص الأصلي",
    "Show original summary",
    "Afficher le résumé original",
    "Mostrar resumen original",
    "查看原文摘要",
  ],
  translated: [
    "ترجمة آلية للملخص",
    "Machine-translated summary",
    "Résumé traduit automatiquement",
    "Resumen traducido automáticamente",
    "机器翻译摘要",
  ],
  wait: [
    "جارٍ ترجمة الملخص…",
    "Translating summary…",
    "Traduction du résumé…",
    "Traduciendo resumen…",
    "正在翻译摘要…",
  ],
  failed: [
    "تعذّرت ترجمة الملخص حاليًا. يمكنك مراجعة النص الأصلي.",
    "Translation is unavailable. You can read the original below.",
    "Traduction indisponible. Vous pouvez consulter le texte original.",
    "Traducción no disponible. Puedes consultar el original.",
    "暂时无法翻译摘要，可查看原文。",
  ],
  local: [
    "الترجمة على هذا الجهاز غير متاحة لهذا الملخص.",
    "On-device translation is unavailable for this summary.",
    "Traduction sur l’appareil indisponible pour ce résumé.",
    "La traducción local no está disponible para este resumen.",
    "设备暂不支持翻译此摘要。",
  ],
  retry: ["إعادة المحاولة", "Try again", "Réessayer", "Reintentar", "重试"],
};
const noticeLabels = new Set(notices.map((row) => row[0]));
const editorialTexts = new Set(editorial.map((row) => row[0]));
const fixed = new Map(
  [...editorial, ...genealogy, ...notices].map((row) => [row[0], row]),
);
for (const [source, arabic] of Object.entries(arabicDescriptions)) {
  fixed.set(source, [arabic, ...fixed.get(source).slice(1)]);
}
const patterns = notices
  .filter((row) => row[0].includes("{0}"))
  .map((row) => ({
    row,
    parts: row[0].split(/\{\d+\}/),
  }));
// Interpolate only literal catalogue templates. Never reinterpret source text
// as markup, regular expressions or additional placeholders.
function notice(text, index) {
  const exact = fixed.get(text);
  if (exact) return exact[index];
  for (const { parts, row } of patterns) {
    if (!text.startsWith(parts[0]) || !text.endsWith(parts.at(-1))) continue;
    const values = [];
    let start = parts[0].length;
    for (let i = 1; i < parts.length; i++) {
      const last = i === parts.length - 1;
      const end = last
        ? text.length - parts[i].length
        : text.indexOf(parts[i], start);
      if (end <= start) break;
      const value = text.slice(start, end);
      if (!row[0].includes(" · ") && value.includes(" · ")) break;
      values.push(value);
      start = end + parts[i].length;
    }
    if (values.length === parts.length - 1)
      return row[index].replace(/\{(\d+)\}/g, (_, id) => values[id]);
  }
}
const regionalNames = new Map();
function placeName(text, locale) {
  if (!regionalNames.has(locale)) {
    const ar = new Intl.DisplayNames(["ar"], { type: "region" });
    const target = new Intl.DisplayNames([locale], { type: "region" });
    const names = new Map();
    for (let n = 0; n < 676; n++) {
      const code = String.fromCharCode(65 + Math.floor(n / 26), 65 + (n % 26));
      const name = ar.of(code);
      if (name && name !== code) names.set(name, target.of(code));
    }
    regionalNames.set(locale, names);
  }
  return regionalNames.get(locale).get(text) || text;
}
export function localSummary(record, locale) {
  const text = record.summary;
  if (typeof text !== "string" || !text.trim()) return;
  const index = locales.indexOf(locale);
  if (record.brief?.[0] === text && typeof record.brief[index] === "string")
    return record.brief[index];
  const complete = notice(text, index);
  if (complete) return complete;
  if (record.format === "genealogy" && record.reference) {
    if (text === record.reference) return text;
    const suffix = " · " + record.reference;
    if (text.endsWith(suffix)) {
      const source = fixed.get(text.slice(0, -suffix.length));
      if (source) return source[index] + suffix;
    }
  }
  const segments = text.split(" · ");
  if (segments.length > 1) {
    const parts = segments.map((part) => notice(part, index));
    if (parts[0] && text.startsWith("نُشر في "))
      parts[1] = placeName(segments[1], locale);
    if (parts.some(Boolean))
      return parts.map((part, i) => part || segments[i]).join(" · ");
  }
  if (!/\p{L}/u.test(text) || /^https?:\/\/\S+$/.test(text)) return text;
}

// The catalogue's material language may differ from its abstract language.
// Prefer detecting the actual abstract on-device. Skip ambiguous identifications.
async function detectLanguage(text, signal) {
  const detector = globalThis.LanguageDetector;
  if (!detector || (await detector.availability()) !== "available") return;
  const model = await detector.create({ signal });
  let detected;
  try {
    [detected] = await model.detect(text, { signal });
  } finally {
    model.destroy?.();
  }
  if (!(detected?.confidence >= 0.8)) return;
  const source = detected.detectedLanguage;
  if (!source || source === "und") return;
  return source;
}
async function onDevice(text, source, target, signal) {
  if (source.split("-")[0] === target) return text;
  const translator = globalThis.Translator;
  const opts = { sourceLanguage: source, targetLanguage: target };
  if (!translator || (await translator.availability(opts)) !== "available")
    return;
  const session = await translator.create({ ...opts, signal });
  try {
    const output = await session.translate(text, { signal });
    if (output?.trim() && output !== text) return output;
  } finally {
    session.destroy?.();
  }
}

// Prefer complete sentences. Bound UTF-8 size, including surrogate pairs, so
// long public abstracts can be translated without dropping their final lines.
export function chunks(text) {
  const result = [];
  let current = "";
  let size = 0;
  for (const char of text) {
    const n = encodeURIComponent(char).length;
    if (
      current &&
      (size + n > 4100 || (size > 2200 && /[.?!。！？؟\n]$/u.test(current)))
    ) {
      let cut = current.length;
      if (size + n > 4100) {
        const space = current.lastIndexOf(" ") + 1;
        if (space > current.length / 2) cut = space;
      }
      result.push(current.slice(0, cut));
      current = current.slice(cut);
      size = encodeURIComponent(current).length;
    }
    current += char;
    size += n;
  }
  if (current) result.push(current);
  return result;
}
async function fromGoogle(text, target, signal) {
  const results = [];
  for (const chunk of chunks(text.toWellFormed?.() ?? text)) {
    if (!chunk.trim()) {
      results.push(chunk);
      continue;
    }
    const params = new URLSearchParams({
      client: "gtx",
      sl: "auto",
      tl: target === "zh" ? "zh-CN" : target,
      dt: "t",
      q: chunk,
    });
    const resp = await fetch(
      "https://translate.googleapis.com/translate_a/single?" + params,
      {
        signal,
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
      },
    );
    if (!resp.ok) throw Error("Translation unavailable");
    const data = await resp.json();
    if (!Array.isArray(data?.[0])) throw Error("Missing translation");
    const output = data[0]
      .map((segment) => (typeof segment?.[0] === "string" ? segment[0] : ""))
      .join("");
    if (
      !output.trim() ||
      (output.trim() === chunk.trim() &&
        data[2]?.split("-")[0] !== target &&
        /\p{L}/u.test(chunk))
    )
      throw Error("Untranslated response");
    results.push(output.trim());
  }
  return results.join(target === "zh" ? "" : " ");
}
// Older browsers lack LanguageDetector. Accept strong signals in the text
// itself so clearly same-language descriptions also work offline.
const markers = {
  ar: /^(هذا|هذه|التي|الذي|ويتناول|يتناول|تعرض|تتناول|وتشمل|تحتوي|يتضمن|تتضمن|عن|الى|على|في|من|مع|بين|خلال|حول|عند|وقد|تاريخ|دراسة|مجموعة|الوثائق|الكتاب|المصادر|يحلل|تبحث|يبحث|تدرس|يدرس|الارشيف|السجلات|العربية|التاريخية)$/,
  en: /^(the|this|that|with|from|which|were|for|and|about|between|their|during|these|have|into|of|in|is|are|study|examines|describes|outlines|explores|records|history|historical|archives)$/,
  fr: /^(le|les|des|une|aux|du|sur|dans|pour|par|avec|cette|ces|qui|est|sont|entre|et|au|ce|ont|recherche|etude|analyse|archives|histoire)$/,
  pt: /^(das|dos|os|uma|sao|ou|nao|com|seu|sua|pela|pelo|pelas|nos|em)$/,
  es: /^(el|los|las|del|una|con|para|como|por|su|esta|este|sobre|sus|desde|entre|que|son|es|fue|hasta|y|investigacion|estudio|analiza|archivos|historia)$/,
};
function sameLanguage(text, target) {
  if (target === "zh")
    return (
      !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(
        text,
      ) && (text.match(/\p{Script=Han}/gu)?.length || 0) > text.length / 2
    );
  if (!markers[target]) return false;
  const terms = new Set(
    text
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/\p{L}+/gu),
  );
  // Two Arabic definite articles are useful evidence even in a short
  // description with no common verbs. Avoid treating all Arabic-script
  // languages as Arabic.
  if (
    target === "ar" &&
    !/[پچژگھٹڈڑںے]/u.test(text) &&
    [...terms].filter((word) => /^و?ال[ء-ي]{2,}/.test(word)).length >= 2
  )
    return true;
  const scores = Object.entries(markers).map(([code, pattern]) => [
    code,
    [...terms].filter((word) => pattern.test(word)).length,
  ]);
  const score = scores.find(([code]) => code === target)[1];
  return (
    score >= 2 &&
    !(target === "es" && scores.some(([code, n]) => code === "pt" && n > 0)) &&
    scores.every(([code, n]) => code === target || score >= n + 2)
  );
}
const translations = new Map();
export async function translateSummary(record, target, online, signal) {
  const text = record.summary;
  if (typeof text !== "string" || !text.trim()) return;
  const local = localSummary(record, target);
  if (local) return { text: local };
  const remote =
    online &&
    !["notice", "metadata", "extract", "excerpt"].includes(
      record.summaryKind,
    ) &&
    record.publicSummary === true &&
    !/https?:\/\/|www\.|\S+@\S+/i.test(text);
  const key = JSON.stringify([target, remote, text]);
  if (translations.has(key)) return translations.get(key);
  let translated, source;
  try {
    source = await detectLanguage(text, signal);
    if (source) translated = await onDevice(text, source, target, signal);
  } catch {
    signal.throwIfAborted();
  }
  if (!source && sameLanguage(text, target)) return { text };
  if (!translated && remote)
    translated = await fromGoogle(text, target, signal);
  signal.throwIfAborted();
  if (!translated) return;
  const result = { text: translated, machine: translated !== text };
  if (translations.size >= 40)
    translations.delete(translations.keys().next().value);
  translations.set(key, result);
  return result;
}

// Notices about scans, restrictions and search matches used to occupy the
// same field as abstracts. Preserve those notes without promoting them to
// descriptions of the item's contents, including in older saved records.
function isNotice(text) {
  const known = (part) =>
    noticeLabels.has(part) || (!fixed.has(part) && !!notice(part, 0));
  return known(text) || (text.includes(" · ") && text.split(" · ").some(known));
}

const clean = (value) =>
  typeof value === "string"
    ? value
        .trim()
        .slice(0, 6000)
        .replace(/[\uD800-\uDBFF]$/, "")
    : "";
const isText = (text) =>
  /\p{L}/u.test(text) && !/^(?:https?:\/\/|www\.)\S+$/i.test(text);

// Excerpts are direct quotations of existing evidence. Do not send them to
// online translation services. Prefer a passage in the requested language.
function passage(record, locale, skipVisible = false) {
  const options = [record.excerpt];
  if (Array.isArray(record.passages))
    for (const row of record.passages.slice(0, 8)) options.push(row?.excerpt);
  const visible = skipVisible
    ? clean(record.excerpt || record.passages?.[0]?.excerpt)
    : "";
  const texts = options
    .map(clean)
    .filter(
      (text) =>
        isText(text) &&
        text !== visible &&
        text !== record.title &&
        !isNotice(text),
    );
  return texts.find((t) => sameLanguage(t, locale)) || texts[0];
}

// A shelfmark alone is not unique across collections. Only use these
// editorial notes for the corresponding archive. Keep them out of search
// evidence, which must remain attributable to the original provider.
function archiveBrief(record, locale) {
  const id = record.reference || record.author;
  if (
    record.format !== "records" ||
    typeof id !== "string" ||
    !Object.hasOwn(gulfBriefs, id)
  )
    return;
  const origin = id.startsWith("IOR/")
    ? "https://www.qdl.qa/"
    : "https://agda.ae/";
  if (
    record.gulf !== true &&
    !(
      Array.isArray(record.refs) &&
      record.refs.some(
        (row) => typeof row?.[1] === "string" && row[1].startsWith(origin),
      )
    )
  )
    return;
  return gulfBriefs[id][locales.indexOf(locale)];
}

function overview(text, kind, record, locale, compact) {
  const shorter =
    kind === "abstract" || kind === "description"
      ? extractOverview(text, record, locale, compact)
      : compact
        ? shorten(text, 185)
        : text;
  return {
    kind,
    text: shorter,
    ...(shorter !== text && !compact && { full: text }),
  };
}

// This function is synchronous and safe for every search card. The detail
// panel may replace its fallback after an explicit translation setting allows it.
export function describeResult(record, locale, compact = false) {
  const text = clean(record.summary) || clean(record.brief?.[0]);
  const tagged = record.summaryKind;
  const extract = tagged === "extract" || tagged === "excerpt";
  const advisory =
    text &&
    (tagged === "notice" ||
      tagged === "metadata" ||
      isNotice(text) ||
      !isText(text) ||
      text === record.reference ||
      text === record.category);
  const preserved = clean(record.summaryNotice);
  const note = advisory
    ? localSummary(record, locale) || text
    : preserved && (localSummary({ summary: preserved }, locale) || preserved);
  const available = !advisory && text && text !== record.title;
  const matches = indexedOverview(record.passages, locale);
  if (!available) {
    const brief = archiveBrief(record, locale);
    if (brief)
      return { ...overview(brief, "editorial", record, locale, compact), note };
  }
  const source = available
    ? text
    : passage(record, locale, compact && !!matches);
  let pending;
  if (source) {
    const kind =
      !available || extract
        ? "excerpt"
        : record.brief?.[0] === text || editorialTexts.has(text)
          ? "editorial"
          : tagged === "abstract"
            ? "abstract"
            : "description";
    const input = { summary: source, summaryKind: kind };
    if (available) {
      input.brief = record.brief;
      input.reference = record.reference;
      input.format = record.format;
      if (
        !extract &&
        source === record.summary &&
        record.publicSummary === true
      )
        input.publicSummary = true;
    }
    const local =
      localSummary(input, locale) || (sameLanguage(source, locale) && source);
    if (local)
      return { ...overview(local, kind, record, locale, compact), note };
    if (!compact) pending = { kind, input };
    if (available && !extract) {
      const quote = passage(record, locale, compact && !!matches);
      if (quote && sameLanguage(quote, locale))
        return {
          kind: "excerpt",
          text: compact ? shorten(quote, 185) : quote,
          note,
          pending,
        };
    }
  }
  if (matches && !record.subjects?.length)
    return { kind: "matches", text: matches, note, pending };
  return {
    kind: "catalogue",
    text: catalogueDescription(record, locale, compact),
    note,
    pending,
  };
}

const sessions = new WeakMap();
function element(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}
function refresh(root) {
  const state = sessions.get(root);
  if (!state) return;
  state.request?.abort();
  state.request = null;
  const { record, allowNetwork, compact } = state;
  const index = Math.max(
    0,
    locales.indexOf(document.documentElement.lang.split("-")[0]),
  );
  const locale = locales[index];
  const label = (id) => words[id][index];
  root.lang = locale;
  root.dir = index ? "ltr" : "rtl";
  const summary = describeResult(record, locale, compact);
  const show = ({ kind, text, machine, full }) => {
    root.dataset.summaryKind = kind;
    const heading = full
      ? kind === "abstract"
        ? "selectedAbstract"
        : "selectedDescription"
      : kind;
    root.replaceChildren(element("span", label(heading), "summaryOrigin"));
    if (machine) root.append(element("small", label("translated")));
    root.append(
      element(
        compact || root.tagName === "SPAN" ? "span" : "p",
        text,
        "summaryText",
      ),
    );
    if (full) {
      const details = element("details", "");
      details.append(element("summary", label("full")), element("p", full));
      root.append(details);
    }
    if (!compact && summary.note) {
      const note = element("span", summary.note, "summaryNotice");
      note.dir = "auto";
      root.append(note);
    }
  };
  show(summary);
  if (!summary.pending) return;
  const { kind, input } = summary.pending;
  const request = (state.request = new AbortController());
  const timer = setTimeout(() => request.abort(), 18000);
  const online = kind !== "excerpt" && allowNetwork();
  root.append(element("small", label("wait")));
  translateSummary(input, locale, online, request.signal)
    .catch(() => undefined)
    .then((result) => {
      if (
        !root.isConnected ||
        state.request !== request ||
        sessions.get(root) !== state
      )
        return;
      if (result) {
        show({
          ...overview(result.text, kind, record, locale, false),
          machine: result.machine,
        });
        if (result.text === input.summary) return;
      } else {
        show(summary);
        root.append(
          element(
            "small",
            label(online && input.publicSummary ? "failed" : "local"),
          ),
        );
        const retry = element("button", label("retry"));
        retry.type = "button";
        retry.onclick = () => refresh(root);
        root.append(retry);
      }
      const details = document.createElement("details");
      const source = element("p", input.summary);
      source.dir = "auto";
      source.lang = "";
      details.append(
        element(
          "summary",
          label(kind === "excerpt" ? "viewExcerpt" : "original"),
        ),
        source,
      );
      root.append(details);
    })
    .finally(() => clearTimeout(timer));
}
export function attachSummary(root, record, options = {}) {
  root.translate = false;
  root.classList.add("localizedSummary");
  sessions.get(root)?.request?.abort();
  const allowNetwork = typeof options === "function" ? options : () => false;
  sessions.set(root, {
    record,
    allowNetwork,
    compact: options?.compact === true,
  });
  refresh(root);
}
export function clearSummaries(container) {
  for (const root of container.querySelectorAll(".localizedSummary")) {
    const state = sessions.get(root);
    if (state) {
      state.request?.abort();
      state.request = null;
      sessions.delete(root);
    }
  }
}
export function setupSummaries() {
  const update = () =>
    document.querySelectorAll(".localizedSummary").forEach(refresh);
  new MutationObserver(update).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"],
  });
  window.addEventListener("summary-preferences", update);
}
