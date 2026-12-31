// Settings contain opaque source fingerprints, not titles, prose or backups.
// Each insertion retains its own ordered selection for CSL disambiguation.
import { identifyRows, matchRows, validateIdentity } from "./refresh-match.js";
import { validLocatorValue } from "./locator-value.js";
import { names, languages } from "./citation-sheet.js";
import { nativeText } from "./word-direction.js";
import { maxSelection } from "./word-adapter.js";

const kinds = ["inline", "notes", "bibliography"];
const labels = ["page", "chapter", "section", "volume", "paragraph"];
const limit = 450000;
const validMark = (m) =>
  labels.includes(m?.label) && validLocatorValue(m.value);
const validIndex = (i, n) => Number.isInteger(i) && i >= 0 && i < n;
export function check(value, code = "invalid") {
  if (!value) throw Error(code);
}

export function plainLines(lines) {
  return lines.map((line) => line.map((run) => run.text).join("")).join("\n");
}
export async function fingerprint(text) {
  // Word may return a manual line break or a paragraph separator for <br>.
  const normalized = text
    .replace(/\r\n?|\v|\u2028/g, "\n")
    .replaceAll("\u00a0", " ");
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalized),
  );
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export function readLinks(raw) {
  if (raw === null) return { version: 1, sets: [], fields: [] };
  check(typeof raw === "string" && raw.length <= limit);
  const data = JSON.parse(raw);
  check(
    data?.version === 1 &&
      Array.isArray(data.sets) &&
      Array.isArray(data.fields),
  );
  check(data.sets.length <= maxSelection && data.fields.length <= maxSelection);
  for (const set of data.sets)
    check(
      Array.isArray(set) &&
        set.length > 0 &&
        set.length <= maxSelection &&
        set.every(validateIdentity),
    );
  const ids = new Set();
  for (const f of data.fields) {
    check(
      f &&
        typeof f.id === "string" &&
        /^EA[0-9a-f]{32}$/.test(f.id) &&
        !ids.has(f.id),
    );
    ids.add(f.id);
    check(
      validIndex(f.set, data.sets.length) &&
        validIndex(f.index, data.sets[f.set].length),
    );
    check(
      (f.anchor === undefined ||
        (f.mode === "notes" && f.anchor === "reference")) &&
        kinds.includes(f.mode) &&
        Object.hasOwn(names, f.style) &&
        typeof f.style === "string" &&
        languages.includes(f.lang),
    );
    check(
      validMark(f.mark) &&
        Object.keys(f.mark).length === 2 &&
        (f.mode !== "notes" || data.sets[f.set].length === 1) &&
        (f.mode !== "bibliography" || f.index === 0) &&
        typeof f.digest === "string" &&
        /^[a-f0-9]{64}$/.test(f.digest),
    );
  }
  return data;
}

export function serialize(fields) {
  const sets = [],
    lookup = new Map();
  const list = fields.map(({ keys, ...f }) => {
    const key = JSON.stringify(keys);
    if (!lookup.has(key)) {
      lookup.set(key, sets.length);
      sets.push(keys);
    }
    return { ...f, set: lookup.get(key) };
  });
  const raw = JSON.stringify({ version: 1, sets, fields: list });
  check(raw.length <= limit && list.length <= maxSelection, "liveLimit");
  readLinks(raw);
  return raw;
}
export function expand(data) {
  return data.fields.map((f) => ({ ...f, keys: data.sets[f.set] }));
}
export async function createField(
  { mode, style, lang, rows, marks, index, lines },
  web = false,
) {
  check(
    kinds.includes(mode) &&
      rows.length > 0 &&
      rows.length <= maxSelection &&
      lines.length,
  );
  check(
    lines.every((line) => plainLines([line]).trim()) &&
      (mode === "bibliography" || lines.length === 1),
  );
  const mark =
    mode === "bibliography" ? { label: "page", value: "" } : marks[index];
  check(validMark(mark), "invalidMark");
  // Standalone Chicago notes have no dependency on the other selections.
  const keys = await identifyRows(mode === "notes" ? [rows[index]] : rows);
  check(
    matchRows(keys, keys).every(
      (m, i) => m.status === "matched" && m.index === i,
    ),
    "linkFailed",
  );
  const text = plainLines(lines);
  const id =
    "EA" +
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
  return {
    id,
    keys,
    mode,
    style,
    lang,
    index: mode === "inline" ? index : 0,
    mark: { label: mark.label, value: mark.value },
    digest: await fingerprint(web ? nativeText(text, lang, mode) : text),
  };
}

export async function planLinks(
  snapshot,
  rows,
  { style, marks, combine },
  send,
) {
  const { raw, texts } = snapshot;
  const data = readLinks(raw);
  check(data.fields.length, "liveEmpty");
  check(!style || Object.hasOwn(names, style));
  const current = await identifyRows(rows);
  const sets = data.sets.map((keys) => matchRows(keys, current));
  const fields = data.fields.map((field, i) => {
    const matches = sets[field.set];
    const match = matches[field.index];
    const bad = combine && field.mode !== "bibliography" ? [match] : matches;
    const failure = bad.find((m) => m.status !== "matched");
    if (!combine || field.mode !== "bibliography")
      check(!failure, failure?.status);
    const mark = marks?.[field.id] ?? field.mark;
    check(validMark(mark), "invalidMark");
    return {
      ...field,
      mark,
      original: field.mark,
      style: field.mode === "notes" ? field.style : style || field.style,
      order: matches.map((m) => m.index),
      source: match.index,
      before: texts[i],
    };
  });
  if (combine) {
    // Explicit option: use the first insertion of each cited source. A
    // repeated citation keeps its own locator. CSL handles bibliography order.
    const cited = Array.from(
      new Set(
        fields.filter((f) => f.mode !== "bibliography").map((f) => f.source),
      ),
    );
    check(cited.length && cited.length <= maxSelection, "liveNoCites");
    for (const f of fields)
      if (f.mode !== "notes") {
        f.order = cited;
        f.index = f.mode === "bibliography" ? 0 : cited.indexOf(f.source);
      }
  }
  const locators = [],
    changes = [],
    next = [];
  const grouped = new Map();
  for (const f of fields) {
    if (f.mode !== "bibliography")
      locators.push({
        id: f.id,
        mode: f.mode,
        title: rows[f.source].item.title,
        ...f.original,
      });
    const key = JSON.stringify([
      f.order,
      f.mode === "notes" ? "notes" : f.style,
      f.lang,
    ]);
    // Batch distinct sources. Repeated occurrences can cite different pages.
    if (!grouped.has(key)) grouped.set(key, []);
    const batches = grouped.get(key);
    let batch = batches.find(
      (b) => f.mode === "bibliography" || !b.marks[f.index],
    );
    if (!batch) {
      batch = { marks: [], fields: [] };
      batches.push(batch);
    }
    if (f.mode !== "bibliography") batch.marks[f.index] = f.mark;
    batch.fields.push(f);
  }
  for (const batches of grouped.values())
    for (const batch of batches) {
      const first = batch.fields[0];
      const result = await send({
        rows: first.order.map((i) => rows[i]),
        marks: batch.marks,
        style: first.mode === "notes" ? "notes" : first.style,
        lang: first.lang,
      });
      for (const f of batch.fields)
        f.lines =
          f.mode === "bibliography"
            ? result.bibliographyRich
            : [result.entries[f.index].rich];
    }
  for (const [i, f] of fields.entries()) {
    const { id, mode, lang, style, index, mark, lines, before, original } = f;
    const after = plainLines(lines);
    check(after.trim());
    // Compare both possible renderings only AFTER verifying the exact
    // bookmarked text. Reopening an older file or switching hosts must not
    // trigger a rewrite solely to add/remove Unicode directional isolates.
    const plain = await fingerprint(after);
    const native = nativeText(after, lang, mode);
    const directed = native === after ? plain : await fingerprint(native);
    // Keep previously linked inline citations valid after adding RTL marks.
    const changed =
      f.digest !== plain &&
      f.digest !== directed &&
      !(
        mode === "inline" &&
        native.startsWith("\u200f") &&
        f.digest === (await fingerprint(nativeText(after, lang)))
      );
    const digest = changed
      ? snapshot.web || f.anchor === "reference"
        ? directed
        : plain
      : f.digest;
    const keys = f.order.map((n) => current[n]);
    // Changing only a locator or switching between visually identical
    // styles still deserves a preview. Never write text for such an edit.
    if (
      changed ||
      style !== data.fields[i].style ||
      mark.value !== original.value ||
      mark.label !== original.label ||
      (combine &&
        (index !== data.fields[i].index ||
          !sets[f.set].every((m, n) => m.index === f.order[n]) ||
          f.order.length !== sets[f.set].length))
    )
      changes.push({
        id,
        mode,
        number: i + 1,
        lang,
        before,
        after,
        from: original,
        to: mark,
        style,
        previous: data.fields[i].style,
        lines: changed ? lines : null,
      });
    next.push({
      id,
      mode,
      lang,
      style,
      index,
      mark,
      digest,
      keys,
      anchor: f.anchor,
    });
  }
  return {
    raw,
    locators,
    changes,
    count: fields.length,
    next: serialize(next),
  };
}
