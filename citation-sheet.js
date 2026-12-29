import { messages } from "./ui-locales/citations.js";
export const languages = ["ar", "en", "fr", "es", "zh"];
export const names = {
  apa: "APA 7",
  mla: "MLA 9",
  chicago: "Chicago 18 · Author–Date",
  harvard: "Harvard · Cite Them Right 12",
  ieee: "IEEE",
  vancouver: "Vancouver · NLM",
};
const noteName = "Chicago 18";
// Load the CSL processor only on demand. Reuse it across edits in this
// dialog, then release the worker and its in-memory references on close.
export function processor() {
  let worker,
    sequence = 0;
  const pending = new Map();
  function clear() {
    worker?.terminate();
    worker = undefined;
    for (const { reject } of pending.values()) reject(Error("Stopped"));
    pending.clear();
  }
  function send(payload) {
    if (!worker) {
      worker = new Worker(new URL("./citation-worker.js", import.meta.url), {
        type: "module",
      });
      worker.onerror = clear;
      worker.onmessage = ({ data: { id, error, result } }) => {
        const request = pending.get(id);
        pending.delete(id);
        if (error) request?.reject(Error("CSL"));
        else request?.resolve(result);
      };
    }
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      worker.postMessage({ ...payload, id });
    });
  }
  return { send, clear };
}
export function citationSheet(lang, key, inText, notes) {
  const t = (k) => messages[k][languages.indexOf(lang)];
  return {
    lang,
    title: t("docTitle"),
    subtitle:
      t("subtitle") +
      " · " +
      names[key] +
      "     " +
      t("notes") +
      " · " +
      noteName,
    headings: {
      citations: t("citations"),
      bibliography: t("bibliography"),
    },
    entries: inText.entries.map((e, i) => ({
      title: e.title,
      citation: e.formatted,
      citationRich: e.rich,
      note: notes.entries[i].formatted,
      noteRich: notes.entries[i].rich,
    })),
    bibliography: inText.bibliography,
    bibliographyRich: inText.bibliographyRich,
  };
}
