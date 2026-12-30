// Inserting at the cursor only needs formatted runs. Reading an open file
// for a linked review is a separate, user-initiated action in word-snapshot.
import { citationRows } from "./citation-rows.js";
import { reduceLibrary } from "./library-store.js";
import { MAX_RIS_BYTES, parseRIS } from "./ris-import.js";

export const maxSelection = 200;
export const maxBackup = 32 * 1024 * 1024;

export function projectsFromLibrary(library) {
  // Drop notes, highlights, attachments, tags and other project fields here.
  return library.projects.map(({ name, items }) => ({
    name,
    rows: citationRows(items.map((item) => item.record)),
  }));
}

export async function fileProjects(file) {
  const ris = /\.ris$/i.test(file.name);
  if (
    (!ris && !/\.json$/i.test(file.name)) ||
    !file.size ||
    file.size > (ris ? MAX_RIS_BYTES : maxBackup)
  )
    throw Error("file");
  const text = (await file.text()).replace(/^\uFEFF/, "");
  if (ris) {
    const { records, invalid, duplicates } = parseRIS(text);
    const rows = citationRows(records);
    return {
      projects: [{ name: "RIS", rows }],
      invalid: invalid + records.length - rows.length,
      duplicates,
    };
  }
  // The reducer validates a new, isolated snapshot. No IndexedDB write.
  const { state } = reduceLibrary(undefined, {
    type: "restore",
    data: JSON.parse(text),
  });
  return { projects: projectsFromLibrary(state) };
}

export function supported(office, minimum = "1.1") {
  return !!office?.context?.requirements?.isSetSupported("WordApi", minimum);
}

// Only four fixed tags can reach insertHtml. In particular, never pass a
// source URL, CSL markup or a title as raw HTML to Word.
export function encode(runs) {
  return runs
    .map(({ text, bold, italic }) => {
      let value = text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
      if (italic) value = "<i>" + value + "</i>";
      if (bold) value = "<b>" + value + "</b>";
      return value;
    })
    .join("");
}

export async function insertAtCursor({ office, word }, mode, lines) {
  if (!supported(office) || !word?.run) throw Error("host");
  if (
    !lines?.length ||
    lines.some(
      (line) =>
        !line
          .map((r) => r.text)
          .join("")
          .trim(),
    ) ||
    !["inline", "notes", "bibliography"].includes(mode) ||
    (mode !== "bibliography" && lines.length !== 1)
  )
    throw Error("empty");
  if (mode === "notes" && !supported(office, "1.5")) throw Error("notes");
  await word.run(async (context) => {
    const selection = context.document.getSelection();
    // End places the insertion after selected text, without replacing it.
    if (mode === "notes") {
      selection.insertFootnote(lines[0].map((r) => r.text).join(""));
    } else {
      const html =
        mode === "bibliography"
          ? lines.map((line) => "<p>" + encode(line) + "</p>").join("")
          : encode(lines[0]);
      selection.insertHtml(html, "End");
    }
    await context.sync();
  });
}
