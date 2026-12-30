import { validLocatorValue } from "./locator-value.js";
import { citationDocx, wordText } from "./citation-docx.js";
import { citationSheet, languages, names } from "./citation-sheet.js";
import { identifyRows, matchRows, validateIdentity } from "./refresh-match.js";
import { openPackage } from "./refresh-package.js";

const utf8 = new TextEncoder();
const textOf = (runs) => runs.map(({ text }) => wordText(text)).join("");
const pinpoints = ["page", "chapter", "section", "volume", "paragraph"];
// The editor and CSL processor accept one plain, short locator per citation.
// Reject values which would be truncated or stripped when rendered in Word.
function validateMarks(marks, count) {
  requireValid(Array.isArray(marks) && marks.length === count);
  for (const mark of marks) {
    requireValid(
      mark &&
        typeof mark === "object" &&
        !Array.isArray(mark) &&
        Object.keys(mark).length === 2 &&
        Object.hasOwn(mark, "label") &&
        Object.hasOwn(mark, "value") &&
        pinpoints.includes(mark.label) &&
        validLocatorValue(mark.value),
    );
  }
}
const cleanValue = (value) => value.replace(/\s+/gu, " ").trim();
const validStyle = (s) => typeof s === "string" && Object.hasOwn(names, s);
function requireValid(ok, reason = "invalid") {
  if (!ok) throw Error(reason);
}
async function hash(value) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", utf8.encode(value)),
  );
  return Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
}
function fieldsOf(sheet) {
  const fields = new Map([["style-0", [{ text: sheet.subtitle }]]]);
  sheet.entries.forEach((entry, i) => {
    fields.set("title-" + i, [{ text: entry.title }]);
    fields.set("inline-" + i, entry.citationRich);
    fields.set("note-" + i, entry.noteRich);
  });
  sheet.bibliographyRich.forEach((runs, i) => fields.set("bib-" + i, runs));
  return fields;
}
// Keep only the relationship between scans and their common work. Project
// names, source URLs, file names, notes and the full records stay out of XML.
function grouping(rows) {
  const seen = new Map();
  return rows.map(({ work }, i) => {
    if (!seen.has(work)) seen.set(work, i);
    return seen.get(work);
  });
}
function validateManifest(m) {
  requireValid(
    m?.version === 1 && validStyle(m.style) && languages.includes(m.lang),
  );
  const { keys, marks, groups, digests } = m;
  requireValid(
    Array.isArray(keys) &&
      keys.length > 0 &&
      keys.length <= 200 &&
      keys.every(validateIdentity),
  );
  validateMarks(marks, keys.length);
  requireValid(
    Array.isArray(groups) &&
      groups.length === keys.length &&
      groups.every(
        (g, i) => Number.isInteger(g) && g >= 0 && g <= i && groups[g] === g,
      ),
  );
  requireValid(
    digests && typeof digests === "object" && !Array.isArray(digests),
  );
  const expected = ["style-0"];
  for (let i = 0; i < keys.length; i++)
    expected.push("title-" + i, "note-" + i, "inline-" + i);
  for (let i = 0; i < new Set(groups).size; i++) expected.push("bib-" + i);
  requireValid(
    Object.keys(digests).length === expected.length &&
      expected.every(
        (k) =>
          typeof digests[k] === "string" && /^[a-f0-9]{64}$/.test(digests[k]),
      ),
  );
}
async function buildManifest(sheet, rows, marks, style, keys, fields) {
  const digests = Object.fromEntries(
    await Promise.all(
      Array.from(fields, async ([key, runs]) => [
        key,
        await hash(textOf(runs)),
      ]),
    ),
  );
  const manifest = {
    version: 1,
    lang: sheet.lang,
    style,
    keys,
    groups: grouping(rows),
    marks: marks.map(({ label, value }) => ({ label, value })),
    digests,
  };
  validateManifest(manifest);
  return manifest;
}
export async function linkedDocx(sheet, rows, marks, style) {
  requireValid(rows.length > 0 && rows.length <= 200, "tooLarge");
  validateMarks(marks, rows.length);
  const keys = await identifyRows(rows);
  requireValid(
    matchRows(keys, keys).every(
      (m, i) => m.status === "matched" && m.index === i,
    ),
    "linkFailed",
  );
  const manifest = await buildManifest(
    sheet,
    rows,
    marks,
    style,
    keys,
    fieldsOf(sheet),
  );
  return citationDocx({ ...sheet, manifest });
}

export async function renderSheet(rows, marks, style, lang, send) {
  const [inline, notes] = await Promise.all(
    [style, "notes"].map((key) => send({ rows, marks, style: key, lang })),
  );
  return citationSheet(lang, style, inline, notes);
}

// One plan covers the whole citation set. Updating a subset could silently
// break numeric references, author-year suffixes or CSL bibliography sorting.
export async function previewRefresh(
  file,
  current,
  override,
  send,
  marks,
  previous,
) {
  const doc = await openPackage(file, previous);
  const { manifest: m, fields } = doc;
  validateManifest(m);
  if (marks !== undefined) validateMarks(marks, m.keys.length);
  const nextMarks =
    marks === undefined
      ? m.marks
      : marks.map(({ label, value }) => ({
          label,
          value: cleanValue(value),
        }));
  const style = override || m.style;
  requireValid(validStyle(style));
  const byId = new Map(fields.map((f) => [f.id, f]));
  requireValid(
    fields.length === byId.size &&
      fields.length === Object.keys(m.digests).length &&
      fields.every(({ id }) => Object.hasOwn(m.digests, id)),
    "conflict",
  );
  const result = {
    style,
    original: m.style,
    count: m.keys.length,
    issues: [],
    changes: [],
  };
  const checks = await Promise.all(fields.map((f) => hash(f.text)));
  fields.forEach(({ id, locked, text }, i) => {
    if (locked || checks[i] !== m.digests[id])
      result.issues.push({ id, reason: locked ? "protected" : "edited", text });
  });
  const keys = await identifyRows(current);
  const matches = matchRows(m.keys, keys);
  matches.forEach(({ status }, i) => {
    if (status !== "matched")
      result.issues.push({
        id: "title-" + i,
        reason: status,
        text: byId.get("title-" + i).text,
      });
  });
  if (result.issues.length) return result;
  const rows = matches.map(({ index }, i) => {
    const { item, work } = current[index];
    return { item: { ...item, id: "ref-" + (i + 1) }, work };
  });
  requireValid(
    grouping(rows).every((g, i) => g === m.groups[i]),
    "conflict",
  );
  // Both arrays follow the document, never the current project's sort order.
  // Keep original titles and locators available to reset or review each edit.
  result.locators = m.marks.map(({ label, value }, i) => ({
    title: byId.get("title-" + i).text,
    label,
    value,
  }));
  const sheet = await renderSheet(rows, nextMarks, style, m.lang, send);
  const next = fieldsOf(sheet);
  requireValid(next.size === fields.length, "conflict");
  const manifest = await buildManifest(
    sheet,
    rows,
    nextMarks,
    style,
    matches.map(({ index }) => keys[index]),
    next,
  );
  const changes = new Map();
  for (const { id, text } of fields) {
    if (m.digests[id] === manifest.digests[id]) continue;
    const rich = next.get(id);
    requireValid(!!rich, "conflict");
    changes.set(id, rich);
    result.changes.push({ id, before: text, after: textOf(rich) });
  }
  // A label or other locator may not produce visible text in this style.
  // Show the metadata change in the review only, never as a new Word field.
  nextMarks.forEach(({ label, value }, i) => {
    const old = m.marks[i];
    if (old.label === label && cleanValue(old.value) === cleanValue(value))
      return;
    if (
      (old.value || value) &&
      (changes.has("inline-" + i) || changes.has("note-" + i))
    )
      return;
    result.changes.push({
      id: "locator-" + i,
      before: old.value,
      after: value,
      beforeLabel: old.label,
      afterLabel: label,
    });
  });
  if (result.changes.length)
    result.save = async (latest) => {
      // Reuse the validated local file, or save into the freshly checked
      // Word snapshot so its current document properties are preserved.
      const target = latest ? await openPackage(latest, file) : doc;
      return target.save(manifest, changes);
    };
  return result;
}
