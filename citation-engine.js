// The formatter receives local, pinned CSL files. No URLs in records or
// styles are dereferenced. Each session owns its processors and record set.
import CSL from "citeproc";
const localeCodes = {
  ar: "ar",
  en: "en-US",
  fr: "fr-FR",
  es: "es-ES",
  zh: "zh-CN",
};
const scanTerms = {
  ar: ["الورقة", "الصورة"],
  en: ["fol.", "image"],
  fr: ["folio", "image"],
  es: ["folio", "imagen"],
  zh: ["叶码", "图像"],
};
const labels = ["page", "chapter", "section", "volume", "paragraph"];
const plain = (s) =>
  String(s ?? "")
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069<>]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 90);
const entities = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
function decode(str) {
  return str.replace(
    /&(amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[\da-f]{1,6});/gi,
    (match, k) => {
      if (k[0] !== "#") return entities[k.toLowerCase()] || match;
      const n = k[1] === "x" ? parseInt(k.slice(2), 16) : Number(k.slice(1));
      return n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    },
  );
}
// Treat processor markup as data. Never insert generated HTML into the DOM.
// Retain typography for Word, the clipboard and the preview.
export function citationRuns(html) {
  const runs = [],
    stack = [{}];
  let space = false;
  for (const part of html.match(/<[^>]*>|[^<]+|</gu) || []) {
    const tag = part.match(/^<(\/?)(\w+)/);
    if (tag) {
      const name = tag[2].toLowerCase();
      if (["div", "br", "p"].includes(name)) space = true;
      if (tag[1]) {
        if (stack.length > 1) stack.pop();
      } else if (!part.endsWith("/>") && name !== "br") {
        const fmt = { ...stack.at(-1) };
        if (["b", "strong"].includes(name)) fmt.bold = true;
        if (["em", "i"].includes(name)) fmt.italic = true;
        if (/font-style:\s*normal/.test(part)) delete fmt.italic;
        stack.push(fmt);
      }
      continue;
    }
    const decoded = decode(part).replace(/ +،/gu, "،");
    let text = decoded.replace(/\s+/gu, " ").trim();
    if (!text) {
      space = true;
      continue;
    }
    if (runs.length && !text.startsWith("،") && (space || /^\s/u.test(decoded)))
      text = " " + text;
    space = /\s$/u.test(decoded);
    runs.push({ ...stack.at(-1), text });
  }
  return runs;
}
const flatten = (runs) => runs.map((r) => r.text).join("");
function citationItem(item, id, mark, lang, style) {
  const out = { id };
  if (mark && labels.includes(mark.label) && plain(mark.value)) {
    out.label = mark.label;
    out.locator = plain(mark.value);
  }
  const location = item.custom?.eArchive;
  if (location && style !== "vancouver") {
    const [folio, page] = scanTerms[lang];
    const parts = [
      location.folio && folio + " " + plain(location.folio),
      location.page && page + " " + plain(location.page),
    ].filter(Boolean);
    if (parts.length) {
      const comma = lang === "ar" ? "، " : lang === "zh" ? "，" : ", ";
      out.suffix = comma + parts.join(comma);
    }
  }
  return out;
}

export function createFormatter(styles, locales) {
  // A Chicago processor compiles thousands of macros. Reuse it for changes
  // to pinpoints. Keep at most three styles for this single citation dialog.
  const cache = new Map();
  return function format(rows, style, lang, marks = []) {
    if (
      !rows.length ||
      !Object.hasOwn(styles, style) ||
      !Object.hasOwn(localeCodes, lang)
    )
      throw Error("Unsupported citation request");
    const notes = style === "notes";
    const unique = new Map(),
      byId = new Map();
    const ids = rows.map(({ item, work }) => {
      if (!unique.has(work)) unique.set(work, item.id);
      const id = notes ? item.id : unique.get(work);
      if (!byId.has(id)) byId.set(id, item);
      return id;
    });
    const key = style + ":" + lang;
    const signature = JSON.stringify([...byId.values()]);
    let slot = cache.get(key);
    if (!slot || slot.signature !== signature) {
      const sys = {
        retrieveLocale: (code) => locales[code.split("-")[0]] || locales.en,
        retrieveItem: (id) => structuredClone(byId.get(id)),
      };
      const engine = new CSL.Engine(
        sys,
        styles[style],
        localeCodes[lang],
        true,
      );
      engine.setOutputFormat("html");
      engine.updateItems([...byId.keys()]);
      slot = { engine, signature };
      cache.set(key, slot);
      if (cache.size > 3) cache.delete(cache.keys().next().value);
    }
    const { engine } = slot;
    // Each footnote must be usable on its own, including when copied away
    // from this ordered list. Keep each leaf's original link in its note.
    const entries = rows.map(({ item }, i) => {
      const ci = citationItem(item, ids[i], marks[i], lang, style);
      const rich = citationRuns(engine.makeCitationCluster([ci]));
      if (!rich.length) throw Error("Empty citation");
      return { title: item.title, rich, formatted: flatten(rich) };
    });
    const bibliographyRich = notes
      ? []
      : engine.makeBibliography()[1].map(citationRuns);
    return {
      style,
      entries,
      bibliographyRich,
      bibliography: bibliographyRich.map(flatten),
    };
  };
}
