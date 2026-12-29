import { citationDocx, wordText } from "./citation-docx.js";
import { citationSheet, languages, names } from "./citation-sheet.js";
import { identifyRows, matchRows, validateIdentity } from "./refresh-match.js";
import { openPackage } from "./refresh-package.js";

const utf8 = new TextEncoder();
const textOf = (runs) => runs.map(({ text }) => wordText(text)).join("");
const pinpoints = ["page", "chapter", "section", "volume", "paragraph"];
const validMark = ({ label, value }) =>
  pinpoints.includes(label) && typeof value === "string" && value.length <= 90;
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
  requireValid(
    Array.isArray(marks) &&
      marks.length === keys.length &&
      marks.every((mark) => mark && validMark(mark)),
  );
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
export async function previewRefresh(file, current, override, send) {
  const doc = await openPackage(file);
  const { manifest: m, fields } = doc;
  validateManifest(m);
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
  const sheet = await renderSheet(rows, m.marks, style, m.lang, send);
  const next = fieldsOf(sheet);
  requireValid(next.size === fields.length, "conflict");
  const manifest = await buildManifest(
    sheet,
    rows,
    m.marks,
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
  if (changes.size) result.save = () => doc.save(manifest, changes);
  return result;
}
