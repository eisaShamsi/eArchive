// Word coordinates are fetched by item, never by query. Keep decoded pages
// in a single typed array and scan token IDs to avoid materialising a book's text.
import { fold } from "./catalogue-text.js";
const remote =
  "https://raw.githubusercontent.com/eisaShamsi/eArchive/layout-index/";
const hex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const digest = async (bytes) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
// Ignore invisible direction controls introduced by copying mixed-script
// names. Keep punctuation and real spaces as word boundaries, as in EAL1.
const terms = (name) =>
  fold(name.replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu, ""))
    .split(" ")
    .filter(Boolean);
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
  // An unreachable optional catalogue can still have public DjVu XML.
  // Never substitute other data for a mismatched edition or an invalid index.
  const response = await get(remote + "positions.json", signal).catch(
    () => null,
  );
  signal.throwIfAborted();
  if (!response) return null;
  const manifest = await response.json();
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
  return linkImages(book, volume.id);
}
export function linkImages(book, id) {
  for (const p of book.pages) {
    p.url =
      "https://archive.org/details/" +
      id +
      "/page/n" +
      (p.page - 1) +
      "/mode/1up";
    p.image =
      "https://archive.org/download/" +
      id +
      "/page/n" +
      (p.page - 1) +
      "_w1600.jpg";
  }
  return book;
}
// Read neighbouring boxes only for consecutive words at a line break.
// Non-matching words help establish column boundaries but are never marked.
function wordAt({ view }, p, i) {
  const off = p.off + 12 * i;
  const code = p.rows ? null : view.getUint32(off, true);
  const word = p.rows
    ? p.rows[i]
    : {
        id: code & 0x7fffffff,
        x: view.getUint16(off + 4, true),
        y: view.getUint16(off + 6, true),
        width: view.getUint16(off + 8, true),
        height: view.getUint16(off + 10, true),
        initial: code >= 0x80000000,
      };
  const { x, y, width, height } = word;
  if (
    [x, y, width, height].every(Number.isFinite) &&
    width > 0 &&
    height > 0 &&
    x >= 0 &&
    y >= 0 &&
    x + width <= p.w &&
    y + height <= p.h
  )
    return word;
}
function selectWords(book, p, ids, region) {
  const selected = new Map();
  for (let i = 0; i < (p.rows?.length ?? p.count); i++) {
    const id = p.rows
      ? p.rows[i].id
      : book.view.getUint32(p.off + 12 * i, true) & 0x7fffffff;
    if (!ids.has(id)) continue;
    const word = wordAt(book, p, i);
    if (!word) continue;
    const { x, y, width, height } = word;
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
  // Continuous run on the same OCR line, without a column gap.
  const height = Math.max(a.height, b.height);
  return (
    !b.initial &&
    // Some OCR dumps omit a line-start flag. A mere one-pixel overlap
    // between baselines does not establish that words are on one line.
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) >=
      0.25 * Math.min(a.height, b.height) &&
    Math.max(b.x - a.x - a.width, a.x - b.x - b.width) < height * 2.3
  );
}

// Match word_layout._direction. Some newspaper OCR stores one glyph per
// word. A column break or a change of direction must end the name.
const glyphName =
  /^[\u3400-\u4dbf\u4e00-\u9fff\u3041-\u3096\u30a1-\u30fa]{2,4}$/u;
function glyphDirection(a, b) {
  if (b.initial) return;
  const w = Math.min(a.width, b.width);
  const h = Math.min(a.height, b.height);
  const right = a.x + a.width,
    bottom = a.y + a.height;
  const dx = b.x - right,
    dy = b.y - bottom;
  if (
    dx >= -w / 2 &&
    dx <= w &&
    Math.min(bottom, b.y + b.height) - Math.max(a.y, b.y) >= h / 2
  )
    return "horizontal";
  if (
    dy >= -h / 2 &&
    dy <= h &&
    Math.min(right, b.x + b.width) - Math.max(a.x, b.x) >= w / 2
  )
    return "vertical";
}

function extent(book, page, i, step) {
  let word = wordAt(book, page, i);
  let left = word.x,
    right = word.x + word.width;
  for (i += step; i >= 0 && i < (page.rows?.length ?? page.count); i += step) {
    const next = wordAt(book, page, i);
    if (!next || !(step > 0 ? touches(word, next) : touches(next, word))) break;
    left = Math.min(left, next.x);
    right = Math.max(right, next.x + next.width);
    word = next;
  }
  return { left, right };
}

function wraps(book, page, i, a, b) {
  // A line-start flag alone may mean a new column, a header, or an invalid
  // OCR coordinate. Require a plausible next baseline and horizontally
  // overlapping text lines. The matching words themselves can be far apart.
  const height = Math.max(a.height, b.height);
  const drop = b.y + b.height / 2 - a.y - a.height / 2;
  if (
    !b.initial ||
    drop < height * 0.65 ||
    drop > height * 2.6 ||
    Math.min(a.height, b.height) < height * 0.45
  )
    return false;
  const prev = extent(book, page, i - 1, -1);
  const next = extent(book, page, i, 1);
  const overlap =
    Math.min(prev.right, next.right) - Math.max(prev.left, next.left);
  const narrower = Math.min(prev.right - prev.left, next.right - next.left);
  return overlap >= narrower * 0.2;
}

// Use the same lookup for all modes. In particular, fragment matching may
// never depend on having found the other words in the book's dictionary.
function queryForms(label, mode) {
  const strings = terms(label);
  if (!strings.length) return [];
  const forms = [];
  const add = (name, words, split) => {
    forms.push({ label: name, strings: words, split });
    if (words.length === 1 && glyphName.test(words[0]))
      forms.push({ label: name, strings: [...words[0]], split, glyphs: true });
    // An Arabic preposition or conjunction often shares the OCR box with
    // the first word. Match that whole token; never approximate its bounds.
    if (mode === "phrase") return;
    const first = words[0];
    const article = /^ال[ء-ي]{3,}$/u.test(first);
    if (!/^[ء-ي]{4,}$/u.test(first) && !(words.length > 1 && first === "ال"))
      return;
    for (const joined of [
      "و" + first,
      "ب" + first,
      "ف" + first,
      article ? "ل" + first.slice(1) : "ل" + first,
    ]) {
      const variant = [joined, ...words.slice(1)];
      forms.push({ label: variant.join(" "), strings: variant, split });
    }
  };
  if (mode === "words" && strings.length > 1) {
    for (const token of new Set(strings)) {
      // Never turn a multi-character name into isolated CJK glyphs.
      if (
        /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(token)
      )
        continue;
      add(token, [token], true);
    }
    if (!forms.length && glyphName.test(strings.join("")))
      add(label, [strings.join("")], false);
  } else add(label, strings, false);
  return forms;
}
function variantsFor(list, codes) {
  const seen = new Map();
  for (const { label, strings, glyphs, split } of list) {
    const tokens = glyphs ? strings.join("") + "/glyphs" : strings.join(" ");
    // Prefer an independently requested name over the same token as
    // part of another name. Never double-count overlapping aliases.
    if (seen.has(tokens) && (split || !seen.get(tokens).split)) continue;
    const keys = strings.map((s) => codes.get(s));
    if (keys.includes(undefined)) continue;
    const needed = new Map();
    for (const id of keys) needed.set(id, (needed.get(id) || 0) + 1);
    seen.set(tokens, {
      label,
      strings,
      keys,
      needed: [...needed],
      glyphs,
      split,
    });
  }
  return [...seen.values()];
}

function collect(book, page, selected, variants, mode) {
  const exact = [],
    scattered = [];
  const counts = new Map();
  for (const { id } of selected.values())
    counts.set(id, (counts.get(id) || 0) + 1);
  for (const { label, keys, strings, needed, glyphs, split } of variants) {
    // A single observation cannot stand in for two equal query tokens.
    if (needed.some(([id, n]) => (counts.get(id) || 0) < n)) continue;
    const matches = [];
    for (const [i, start] of selected) {
      if (start.id !== keys[0]) continue;
      const words = [start];
      const boxes = [];
      let line = 0;
      let direction;
      for (let k = 1; k < keys.length; k++) {
        const w = selected.get(i + k);
        if (!w || w.id !== keys[k]) break;
        if (glyphs) {
          const step = glyphDirection(words[k - 1], w);
          if (!step || (direction && direction !== step)) break;
          direction = step;
        } else if (w.initial) {
          if (!wraps(book, page, i + k, words[k - 1], w)) break;
          boxes.push(union(words.slice(line)));
          line = k;
        } else if (!touches(words[k - 1], w)) break;
        words.push(w);
      }
      if (words.length === keys.length) {
        boxes.push(union(words.slice(line)));
        // Focus on the complete occurrence. Paint only its per-line boxes.
        const wrapped = boxes.length > 1;
        matches.push({
          first: i,
          last: i + keys.length - 1,
          ...(split && { split: true }),
          page,
          label,
          boxes,
          wrapped,
          box: wrapped ? union(boxes) : boxes[0],
        });
      }
    }
    if (matches.length) exact.push(...matches);
    else if (mode === "auto" && !glyphs && !scattered.length) {
      for (const [i, w] of selected) {
        const index = keys.indexOf(w.id);
        if (index !== -1)
          scattered.push({
            first: i,
            last: i,
            page,
            label: strings[index],
            box: w,
            split: true,
          });
      }
    }
  }
  return exact.length ? exact : scattered;
}

// A single occurrence of "New York" cannot supply separate evidence for
// "New York" and "York". For each subset of subjects store the earliest
// end of a disjoint set of matches. Mirror that scan for the latest start.
// There are at most six groups in a research plan (64 subsets).
function independent(hits) {
  if (hits.length < 2) return hits;
  const all = (1 << hits.length) - 1;
  function ends(reverse) {
    const ordered = hits
      .flatMap((group, n) =>
        group.map(({ first, last }) => ({
          bit: 1 << n,
          start: reverse ? -last : first,
          end: reverse ? -first : last,
        })),
      )
      .sort((a, b) => a.end - b.end);
    const limits = new Array(all + 1).fill(Infinity);
    limits[0] = -Infinity;
    for (const { bit, start, end } of ordered) {
      for (let set = 0; set < all; set++) {
        if (!(set & bit) && limits[set] < start && limits[set | bit] > end)
          limits[set | bit] = end;
      }
    }
    return limits;
  }
  const left = ends(false);
  if (left[all] === Infinity) return [];
  const right = ends(true);
  return hits.map((group, n) =>
    group.filter(({ first, last }) => {
      const others = all ^ (1 << n);
      for (let prior = others; ; prior = (prior - 1) & others) {
        if (left[prior] < first && -right[others ^ prior] > last) return true;
        if (!prior) return false;
      }
    }),
  );
}
// Preserve AND across research subjects. Mark separate terms as such when
// the source lacks a consecutive phrase, rather than joining distant words.
export async function locate(
  book,
  groups,
  { from = 1, to = Infinity, area, signal, mode = "auto" } = {},
) {
  signal?.throwIfAborted();
  if (!groups.length || groups.length > 6 || !book.pages.length) return [];
  const all = groups.map((list) =>
    list.flatMap((label) => queryForms(label, mode)),
  );
  const codes = await book.lookup([
    ...new Set(all.flatMap((v) => v.flatMap((u) => u.strings))),
  ]);
  signal?.throwIfAborted();
  const ids = new Set(codes.values());
  const choices = all.map((list) => variantsFor(list, codes));
  if (choices.some((v) => !v.length)) return [];
  const found = [];
  for (const p of book.pages) {
    signal?.throwIfAborted();
    if (p.page < from || p.page > to || (area && p.page !== area.page))
      continue;
    const words = selectWords(book, p, ids, area);
    if (!words.size) continue;
    const hits = choices.map((group) => collect(book, p, words, group, mode));
    if (hits.some((l) => !l.length)) continue;
    const distinct = new Map();
    for (const [group, results] of independent(hits).entries())
      for (const { first, last, ...h } of results) {
        const key = (h.boxes || [h.box])
          .map(({ x, y, width, height }) => [x, y, width, height].join(","))
          .join(";");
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
