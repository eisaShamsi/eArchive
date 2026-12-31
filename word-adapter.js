// Inserting at the cursor only needs formatted runs. Reading an open file
// for a linked review is a separate, user-initiated action in word-snapshot.
import { textDirection, nativeText } from "./word-direction.js";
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

// Only fixed markup can reach insertHtml. In particular, never pass a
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

function htmlLine(line, lang, block) {
  const dir = textDirection(line.map((r) => r.text).join(""), lang);
  const content = encode(line);
  if (!block) return `<span dir="${dir}">${content}</span>`;
  const align = dir === "rtl" ? "right" : "left";
  return `<p dir="${dir}" style="text-align:${align}">${content}</p>`;
}

export function wordHtml(lines, mode, lang) {
  return lines
    .map((line) => htmlLine(line, lang, mode === "bibliography"))
    .join("");
}

// Only read paragraphs touched by this operation. The native footnote body
// and its reference in the main story are distinct locations. Never change
// the text to adjust alignment, or reset centred/justified paragraphs.
export async function alignWordParagraphs(ctx, targets) {
  try {
    const groups = [];
    for (const { range, lang, inline } of targets) {
      const paragraphs = range?.paragraphs;
      if (!paragraphs) continue;
      paragraphs.load("items/text,items/alignment");
      groups.push({ paragraphs, lang, inline });
    }
    if (!groups.length) return true;
    await ctx.sync();
    let changed = false;
    for (const { paragraphs, lang, inline } of groups) {
      for (const paragraph of paragraphs.items) {
        const { text, alignment } = paragraph;
        if (!text.trim() || !["Left", "Right"].includes(alignment)) continue;
        // A foreign citation at the beginning of a sentence should not
        // override the surrounding paragraph's direction.
        const prose = inline ? text.replace(inline, "") : text;
        const dir = textDirection(/\p{L}/u.test(prose) ? prose : text, lang);
        const edge = dir === "rtl" ? "Right" : "Left";
        if (alignment !== edge) {
          paragraph.alignment = edge;
          changed = true;
        }
      }
    }
    if (changed) await ctx.sync();
    return true;
  } catch {
    // The insertion is already committed. Never suggest reinserting it.
    return false;
  }
}

export async function insertAtCursor({ office, word }, mode, lines, lang) {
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
  return word.run(async (context) => {
    const selection = context.document.getSelection();
    // End places the insertion after selected text, without replacing it.
    const text = lines[0].map((r) => r.text).join("");
    const targets = [];
    if (mode === "notes") {
      const note = selection.insertFootnote(nativeText(text, lang));
      targets.push(
        { range: note?.body, lang },
        { range: note?.reference, lang },
      );
    } else {
      const range = selection.insertHtml(wordHtml(lines, mode, lang), "End");
      targets.push({
        range,
        lang,
        inline: mode === "inline" ? text : undefined,
      });
    }
    await context.sync();
    return alignWordParagraphs(context, targets);
  });
}
