import { outlets } from "./community.js";
import { serviceAd } from "./service-ads.js";
import librarySources from "./library_sources.json" with { type: "json" };
import { textParts } from "./local-ocr.js";
import { spellings } from "./ocr-spellings.js";
import collections from "./collections.json" with { type: "json" };
import { matches } from "./advanced.js";
const base =
  "https://raw.githubusercontent.com/eisaShamsi/eArchive/catalogues/";
export const extra = {
  lawText: "النصوص الدستورية · Constitute",
  europePMC: "Europe PMC · نصوص الأبحاث المفتوحة",
  fulltext:
    "النصوص الكاملة · مجلدات بومباي والمكتبات العالمية والوثائق الدبلوماسية",
  blIndex: "المكتبة البريطانية · فهرس الأرشيف والمخطوطات",
  guides: "بومباي · البحث داخل صفحات الأدلة",
  bombay: "أرشيف بومباي · الإصدارات والنسخ الرقمية",
  nara: "الأرشيف الوطني الأمريكي · NARA",
  finna: "فنلندا · Finna",
  libraryIndex: "الفهرس المتجدد للمكتبات الرقمية",
  partners: "مجموعات المكتبات عبر أرشيف الإنترنت",
};
export const partners = {
  ...Object.fromEntries(
    Object.entries(librarySources).map(([id, [name]]) => [id, name]),
  ),
  nl_sweden: "مكتبة السويد الوطنية",
  "national-library-china-rare-books": "كتب نادرة من مكتبة الصين الوطنية",
};
// A library may specialize in periodicals. Keep material filters tied
// to the source catalogue, including when a country contains both types.
export function libraryInScope(id, scope) {
  const kind = librarySources[id]?.[2];
  if (scope === "community") return kind === "newspaper" || kind === "magazine";
  if (["newspaper", "magazine", "report"].includes(scope))
    return kind === scope;
  if (["book", "manuscript"].includes(scope)) return !kind;
  return true;
}

function libraryRecord(id) {
  const format = librarySources[id]?.[2];
  if (format === "newspaper") return { format, category: "صحيفة" };
  if (format === "magazine") return { format, category: "مجلة" };
  return { category: "نسخة رقمية" };
}

function selectedLibrary(id, filters) {
  return (
    libraryInScope(id, filters.scope) &&
    (!filters.allowed || filters.allowed.has(id)) &&
    (!filters.archives?.length || filters.archives.includes(id)) &&
    (!filters.countries?.length ||
      filters.countries.includes(librarySources[id]?.[1]))
  );
}

async function get(url, signal, compressed = false) {
  const r = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!r.ok) throw Error(String(r.status));
  if (!compressed) return r.json();
  return new Response(
    r.body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
}
const load = (file, signal) => get(base + file + ".bin", signal, true);
async function mapLimit(items, fn, width = 5) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(items.length, width) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

const libraryRoot = base.replace("/catalogues/", "/library-index/");

// Read only the relevant token buckets, then the requested result pages.
// Keep the original query when an alias is available. Intersect within each
// expression first so partial matches in different languages cannot combine.
function termGroups(queries, fold) {
  const groups = new Map();
  for (const label of queries) {
    const key = fold(label);
    if (!key || groups.has(key)) continue;
    const terms = [...new Set(key.split(" "))].sort(
      (a, b) => b.length - a.length,
    );
    groups.set(key, { label, terms });
  }
  return [...groups.values()];
}
// Share one download per bucket across all languages within the batch. A
// failed bucket cannot suppress an independently verified alternative.
function bucketReader(load, signal, unavailable) {
  const buckets = new Map();
  const read = (bucket) => {
    if (!buckets.has(bucket))
      buckets.set(
        bucket,
        load(bucket).catch((error) => {
          if (signal?.aborted) throw error;
          unavailable();
          return {};
        }),
      );
    return buckets.get(bucket);
  };
  read.has = (bucket) => buckets.has(bucket);
  return read;
}
async function matchingRecords(groups, postings) {
  const found = new Map();
  // Two alternatives in flight per part. Preserve preference for the chosen
  // spelling even when an alternative finishes first.
  const results = await mapLimit(
    groups,
    async ({ label, terms }) => {
      let matches;
      for (const term of terms) {
        const ids = await postings(term);
        if (!matches) matches = [...ids];
        else {
          const valid = ids instanceof Set ? ids : new Set(ids);
          matches = matches.filter((id) => valid.has(id));
        }
        if (!matches.length) break;
      }
      return { label, matches };
    },
    2,
  );
  for (const { label, matches } of results)
    for (const id of matches) if (!found.has(id)) found.set(id, label);
  return [...found];
}

// Leave room before the engine timeout for links and record metadata.
// The next page resumes with the first unread part, including after an empty window.
const windowMs = 15000;
async function librarySearch(cursor, groups, signal, filters, manuscript) {
  if (!cursor) {
    const { parts } = await get(libraryRoot + "libraries.json", signal);
    cursor = {
      parts: parts.filter(
        (p) =>
          Object.hasOwn(librarySources, p.source) &&
          selectedLibrary(p.source, filters),
      ),
      groups,
      hits: [],
      next: 0,
      offset: 0,
    };
  }
  const { parts } = cursor;
  if (!cursor.groups.length) return { rows: [] };
  let { hits, next, offset, missing = 0 } = cursor;
  const until = Date.now() + windowMs;
  // Empty windows do not mean the catalogue is exhausted. Keep the fetch
  // concurrency bounded and stop at the first window with matches.
  while (offset >= hits.length && next < parts.length) {
    signal?.throwIfAborted();
    const batch = parts.slice(next, next + (cursor.groups.length > 3 ? 5 : 20));
    const found = await mapLimit(batch, async (part) => {
      if (!/^set-\d+$/.test(part.name) || part.shards !== 64)
        throw Error("library batch");
      let unavailable = false;
      const read = bucketReader(
        (bucket) =>
          get(libraryRoot + part.name + "/w" + bucket + ".bin", signal, true),
        signal,
        () => {
          unavailable = true;
        },
      );
      const ids = await matchingRecords(cursor.groups, async (term) => {
        const bucket =
          Array.from(term).reduce((sum, c) => sum + c.codePointAt(0), 0) %
          part.shards;
        const data = await read(bucket);
        return Object.hasOwn(data, term) ? data[term] : [];
      });
      if (unavailable) missing++;
      return ids.map(([n]) => [part, n]);
    });
    hits = found.flat();
    next += batch.length;
    offset = 0;
    if (Date.now() >= until) break;
  }
  if (missing && missing === parts.length && !hits.length)
    throw Error("library index unavailable");
  const rows = [],
    files = new Map();
  while (offset < hits.length && rows.length < 30) {
    const [part, n] = hits[offset];
    const path = libraryRoot + part.name + "/r" + Math.floor(n / 5000) + ".bin";
    if (!files.has(path)) {
      if (files.size === 5) break;
      files.set(path, await get(path, signal, true));
    }
    offset++;
    const [id, title, author, year, language] = files.get(path)[n % 5000];
    if (filters.scope === "manuscript" && !manuscript.test(title)) continue;
    if (!matches({ title, author, year, language }, filters)) continue;
    rows.push({
      title,
      author,
      year,
      language,
      source: partners[part.source] + " · أرشيف الإنترنت",
      ...libraryRecord(part.source),
      url: "https://archive.org/details/" + encodeURIComponent(id),
    });
  }
  return {
    rows,
    cursor: { parts, groups: cursor.groups, hits, next, offset, missing },
    more: offset < hits.length || next < parts.length,
    partial: !!missing,
    note:
      "دفعات الفهرس التي شملها البحث " +
      next +
      " من " +
      parts.length +
      (missing ? " · تعذّر تحميل بعض فهارس المكتبات" : ""),
  };
}

async function british(cursor, query, signal, manuscripts, filters) {
  if (!cursor) {
    const { british: meta } = await get(base + "catalogues.json", signal);
    const terms = [...new Set(query.split(" ").filter(Boolean))].sort(
      (a, b) => b.length - a.length,
    );
    if (!terms.length) return { rows: [] };
    const matches = await mapLimit(meta.parts, async (part) => {
      const bucket = (t) =>
        Array.from(t).reduce((a, c) => a + c.codePointAt(0), 0) %
        (part.shards || 16);
      const prefix = "bl-" + part.start + "/";
      const index = await load(prefix + "words-" + bucket(terms[0]), signal);
      const hits = Object.hasOwn(index, terms[0]) ? index[terms[0]] : [];
      if (!hits.length) return [];
      let ids = hits;
      for (const word of terms.slice(1)) {
        const words =
          bucket(word) === bucket(terms[0])
            ? index
            : await load(prefix + "words-" + bucket(word), signal);
        if (!Object.hasOwn(words, word)) return [];
        const rows = new Set(words[word]);
        ids = ids.filter((x) => rows.has(x));
        if (!ids.length) return [];
      }
      return ids.map((id) => [prefix, id]);
    });
    cursor = { meta, hits: matches.flat(), offset: 0 };
  }
  const { meta, hits } = cursor;
  let offset = cursor.offset;
  const rows = [];
  const files = new Map();
  // Bound downloads even for common words and narrow manuscript filters.
  while (offset < hits.length && rows.length < 30) {
    const [prefix, id] = hits[offset];
    const file = prefix + "rows-" + Math.floor(id / 5000);
    if (!files.has(file)) {
      if (files.size >= 4) break;
      files.set(file, await load(file, signal));
    }
    const [key, author, title, publisher, category, language] =
      files.get(file)[id % 5000];
    offset++;
    if (manuscripts && !manuscripts.test([title, author, category].join(" ")))
      continue;
    if (!matches({ title, author, dateRange: publisher, language }, filters))
      continue;
    rows.push({
      title,
      author,
      language: language === "Not applicable" ? "" : language,
      publisher,
      category: category || "سجل أرشيفي",
      url: "https://searcharchives.bl.uk/catalog/" + encodeURIComponent(key),
    });
  }
  return {
    rows,
    cursor: { ...cursor, offset },
    more: offset < hits.length,
    note:
      "فُهرس " +
      meta.parts.reduce((n, p) => n + p.count, 0).toLocaleString("en") +
      " سجلًا من " +
      meta.total.toLocaleString("en") +
      " · آخر دفعة " +
      meta.updated,
  };
}
async function bombay(cursor, query, page, signal, fold) {
  if (!cursor) {
    const [records, { bombay: meta }] = await Promise.all([
      load("bombay", signal),
      get(base + "catalogues.json", signal),
    ]);
    const terms = query.split(" ").filter(Boolean);
    cursor = {
      meta,
      hits: records.filter((row) => {
        const s = fold(row.join(" "));
        return terms.length && terms.every((t) => s.includes(t));
      }),
    };
  }
  const { hits, meta } = cursor;
  const rows = hits
    .slice((page - 1) * 40, page * 40)
    .map(([title, author, year, id]) =>
      id
        ? {
            title,
            author,
            year,
            url: "https://archive.org/details/" + encodeURIComponent(id),
            category: "مواد مرتبطة ببومباي · أرشيف الإنترنت",
            source: "بومباي · أرشيف الإنترنت",
          }
        : {
            title,
            source: "أرشيف بومباي · الإصدارات الرسمية",
            category: "قائمة إصدارات مديرية الأرشيف",
            url:
              "https://mahaarchives.org/en/online-services/publications/#:~:text=" +
              encodeURIComponent(title.split(",")[0]),
            summaryKind: "notice",
            summary:
              "يشير الرابط إلى موضع العنوان في قائمة المديرية. لا تتوفر وصلة مستقلة لهذا الإصدار في القائمة.",
          },
    );
  return {
    rows,
    more: page * 40 < hits.length,
    cursor,
    note:
      meta.official +
      " إصدارات رسمية و" +
      meta.related +
      " مادة مرتبطة في أرشيف الإنترنت · " +
      meta.updated,
  };
}
const textBase = base.replace("/catalogues/", "/text-index/");
// Most IA scans use the page reader. Some have only a PDF or numbered text files.
function pageLink(key, pos, file) {
  const base = "https://archive.org/download/" + key + "/";
  if (typeof file === "string" && /^[\w. -]+\.pdf$/i.test(file))
    return base + encodeURIComponent(file) + "#page=" + (pos + 1);
  if (typeof file === "string" && /^[\w. -]+\.(?:txt|jpg)$/i.test(file))
    return base + encodeURIComponent(file);
  if (file === "TXT/OOOO" || file === "TXT/0000")
    return base + file + String(pos + 1).padStart(4, "0") + ".txt";
  return "https://archive.org/details/" + key + "/page/n" + pos + "/mode/1up";
}
// A page is credited to its first matching label. A later lookup requiring
// every token of an earlier one plus more cannot add pages or change credit.
// Never discard an earlier, more specific lookup in favour of a later one.
function pageLookups(groups) {
  const words = new Map();
  const lookups = [];
  for (const { label, terms } of groups) {
    const keys = new Set(terms);
    if (lookups.some((g) => g.terms.every((term) => keys.has(term)))) continue;
    for (const term of terms) {
      if (words.has(term)) continue;
      words.set(
        term,
        (spellings.get(term) || [term]).map((word) => ({
          word,
          hash: Array.from(word).reduce((sum, c) => sum + c.codePointAt(0), 0),
        })),
      );
    }
    lookups.push({ label, terms });
  }
  return lookups.map(({ label, terms }) => ({
    label,
    terms: terms.map((term) => words.get(term)),
  }));
}

// Keep the index's volume blocks intact. For a common word (e.g. "the")
// only build a membership set for volumes which still have candidate pages.
// Do not assume the page numbers or constitutional section IDs are sorted.
function intersectPages(candidates, postings) {
  const volumes = new Map();
  for (const [v, pages] of postings) {
    if (!volumes.has(v)) volumes.set(v, []);
    volumes.get(v).push(pages);
  }
  const result = [];
  for (const [v, pages] of candidates) {
    const lists = volumes.get(v);
    if (!lists) continue;
    const valid =
      pages.length > 4
        ? new Set(lists.length === 1 ? lists[0] : lists.flat())
        : null;
    const hits = pages.filter((p) =>
      valid ? valid.has(p) : lists.some((list) => list.includes(p)),
    );
    if (hits.length) result.push([v, hits]);
  }
  return result;
}

async function matchingPages(lookups, part, read, signal) {
  const cache = new Map();
  const known = (variants) =>
    variants.every(({ hash }) => read.has(hash % part.shards));
  async function postings(variants) {
    const rows = [];
    for (const { word, hash } of variants) {
      const index = await read(hash % part.shards);
      if (!Object.hasOwn(index, word)) continue;
      for (const row of index[word])
        if (part.volumes[row[0]] && row[1].length) rows.push(row);
    }
    return rows;
  }
  const results = await mapLimit(
    lookups,
    async ({ label, terms }) => {
      const pending = [...terms];
      let matches;
      while (pending.length) {
        signal?.throwIfAborted();
        // A required short token may be in the shard just read for a long
        // word or another language. Test it before requesting another file.
        const [term] = pending.splice(Math.max(0, pending.findIndex(known)), 1);
        if (!cache.has(term)) cache.set(term, postings(term));
        const rows = await cache.get(term);
        if (!rows.length) return [];
        // Preserve the original first token's page order even if a cached
        // token was checked before it. Never mutate the shared postings.
        if (!matches) matches = rows;
        else if (term === terms[0]) matches = intersectPages(rows, matches);
        else matches = intersectPages(matches, rows);
        if (!matches.length) return [];
      }
      return matches.map(([v, pages]) => [v, pages, label]);
    },
    2,
  );
  const seen = new Map(),
    hits = [];
  for (const rows of results) {
    for (const [v, pages, label] of rows) {
      if (!seen.has(v)) seen.set(v, new Set());
      const used = seen.get(v);
      for (const pos of pages) {
        if (used.has(pos)) continue;
        used.add(pos);
        hits.push([part.volumes[v], pos, label, !!part.local]);
      }
    }
  }
  return hits;
}

// Optional, same-site side index. Rank only already-intersected local
// pages. Keep their original order on ties, cancellation, or missing data.
let lastContext;
async function rankScans(hits, focus, groups, signal) {
  const notes = new Map();
  if (!focus || !hits.some((hit) => hit[3])) return notes;
  try {
    const { cueFilter } = await import("./context-ranking.js");
    const cue = cueFilter(
      focus,
      groups.map((g) => g.label),
    );
    if (!cue) return notes;
    const index =
      lastContext?.focus === focus
        ? lastContext
        : await get(
            "./indices/semantic/ocr-" + focus + ".bin",
            signal
              ? AbortSignal.any([signal, AbortSignal.timeout(1200)])
              : AbortSignal.timeout(1200),
            true,
          );
    if (index.focus !== focus || !index.records) return notes;
    lastContext = index;
    for (const hit of hits) {
      const [[, id], pos, , local] = hit;
      if (!local || !Object.hasOwn(index.records, id)) continue;
      const terms = index.records[id][pos];
      if (!Array.isArray(terms)) continue;
      const seen = new Set(),
        words = [];
      for (const word of terms) {
        const key = cue(word.replaceAll("ة", "ه"));
        if (key && !seen.has(key)) {
          seen.add(key);
          words.push(word);
          if (words.length === 3) break;
        }
      }
      if (words.length) notes.set(hit, { focus, words });
    }
    const count = (h) => notes.get(h)?.words.length || 0;
    if (notes.size) hits.sort((a, b) => count(b) - count(a));
  } catch {
    signal?.throwIfAborted();
    notes.clear();
  }
  return notes;
}

async function fullText(cursor, groups, signal, filters, laws = false) {
  const root = laws
    ? base.replace("/catalogues/", "/country-index/")
    : textBase;
  const folder = laws ? root + "laws/" : root;
  if (!groups.length) return { rows: [] };
  const lookups = pageLookups(groups);
  if (!cursor) {
    let meta;
    try {
      meta = await get(root + (laws ? "law.json" : "text.json"), signal);
    } catch (error) {
      if (laws || signal?.aborted) throw error;
      meta = { parts: [], offline: true };
    }
    const available = laws ? meta.parts : textParts(meta.parts);
    const { selectPublications } = await import("./scan-publication.js");
    const parts = selectPublications(available, filters, filters.allowed, laws);
    if (meta.offline && !parts.length) throw Error("text index unavailable");
    cursor = { parts, next: 0, hits: [], missing: 0, offline: meta.offline };
  }
  let { parts, next, hits, missing } = cursor;
  const until = Date.now() + windowMs;
  // Intersect postings within a single page or TEI document, never across volumes.
  while (hits.length < 30 && next < parts.length) {
    // Return packaged matches before waiting for the network. The cursor keeps
    // remote batches for "fetch more", even when the device is on a slow link.
    let batch = parts.slice(next, next + 5);
    if (!laws && batch[0].local) batch = batch.filter((p) => p.local);
    next += batch.length;
    const found = await mapLimit(batch, async (part) => {
      try {
        if (!/^part-(?:local(?:-\d+)?|\d+)$/.test(part.name)) throw Error();
        let unavailable = false;
        const read = bucketReader(
          (bucket) =>
            get(
              !laws && part.local
                ? part.name === "part-local"
                  ? "./indices/ocr-20261225.bin"
                  : "./indices/" + part.name + "/" + bucket + ".bin"
                : folder + part.name + "/" + bucket + ".bin",
              signal,
              true,
            ),
          signal,
          () => {
            unavailable = true;
          },
        );
        const matches = await matchingPages(lookups, part, read, signal);
        if (unavailable) missing++;
        return matches;
      } catch (e) {
        if (signal?.aborted) throw e;
        missing++;
        return [];
      }
    });
    hits = hits.concat(found.flat());
    if (hits.length && batch[0].local && !parts[next]?.local) break;
    if (Date.now() >= until) break;
  }
  if (missing && missing === parts.length && !hits.length)
    throw Error("text index unavailable");
  const notes = await rankScans(hits, filters.questionFocus, groups, signal);
  const docs = new Map();
  const rows = await mapLimit(
    hits.slice(0, 30),
    async ([
      [source, key, title, year, , file, mode, language, dateRange],
      pos,
    ]) => {
      if (!/^[\w.-]+$/.test(key)) throw Error("invalid key");
      if (laws) {
        return {
          title: title + " · § " + pos,
          year,
          language: "en",
          source: "Constitute · نصوص الدساتير",
          category: "فقرة دستورية",
          summaryKind: "notice",
          summary:
            "وردت كلمات البحث في الفقرة نفسها من هذه النسخة. الرقم معرّف للموضع في الموقع وقد يختلف عن رقم المادة القانونية.",
          url:
            "https://www.constituteproject.org/constitution/" +
            key +
            "#s" +
            pos,
        };
      }
      if (source === "frUS") {
        if (!docs.has(key))
          docs.set(key, get(textBase + key + ".bin", signal, true));
        const [id, heading] = (await docs.get(key))[pos];
        return {
          title: heading || title + " · " + id,
          category: "وثيقة دبلوماسية",
          year,
          source: "مكتب المؤرخ الأمريكي · FRUS",
          language: "en",
          summaryKind: "notice",
          summary: "تطابق داخل نص الوثيقة · " + id + " · " + title,
          url:
            "https://history.state.gov/historicaldocuments/" +
            key +
            "/" +
            encodeURIComponent(id),
        };
      }
      if (mode === "publisher") {
        const outlet = outlets[source];
        const target = new URL(file);
        if (
          !outlet?.archiveText ||
          target.protocol !== "https:" ||
          target.username ||
          target.password ||
          target.origin !== new URL(outlet.url).origin ||
          !(
            /\.pdf$/i.test(target.pathname) ||
            (target.pathname === "/" &&
              /^\?sdm_process_download=1&download_id=\d+$/.test(target.search))
          )
        )
          throw Error("invalid publisher PDF");
        const report = outlet.archiveText === "report";
        target.hash = "page=" + (pos + 1);
        return {
          title: "صفحة " + (pos + 1) + " · " + title,
          year,
          language,
          dateRange,
          publisher: outlet.publisher,
          category: report
            ? "صفحة من تقرير"
            : outlet.digital
              ? "صفحة من نشرة محلية"
              : "صفحة من عدد صحفي",
          format: report
            ? "report"
            : outlet.digital
              ? "community"
              : outlet.type,
          source: outlet.publisher,
          summaryKind: "notice",
          summary:
            "وردت كلمات البحث في الصفحة نفسها من ملف الناشر. يبدأ ترقيم الصفحات من غلاف الملف.",
          url: target.href,
        };
      }
      const material =
        outlets[source]?.type ||
        collections[source]?.[2] ||
        librarySources[source]?.[2];
      const press = ["newspaper", "magazine"].includes(material)
        ? material
        : "";
      return {
        title:
          mode === "volume" || mode === "map"
            ? title
            : (file ? "صفحة " : "صورة ") + (pos + 1) + " · " + title,
        year,
        language,
        category:
          mode === "volume"
            ? "نص مجلد"
            : mode === "map"
              ? "خريطة"
              : mode === "plans"
                ? "رسم هندسي"
                : material === "report"
                  ? "صفحة من تقرير"
                  : press === "newspaper"
                    ? "صفحة من صحيفة"
                    : press
                      ? "صفحة من مجلة"
                      : "صفحة من مجلد",
        format:
          mode === "map"
            ? "maps"
            : material === "report"
              ? "report"
              : press || (filters.scope === "book" ? "book" : undefined),
        source:
          (collections[source]?.[0] ||
            outlets[source]?.publisher ||
            partners[source] ||
            (source === "bombay" ? "بومباي" : "أرشيف الإنترنت")) +
          " · نصوص النسخ الرقمية",
        summaryKind: "notice",
        summary:
          mode === "volume"
            ? "تطابق في النص الكامل للمجلد. الرابط يفتح الملف النصي."
            : mode === "map" || mode === "plans"
              ? "تطابق في التسميات المقروءة على الخريطة أو الرسم. تتوافر فهرسة جزئية للتسميات."
              : "تطابق في النص المستخرج آليًا من الصورة. تحقّق من الأصل لاحتمال وجود أخطاء في القراءة أو اختلاف ترقيم الصفحات.",
        url: pageLink(key, pos, file),
      };
    },
  );
  return {
    rows: rows.map((row, i) => ({
      ...row,
      fullTextQuery: hits[i][2],
      ...(filters.questionFocus && hits[i][3] && { scanVolume: hits[i][0][1] }),
      ...(notes.has(hits[i]) && { pageContext: notes.get(hits[i]) }),
    })),
    partial: !!(cursor.offline || missing),
    cursor: {
      parts,
      next,
      hits: hits.slice(30),
      missing,
      offline: cursor.offline,
    },
    more: hits.length > 30 || next < parts.length,
    note: [
      cursor.offline &&
        "تعذّر الاتصال بفهرس النصوص، اقتصر البحث على المجلدات المرفقة",
      missing && "تعذّر تحميل بعض فهارس النصوص",
      next < parts.length &&
        "دفعات الفهرس التي شملها البحث " + next + " من " + parts.length,
      laws
        ? "تطابق داخل الفقرة الدستورية نفسها"
        : "تطابق الكلمات داخل الصفحة أو الوثيقة نفسها",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

async function guides(cursor, groups, page, signal) {
  if (!cursor) {
    if (!groups.length) return { rows: [] };
    let missing = 0;
    const meta = Object.entries(await get(base + "guides.json", signal));
    const hits = await mapLimit(meta, async ([id, { title }]) => {
      if (!/^[a-zA-Z0-9_.-]+$/.test(id)) throw Error("id");
      const index = await load(id, signal).catch((error) => {
        if (signal?.aborted) throw error;
        missing++;
        return {};
      });
      const pages = await matchingRecords(
        groups,
        (word) =>
          new Set(
            (spellings.get(word) || [word]).flatMap((t) =>
              Object.hasOwn(index, t) ? index[t] : [],
            ),
          ),
      );
      return pages
        .sort(([a], [b]) => a - b)
        .map(([n, fullTextQuery]) => ({
          fullTextQuery,
          title: title + " · صورة " + (n + 1),
          author: "نسخة رقمية · أرشيف الإنترنت",
          category: "صفحة من دليل أو مجلد",
          summaryKind: "notice",
          summary:
            "تطابق آلي لكلمات البحث في الصفحة المصوّرة. قد يختلف رقم الصورة عن الترقيم المطبوع، وقد يخطئ التعرّف الضوئي على الحروف.",
          url:
            "https://archive.org/details/" + id + "/page/n" + n + "/mode/1up",
        }));
    });
    if (missing && missing === meta.length) throw Error("guides unavailable");
    cursor = {
      missing,
      hits: hits.flat(),
      pages: meta.reduce((n, [, v]) => n + v.pages, 0),
    };
  }
  return {
    rows: cursor.hits.slice((page - 1) * 30, page * 30),
    cursor,
    more: page * 30 < cursor.hits.length,
    partial: !!cursor.missing,
    note:
      cursor.pages +
      " صفحة مفهرسة بالتعرّف الضوئي" +
      (cursor.missing ? " · تعذّر تحميل بعض الأدلة" : ""),
  };
}
export async function expanded(
  engine,
  text,
  signal,
  filters,
  fold,
  aliases,
  manuscript,
) {
  const { page, scope } = filters;
  const { kind, cursor } = engine;
  const alt = aliases.get(fold(text));
  const query = alt || text;
  // An explicit plan already contains the subject and reviewed names. Never
  // silently re-add a removed alias or mix tokens from different names.
  const groups = () =>
    termGroups(
      engine.lookups?.length ? engine.lookups : [text, alt].filter(Boolean),
      fold,
    );
  if (kind === "lawText")
    return fullText(cursor, groups(), signal, filters, true);
  if (kind === "fulltext") {
    let allowed = filters.allowed;
    const community = scope === "community";
    if (community || ["newspaper", "magazine", "report"].includes(scope)) {
      allowed = new Set(
        [
          ...Object.keys(collections),
          ...Object.keys(librarySources),
          ...Object.keys(outlets).filter((id) => outlets[id].archiveText),
        ].filter((id) => {
          const outlet = outlets[id];
          const collection = collections[id] || librarySources[id];
          const type =
            collection?.[2] ||
            (outlet?.archiveText === "report" ? "report" : outlet?.type);
          const country = collection?.[1] || outlet?.country;
          return (
            (community
              ? ["newspaper", "magazine"].includes(type) ||
                outlet?.archiveText === true
              : type === scope && (!outlet?.digital || scope === "report")) &&
            (!filters.allowed || filters.allowed.has(id)) &&
            (!filters.countries?.length ||
              filters.countries.includes(country)) &&
            (!filters.archives?.length || filters.archives.includes(id))
          );
        }),
      );
      if (!allowed.size) return { rows: [] };
    }
    if (community) {
      // A heading alone means browse selected stories. Only an explicit
      // search should also retrieve unclassified matches in historical pages.
      const phrase = fold(text)
        .replace(/^اخبار المجتمع(?: |$)/, "")
        .replace(/^(?:في|عن|من) /, "")
        .trim();
      if (!phrase) return { rows: [] };
      const result = await fullText(
        cursor,
        termGroups(engine.lookups?.length ? engine.lookups : [phrase], fold),
        signal,
        { ...filters, allowed },
      );
      for (const row of result.rows)
        row.category = "تطابق نصّي · " + row.category;
      return result;
    }
    return fullText(cursor, groups(), signal, { ...filters, allowed });
  }
  if (kind === "guides") return guides(cursor, groups(), page, signal);
  if (kind === "libraryIndex")
    return librarySearch(cursor, groups(), signal, filters, manuscript);
  if (kind === "blIndex")
    return british(
      cursor,
      fold(query),
      signal,
      scope === "manuscript" ? manuscript : null,
      filters,
    );
  if (kind === "bombay") return bombay(cursor, fold(query), page, signal, fold);
  const fetchPage = (url, params) =>
    get(url + "?" + new URLSearchParams(params), signal);
  if (kind === "europePMC") {
    const phrase = query.replace(/["\\\x00-\x1f]/g, " ").trim();
    if (!phrase) return { rows: [] };
    const result = await fetchPage(
      "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
      {
        query: 'BODY:"' + phrase + '" AND OPEN_ACCESS:y',
        format: "json",
        resultType: "core",
        pageSize: 20,
        cursorMark: cursor || "*",
      },
    );
    const rows = result.resultList.result
      .filter((r) => /^PMC[0-9]+$/.test(r.pmcid))
      .map((r) => ({
        title: r.title,
        pmid: r.pmid,
        doi: r.doi,
        author: r.authorString,
        year: r.pubYear,
        format: "journal",
        category: "مقالة · تطابق في متن البحث",
        publisher: r.journalTitle || r.journalInfo?.journal?.title,
        language: r.language,
        subjects: r.keywordList?.keyword,
        ...(typeof r.abstractText === "string" && r.abstractText.trim()
          ? { summary: r.abstractText, summaryKind: "abstract" }
          : {
              summary: "تطابق في متن مقالة متاحة للقراءة على Europe PMC.",
              summaryKind: "notice",
            }),
        url: "https://europepmc.org/articles/" + r.pmcid,
      }));
    return {
      rows,
      more:
        !!result.nextCursorMark &&
        result.nextCursorMark !== cursor &&
        page * 20 < result.hitCount,
      cursor: result.nextCursorMark,
    };
  }
  if (kind === "nara") {
    const {
      body: { hits },
    } = await fetchPage("https://catalog.archives.gov/proxy/records/search", {
      q: query,
      limit: 20,
      page,
    });
    const rows = hits.hits
      .map((x) => x._source.record)
      .filter((x) => x.title && /^\d+$/.test(x.naId))
      .map((x) => ({
        title: x.title,
        author: "NAID " + x.naId,
        category: x.levelOfDescription,
        summary: x.scopeAndContentNote,
        summaryKind: "description",
        url: "https://catalog.archives.gov/id/" + x.naId,
      }));
    return { rows, more: page * 20 < Math.min(hits.total.value, 10000) };
  }
  if (kind === "finna") {
    const data = await fetchPage("https://api.finna.fi/v1/search", {
      lookfor: query,
      page,
      limit: 20,
      lng: "en",
      "field[0]": "id",
      "field[1]": "title",
      "field[2]": "buildings",
      "field[3]": "formats",
      "field[4]": "languages",
      "field[5]": "summary",
      "field[6]": "subjects",
      "field[7]": "year",
    });
    return {
      rows: data.records
        .filter((x) => x.id && x.title)
        .map((x) => ({
          title: x.title,
          category: x.formats?.[0]?.translated,
          author: x.buildings?.[0]?.translated,
          year: x.year,
          summary: x.summary,
          subjects: Array.isArray(x.subjects)
            ? x.subjects.slice(0, 24).map((s) =>
                Array.isArray(s)
                  ? s
                      .filter((v) => typeof v === "string")
                      .slice(0, 4)
                      .join(" — ")
                  : s,
              )
            : [],
          language: x.languages?.join("، "),
          url: "https://finna.fi/Record/" + encodeURIComponent(x.id),
        })),
      more: page * 20 < data.resultCount,
    };
  }
  const selected = Object.keys(partners).filter(
    (k) => !filters.allowed || filters.allowed.has(k),
  );
  if (!selected.length) return { rows: [] };
  const phrases = [...new Set([text, alt].filter(Boolean))].map((q) => {
    const phrase = q.replace(/["\\\x00-\x1f]/g, " ");
    return `(title:"${phrase}" OR creator:"${phrase}" OR subject:"${phrase}")`;
  });
  const { response } = await fetchPage(
    "https://archive.org/advancedsearch.php",
    {
      q: `mediatype:texts AND collection:(${selected.join(" OR ")}) AND (${phrases.join(" OR ")})`,
      fl: "identifier,title,year,creator,collection,language,description,subject",
      rows: 20,
      page,
      output: "json",
    },
  );
  const str = (x) => (Array.isArray(x) ? x.join("، ") : String(x || ""));
  return {
    rows: response.docs
      .filter(
        (x) =>
          x.identifier &&
          x.title &&
          !serviceAd(str(x.title)) &&
          (!filters.allowed ||
            [x.collection].flat().some((c) => selected.includes(c))),
      )
      .map((x) => {
        const id = [x.collection].flat().find((c) => selected.includes(c));
        return {
          title: str(x.title),
          author: str(x.creator),
          summary: x.description,
          subjects: x.subject,
          year: x.year,
          language: str(x.language),
          source: id ? partners[id] + " · أرشيف الإنترنت" : extra.partners,
          ...libraryRecord(id),
          url:
            "https://archive.org/details/" + encodeURIComponent(x.identifier),
        };
      }),
    more: page * 20 < response.numFound,
  };
}
