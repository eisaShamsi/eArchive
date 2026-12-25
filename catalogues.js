import { matches } from "./advanced.js";
const base =
  "https://raw.githubusercontent.com/eisaShamsi/eArchive/catalogues/";
export const extra = {
  blIndex: "المكتبة البريطانية · فهرس الأرشيف والمخطوطات",
  guides: "بومباي · البحث داخل صفحات الأدلة",
  bombay: "أرشيف بومباي · الإصدارات والنسخ الرقمية",
  nara: "الأرشيف الوطني الأمريكي · NARA",
  finna: "فنلندا · Finna",
  partners: "مجموعات المكتبات عبر أرشيف الإنترنت",
};
export const partners = {
  library_of_congress: "مكتبة الكونغرس",
  smithsonian: "مكتبات وأرشيفات سميثسونيان",
  digitallibraryindia: "مكتبة الهند العامة",
  bostonpubliclibrary: "مكتبة بوسطن العامة",
  cornell: "مكتبة جامعة كورنيل",
  newyorkpubliclibrary: "مكتبة نيويورك العامة",
  wellcomelibrary: "مكتبة ويلكم",
  otheritemsfromnls: "مكتبة اسكتلندا الوطنية",
  nl_sweden: "مكتبة السويد الوطنية",
  "national-library-china-rare-books": "كتب نادرة من مكتبة الصين الوطنية",
  toronto: "المكتبات الكندية",
  medicalheritagelibrary: "مكتبة التراث الطبي",
  biodiversity: "مكتبة تراث التنوع الحيوي",
  fedlink: "المجموعة الفيدرالية الأمريكية",
};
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
async function mapLimit(items, fn) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(items.length, 5) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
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
const spellings = new Map(
  [
    ["muscat", "muskat"],
    ["baghdad", "bagdad"],
    ["sind", "sindh", "scinde"],
    ["pearl", "pearls"],
  ].flatMap((group) => group.map((word) => [word, group])),
);
async function guides(cursor, query, page, signal) {
  if (!cursor) {
    const terms = query.split(" ").filter((t) => t.length > 1);
    if (!terms.length) return { rows: [] };
    const meta = Object.entries(await get(base + "guides.json", signal));
    const hits = await mapLimit(meta, async ([id, { title }]) => {
      if (!/^[a-zA-Z0-9_.-]+$/.test(id)) throw Error("id");
      const index = await load(id, signal);
      let pages = null;
      for (const word of terms) {
        const candidates = spellings.get(word) || [word];
        const possible = new Set(
          candidates.flatMap((t) => (Object.hasOwn(index, t) ? index[t] : [])),
        );
        pages =
          pages === null
            ? [...possible].sort((a, b) => a - b)
            : pages.filter((n) => possible.has(n));
      }
      return pages.map((n) => ({
        title: title + " · صورة " + (n + 1),
        author: "نسخة رقمية · أرشيف الإنترنت",
        category: "صفحة من دليل أو مجلد",
        summary:
          "تطابق آلي لكلمات البحث في الصفحة المصوّرة. قد يختلف رقم الصورة عن الترقيم المطبوع، وقد يخطئ التعرّف الضوئي على الحروف.",
        url: "https://archive.org/details/" + id + "/page/n" + n + "/mode/1up",
      }));
    });
    cursor = {
      hits: hits.flat(),
      pages: meta.reduce((n, [, v]) => n + v.pages, 0),
    };
  }
  return {
    rows: cursor.hits.slice((page - 1) * 30, page * 30),
    cursor,
    more: page * 30 < cursor.hits.length,
    note: cursor.pages + " صفحة مفهرسة بالتعرّف الضوئي",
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
  if (kind === "guides") return guides(cursor, fold(query), page, signal);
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
    });
    return {
      rows: data.records
        .filter((x) => x.id && x.title)
        .map((x) => ({
          title: x.title,
          category: x.formats?.[0]?.translated,
          author: x.buildings?.[0]?.translated,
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
  const phrase = query.replace(/["\\\x00-\x1f]/g, " ");
  const { response } = await fetchPage(
    "https://archive.org/advancedsearch.php",
    {
      q:
        "mediatype:texts AND collection:(" +
        selected.join(" OR ") +
        ') AND (title:"' +
        phrase +
        '" OR creator:"' +
        phrase +
        '" OR subject:"' +
        phrase +
        '")',
      fl: "identifier,title,year,creator,collection,language",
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
          (!filters.allowed ||
            [x.collection].flat().some((c) => selected.includes(c))),
      )
      .map((x) => {
        const id = [x.collection].flat().find((c) => selected.includes(c));
        return {
          title: str(x.title),
          author: str(x.creator),
          year: x.year,
          language: str(x.language),
          source: id ? partners[id] + " · أرشيف الإنترنت" : extra.partners,
          category: "نسخة رقمية",
          url:
            "https://archive.org/details/" + encodeURIComponent(x.identifier),
        };
      }),
    more: page * 20 < response.numFound,
  };
}
