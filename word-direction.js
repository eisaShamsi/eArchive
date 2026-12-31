// Ignore leading identifiers, list numbers and punctuation. Prefer the
// writing system of the actual text over the language of the task pane.
export const referenceId =
  /(?:https?:\/\/|www\.|(?:doi:\s*)?10\.\d{4,9}\/)[^\s،؛<>]*[^\s،؛<>.,;]|\b(?:ISBN(?:-1[03])?|ISSN|PMID)\s*:?\s*[\d -]+[\dX]\b|\b[\w.+-]+@[\w.-]+\.[a-z]+/giu;
const rtlLetter =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}\p{Script=Samaritan}\p{Script=Mandaic}]/u;
export function textDirection(text, lang = "en") {
  const prose = text.replace(referenceId, " ");
  const first = prose.match(/\p{L}/u)?.[0];
  if (first) return rtlLetter.test(first) ? "rtl" : "ltr";
  if (prose !== text) return "ltr";
  return /^(?:ar|fa|he|ur|ps|dv|yi|sd|ug|ckb)(?:-|$)/i.test(lang)
    ? "rtl"
    : "ltr";
}

// WordApi's Paragraph.alignment controls the edge, not reading order.
// For native text (no HTML), isolate each RTL entry and any LTR link
// inside it. Never extend a directional control into the author's prose.
export function nativeText(text, lang, mode) {
  const rtlLocale = textDirection("", lang) === "rtl";
  return text
    .split("\n")
    .map((line) => {
      if (!line.trim()) return line;
      if (textDirection(line, lang) !== "rtl")
        return rtlLocale ? "\u2066" + line + "\u2069" : line;
      const isolated =
        "\u2067" + line.replace(referenceId, "\u2066$&\u2069") + "\u2069";
      // On a default LTR Word paragraph an isolate alone can appear before
      // the Arabic sentence it follows. Join its edges to the RTL run.
      return mode === "inline" ? "\u200f" + isolated + "\u200f" : isolated;
    })
    .join("\n");
}
