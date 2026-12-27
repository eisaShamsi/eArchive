// Word coordinates are fetched by item, never by query. Keep decoded pages
// in a single typed array and scan token IDs to avoid materialising a book's text.
import { fold } from "./catalogue-text.js";
const remote =
  "https://raw.githubusercontent.com/eisaShamsi/eArchive/layout-index/";
const hex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const digest = async (bytes) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
const terms = (name) => fold(name).split(" ").filter(Boolean);
const tokenKey = async (term) =>
  hex((await digest(new TextEncoder().encode(term))).subarray(0, 8));
export function decodeBook(buffer, expected) {
  const view = new DataView(buffer);
  if (view.getUint32(0) !== 0x45414c31) throw Error("Unknown layout");
  const size = view.getUint32(4, true),
    dict = view.getUint32(8, true);
  let off = 12 + dict * 8;
  if (size !== expected || size > 100000 || off > buffer.byteLength)
    throw Error("Wrong edition");
  const pages = [];
  for (let i = 1; i <= size; i++) {
    const w = view.getUint16(off, true),
      h = view.getUint16(off + 2, true),
      count = view.getUint32(off + 4, true);
    off += 8;
    if (count) {
      if (!w || !h || off + count * 12 > buffer.byteLength)
        throw Error("Invalid scan");
      pages.push({ page: i, w, h, count, off });
    }
    off += count * 12;
  }
  if (off !== buffer.byteLength) throw Error("Unexpected data");
  // Look up the few requested keys without building a full vocabulary in JS.
  async function lookup(list) {
    const keys = new Map(
      await Promise.all(list.map(async (word) => [await tokenKey(word), word])),
    );
    const codes = new Map();
    for (let i = 0; i < dict; i++) {
      const k =
        view
          .getUint32(12 + i * 8)
          .toString(16)
          .padStart(8, "0") +
        view
          .getUint32(16 + i * 8)
          .toString(16)
          .padStart(8, "0");
      if (keys.has(k)) codes.set(keys.get(k), i);
    }
    return codes;
  }
  return { pages, lookup, view };
}
async function get(url, signal) {
  const res = await fetch(url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!res.ok) throw Error("Unavailable layout");
  return res;
}
async function localGulf(reference, signal) {
  const meta = await (
    await get("./indices/gulf-layout/manifest.json", signal)
  ).json();
  const entries = meta.pages.filter((p) => p.reference === reference);
  const pages = [];
  for (const entry of entries) {
    try {
      const { w, h, lines } = await (await get(entry.data, signal)).json();
      const rows = [];
      for (const line of lines) {
        let initial = true;
        for (const [s, x, y, width, height] of line) {
          for (const t of terms(s)) {
            rows.push({ id: t, x, y, width, height, initial });
            initial = false;
          }
        }
      }
      if (rows.length) pages.push({ ...entry, w, h, rows });
    } catch {
      signal.throwIfAborted();
    }
  }
  return {
    pages,
    lookup: async (list) => new Map(list.map((t) => [t, t])),
    gulf: true,
    partial: pages.length !== entries.length,
  };
}
let latest;
async function volumeInfo(id, signal) {
  if (latest && Object.hasOwn(latest, id)) return latest[id];
  const local = await get("./indices/pilot/locations.json", signal)
    .then((r) => r.json())
    .catch(() => null);
  if (Object.hasOwn(local?.volumes || {}, id)) return local.volumes[id];
  signal.throwIfAborted();
  const manifest = await (await get(remote + "positions.json", signal)).json();
  if (manifest.version !== 1) throw Error("Unknown version");
  latest = manifest.volumes;
  return Object.hasOwn(latest, id) ? latest[id] : null;
}
export async function loadBook(volume, signal) {
  if (volume.gulf) return localGulf(volume.id, signal);
  if (!/^[\w.-]+$/.test(volume.id)) throw Error("Invalid identifier");
  const meta = await volumeInfo(volume.id, signal);
  if (!meta) return { pages: [] };
  const [name, length, size] = meta;
  if (
    !/^[a-f0-9]{24}$/.test(name) ||
    !(length > 0 && length <= 24000000) ||
    (volume.images && volume.images !== size)
  )
    throw Error("Mismatched edition");
  const file = "positions/" + name.slice(0, 2) + "/" + name + ".bin";
  const res = await get(remote + file, signal);
  const bytes = await res.arrayBuffer();
  if (
    bytes.byteLength !== length ||
    hex(await digest(bytes)).slice(0, 24) !== name
  )
    throw Error("Incomplete download");
  const raw = await new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  signal.throwIfAborted();
  const book = decodeBook(raw, size);
  for (const p of book.pages) {
    p.url =
      "https://archive.org/details/" +
      volume.id +
      "/page/n" +
      (p.page - 1) +
      "/mode/1up";
    p.image =
      "https://archive.org/download/" +
      volume.id +
      "/page/n" +
      (p.page - 1) +
      "_w1600.jpg";
  }
  return book;
}
function selectWords(book, p, ids, region) {
  const selected = new Map();
  const { view } = book;
  for (let i = 0; i < (p.rows?.length ?? p.count); i++) {
    const off = p.off + 12 * i;
    const code = p.rows ? p.rows[i].id : view.getUint32(off, true);
    const id = p.rows ? code : code & 0x7fffffff;
    if (!ids.has(id)) continue;
    const word = p.rows
      ? p.rows[i]
      : {
          id,
          x: view.getUint16(off + 4, true),
          y: view.getUint16(off + 6, true),
          width: view.getUint16(off + 8, true),
          height: view.getUint16(off + 10, true),
          initial: code >= 0x80000000,
        };
    const { x, y, width, height } = word;
    if (!(
      width > 0 &&
      height > 0 &&
      x >= 0 &&
      y >= 0 &&
      x + width <= p.w &&
      y + height <= p.h
    ))
      continue;
    if (
      region &&
      (x + width / 2 < region.x ||
        x + width / 2 > region.x + region.width ||
        y + height / 2 < region.y ||
        y + height / 2 > region.y + region.height)
    )
      continue;
    selected.set(i, word);
  }
  return selected;
}
function union(words) {
  const x = Math.min(...words.map((w) => w.x)),
    y = Math.min(...words.map((w) => w.y));
  return {
    x,
    y,
    width: Math.max(...words.map((w) => w.x + w.width)) - x,
    height: Math.max(...words.map((w) => w.y + w.height)) - y,
  };
}
function touches(a, b) {
  // Never span a column gap or cross a line, even for consecutive OCR tokens.
  const height = Math.max(a.height, b.height);
  return (
    !b.initial &&
    Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < height &&
    Math.max(b.x - a.x - a.width, a.x - b.x - b.width) < height * 2.3
  );
}
function collect(page, selected, variants) {
  const exact = [],
    scattered = [];
  const ids = new Set([...selected.values()].map((w) => w.id));
  for (const { label, keys, strings } of variants) {
    if (!keys.every((id) => ids.has(id))) continue;
    const matches = [];
    for (const [i, start] of selected) {
      if (start.id !== keys[0]) continue;
      const words = [start];
      for (let k = 1; k < keys.length; k++) {
        const w = selected.get(i + k);
        if (!w || w.id !== keys[k] || !touches(words[k - 1], w)) break;
        words.push(w);
      }
      if (words.length === keys.length)
        matches.push({ page, label, box: union(words) });
    }
    if (matches.length) exact.push(...matches);
    else if (!scattered.length) {
      for (const w of selected.values()) {
        const index = keys.indexOf(w.id);
        if (index !== -1)
          scattered.push({ page, label: strings[index], box: w, split: true });
      }
    }
  }
  return exact.length ? exact : scattered;
}
// Preserve AND across research subjects. Mark separate terms as such when
// the source lacks a consecutive phrase, rather than joining distant words.
export async function locate(
  book,
  groups,
  { from = 1, to = Infinity, area, signal } = {},
) {
  const all = groups.map((list) =>
    list
      .map((label) => ({ label, strings: terms(label) }))
      .filter((i) => i.strings.length),
  );
  if (!all.length || !book.pages.length) return [];
  const codes = await book.lookup([
    ...new Set(all.flatMap((v) => v.flatMap((u) => u.strings))),
  ]);
  const ids = new Set(codes.values());
  const choices = all.map((list) =>
    list
      .map((v) => ({ ...v, keys: v.strings.map((s) => codes.get(s)) }))
      .filter((v) => v.keys.every((id) => id !== undefined)),
  );
  if (choices.some((v) => !v.length)) return [];
  const found = [];
  for (const p of book.pages) {
    signal?.throwIfAborted();
    if (p.page < from || p.page > to || (area && p.page !== area.page))
      continue;
    const words = selectWords(book, p, ids, area);
    const hits = choices.map((group) => collect(p, words, group));
    if (hits.some((l) => !l.length)) continue;
    const distinct = new Map();
    for (const [group, results] of hits.entries())
      for (const h of results) {
        const key = [h.box.x, h.box.y, h.box.width, h.box.height].join(",");
        if (!distinct.has(key)) distinct.set(key, { ...h, group });
      }
    found.push(
      ...[...distinct.values()].sort(
        (a, b) => a.box.y - b.box.y || a.box.x - b.box.x,
      ),
    );
  }
  return found;
}
