import { openAlexAbstract } from "./catalogue-summary.js";
export { openAlexAbstract };
import { familyResults } from "./genealogy.js";
import baseline from "./progress.json" with { type: "json" };
import { communitySearch } from "./community.js";
import { fold, libraryWords, preparedRows } from "./catalogue-text.js";
import { broadcastSearch } from "./broadcast.js";
import { specialties } from "./specialties.js";
import { translation } from "./media.js";
import { globalText, globalRecord } from "./global.js";
import collections from "./collections.json" with { type: "json" };
import { matches, language2 } from "./advanced.js";
import stats from "./index-stats.json" with { type: "json" };
import { expanded, extra } from "./catalogues.js";
export const federation = {
  community: "أخبار المجتمع · الصحف والمجلات المحلية",
  broadcast: "فهارس البث · البرامج والمحطات",
  ...extra,
  globalDocs:
    "وثائق الدول · الأمم المتحدة والدساتير والبنك الدولي واليونسكو والوثائق الدبلوماسية",
  international: "مجموعات الأرشيفات العالمية",
  agda: "AGDA · الأرشيف الرقمي للخليج العربي",
  gulfText: "AGDA · البحث الحي في محتوى الوثائق",
  british: "المكتبة البريطانية · مختارات الخليج والهند",
  holdings: "المقتنيات المرتبطة بدليل الأرشيفات",
  oxford: "أكسفورد · Digital Bodleian",
  cambridge: "مكتبة كامبريدج الرقمية",
  openalex: "OpenAlex · المستودعات العلمية",
};
export const localKinds = [
  "community",
  "broadcast",
  "agda",
  "british",
  "holdings",
  "international",
  "globalDocs",
];
export const coverage = stats;
const origins = {
  oxford: "https://digital.bodleian.ox.ac.uk",
  cambridge: "https://cudl.lib.cam.ac.uk",
  gulfText: "https://agda.ae",
  openalex: "https://api.openalex.org",
};
const clean = (s) =>
  String(s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const aliases = new Map(
  Object.entries({
    "قلعة بهلا": "Bahla Fort",
    "قلعة بهلاء": "Bahla Fort",
    بغداد: "Baghdad",
    اللؤلؤ: "Pearl",
    لؤلؤ: "Pearl",
    "صيد اللؤلؤ": "Pearl fisheries",
    عدن: "Aden",
    السند: "Sind",
    سيلان: "Ceylon",
    كراتشي: "Karachi",
    سورات: "Surat",
    مسقط: "Muscat",
    "سلطنة عمان": "Oman",
    دبي: "Dubai",
    "ابو ظبي": "Abu Dhabi",
    ابوظبي: "Abu Dhabi",
    الشارقة: "Sharjah",
    الشارجة: "Sharjah",
    "راس الخيمة": "Ras al Khaimah",
    البحرين: "Bahrain",
    الكويت: "Kuwait",
    قطر: "Qatar",
    "الخليج العربي": "Persian Gulf",
    بومباي: "Bombay",
    مومباي: "Bombay",
    "حكومة بومباي": "Government of Bombay",
    "أرشيف بومباي": "Bombay Archives",
    "خرائط بومباي": "Bombay Maps",
    لكناو: "Lucknow",
    الهند: "India",
    الامارات: "United Arab Emirates",
  }).map(([ar, en]) => [fold(ar), fold(en)]),
);
const gulfTypes = {
  file: "وثيقة",
  photograph: "صورة",
  audio: "تسجيل صوتي",
  video: "فيديو",
};
const gulfURL = (id, lang) =>
  "https://agda.ae/" +
  lang +
  "/archives/" +
  id.split("-").map(encodeURIComponent).join("/");
const cache = new Map();
const identifiers = new Map();
async function readIndex(kind, collection) {
  const base =
    "https://raw.githubusercontent.com/eisaShamsi/eArchive/" +
    (kind === "globalDocs" ? "country-index/" : "catalogues/");
  const packaged = () =>
    fetch("./indices/" + kind + ".bin", { credentials: "omit" });
  let response;
  let useRemote = navigator.onLine;
  if (useRemote && !collection && ["international", "ebooks"].includes(kind)) {
    // Start loading the local vocabulary while both catalogues share one
    // freshness check. A single selected archive already has a narrow URL.
    const key = "collections/collections.json";
    if (!cache.has(key))
      cache.set(
        key,
        fetch(base + key, {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(1000),
        })
          .then((r) => {
            if (!r.ok) throw Error("manifest");
            return r.json();
          })
          .finally(() => cache.delete(key)),
      );
    const [local, manifest] = await Promise.all([
      packaged().catch(() => null),
      cache.get(key).catch(() => null),
    ]);
    if (local?.ok) {
      response = local;
      useRemote = false;
      if (manifest) {
        const latest = manifest;
        useRemote = Object.entries(latest || {}).some(([id, info]) => {
          if ((kind === "ebooks") !== (id === "ebooks")) return false;
          const old = baseline.collections[id];
          if (!info?.count || info.updated < old?.updated) return false;
          return !old || info.count > old.count || info.updated > old.updated;
        });
      }
    }
  }
  let data;
  if (useRemote) {
    try {
      const r = await fetch(
        base +
          (collection
            ? "collections/" + collection
            : kind === "international"
              ? "international-v2"
              : kind === "ebooks"
                ? "collections/ebooks"
                : kind) +
          ".bin",
        {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(3000),
        },
      );
      if (!r.ok) throw Error("snapshot");
      const remote = await new Response(
        r.body.pipeThrough(new DecompressionStream("gzip")),
      ).json();
      if (
        collection &&
        Array.isArray(remote) &&
        remote.length &&
        remote.every(
          (r) => Array.isArray(r) && r.length === 6 && typeof r[0] === "string",
        )
      ) {
        data = remote.map((r) => [collection, ...r]);
      } else if (
        !collection &&
        Array.isArray(remote) &&
        remote.length >= stats[kind] * 0.95 &&
        (kind !== "international" || remote.length >= stats.international) &&
        remote.every(Array.isArray)
      )
        data = remote;
    } catch {
      /* Keep the packaged index available during a feed outage. */
    }
  }
  if (!data) {
    response ??= await packaged();
    if (!response.ok) throw Error("index");
    const contents = new Response(
      response.body.pipeThrough(new DecompressionStream("gzip")),
    );
    data = await contents.json();
    if (
      (kind === "international" || kind === "ebooks") &&
      data.format === "blocks-1"
    ) {
      if (data.blocks.reduce((n, b) => n + b.count, 0) !== stats[kind])
        throw Error("index");
      return { blocks: data.blocks, kind, collection };
    }
    if (!Array.isArray(data) || data.length !== stats[kind])
      throw Error("index");
    if (collection) data = data.filter((r) => r[0] === collection);
  }
  if (kind === "holdings") {
    const { default: world } = await import("./world.json", {
      with: { type: "json" },
    });
    for (const [, , name, , id] of world) identifiers.set(id, name);
  }
  return data.map((row) => {
    if (kind === "ebooks") row = ["ebooks", ...row];
    if (kind === "international" || kind === "ebooks")
      return { row, words: libraryWords(row) };
    const text =
      kind === "globalDocs"
        ? globalText(row)
        : kind === "holdings"
          ? row[1] + " " + identifiers.get(row[0])
          : row.flat().join(" ");
    const words = fold(text);
    return { row, words };
  });
}
function record(kind, row, lang) {
  if (kind === "globalDocs") return globalRecord(row);
  if (kind === "international") {
    const [id, key, title, author, year, language, subject] = row;
    if (id === "ebooks")
      return {
        title,
        author,
        language,
        format: "ebook",
        category: subject || "كتاب إلكتروني",
        subjects: typeof subject === "string" ? subject.split("; ", 6) : [],
        summaryKind: "metadata",
        source: collections[id][0],
        summary: row[7]
          ? "تاريخ إتاحة النسخة الرقمية في مشروع غوتنبرغ · " + row[7]
          : "",
        url: "https://www.gutenberg.org/ebooks/" + encodeURIComponent(key),
      };
    const medium = collections[id]?.[2];
    const report = medium === "report";
    return {
      title:
        title === key && collections[id]
          ? collections[id][0] + " · " + key
          : title,
      author,
      year,
      language,
      format: ["newspaper", "magazine"].includes(medium)
        ? medium
        : report
          ? "report"
          : collections[id]?.[2] === "ms"
            ? "manuscript"
            : specialties[collections[id]?.[2]]
              ? collections[id][2]
              : "records",
      category:
        subject ||
        specialties[collections[id]?.[2]] ||
        (report ? "تقرير رصد إعلامي" : "نص رقمي"),
      subjects: typeof subject === "string" ? subject.split(" · ", 6) : [],
      source: collections[id]?.[0] || id,
      url: "https://archive.org/details/" + encodeURIComponent(key),
    };
  }
  if (kind === "agda") {
    const [id, reference, ar, en, date, tags, type] = row;
    return {
      title: lang === "ar" ? ar : en,
      alternate: lang === "ar" ? en : ar,
      author: reference,
      url: gulfURL(id, lang),
      format: type === "file" ? "records" : type,
      category: gulfTypes[type] || "وثيقة",
      publisher: date,
      summary: tags.join(" · "),
      subjects: tags,
      summaryKind: "metadata",
    };
  }
  if (kind === "british") {
    const [id, reference, title, date, collection, subjects] = row;
    return {
      title,
      subjects,
      author: reference,
      publisher: date,
      category: collection || "سجل أرشيفي",
      url: "https://searcharchives.bl.uk/catalog/" + id,
    };
  }
  const [id, title, url] = row;
  return {
    title,
    url,
    source: identifiers.get(id),
    category: "سجل مقتنيات · ويكي بيانات",
    repository: id,
  };
}
const manuscript =
  /(?:\b(?:mss?|manuscripts?|handschrift|codex|manuscrits?|manuscrito|manoscritto)\b|مخطوط|قسم المخطوطات|département des manuscrits)/i;
async function lookup(kind, text, page, scope, lang, signal, cursor, options) {
  const family = scope === "genealogy";
  if (family && !["international", "agda", "british"].includes(kind))
    return { rows: [] };
  const familyCollections =
    family && kind === "international"
      ? new Set(
          Object.keys(collections).filter(
            (id) =>
              collections[id][2] === "genealogy" &&
              (!options.allowed || options.allowed.has(id)),
          ),
        )
      : null;
  if (familyCollections && !familyCollections.size) return { rows: [] };
  // Avoid normalizing the entire international catalogue for one named collection.
  const selected =
    kind === "international" && options.allowed?.size === 1
      ? [...options.allowed][0]
      : "";
  const load = (name) => {
    const collection =
      name === "international" &&
      selected !== "ebooks" &&
      Object.hasOwn(collections, selected)
        ? selected
        : "";
    const key = collection ? "collection/" + collection : name;
    if (!cache.has(key))
      cache.set(
        key,
        readIndex(name, collection).catch((e) => {
          cache.delete(key);
          throw e;
        }),
      );
    return cache.get(key);
  };
  const books =
    kind === "international" &&
    ["all", "book", "ebook", "records"].includes(scope) &&
    (!options.allowed || options.allowed.has("ebooks"));
  if (kind === "international" && !books && ["book", "ebook"].includes(scope))
    return { rows: [] };
  const onlyBooks =
    books && (["book", "ebook"].includes(scope) || options.allowed?.size === 1);
  const tokens = fold(text).split(" ").filter(Boolean);
  if (!tokens.length) return { rows: [] };
  const alternate = options.lookups?.length
    ? [
        ...new Set(
          options.lookups.map(fold).filter((s) => s && s !== fold(text)),
        ),
      ]
    : [
        aliases.get(fold(text)) ||
          (kind === "international" && fold(translation(text) || "")),
      ].filter(Boolean);
  let index = [],
    partial = false;
  if (!cursor) {
    const keys = onlyBooks ? ["ebooks"] : books ? [kind, "ebooks"] : [kind];
    const loaded = await Promise.allSettled(
      keys.map(async (name) => {
        const value = await load(name);
        return value.blocks
          ? preparedRows(
              value,
              // Family spelling variants and material cues may not be in
              // the block vocabulary. Only open the selected family collections.
              familyCollections ? [""] : tokens,
              alternate,
              familyCollections || options.allowed,
              signal,
              options,
            )
          : value;
      }),
    );
    const valid = loaded
      .filter((r) => r.status === "fulfilled")
      .map((r) => r.value);
    if (!valid.length) throw loaded[0].reason;
    partial = valid.length !== loaded.length;
    index = valid.length === 1 ? valid[0] : valid[0].concat(valid[1]);
  }
  signal.throwIfAborted();
  if (family) {
    const records = [];
    if (!cursor)
      for (const { row } of index) {
        if (familyCollections && !familyCollections.has(row[0])) continue;

        const b = record(kind, row, lang);
        if (familyCollections) {
          b.reference = row[1];
          if (/^[0-9]{4}_census$/.test(row[0])) b.familyKind = "census";
          if (row[0] === "ontariovitalstats") b.summary = "Ontario · أونتاريو";
        } else {
          b.familyKind = "mention";
          if (kind === "british" || row[6] === "file") b.format = "genealogy";
          b.dateRange = b.publisher;
        }
        records.push(b);
      }
    return { ...familyResults(records, text, options, cursor), partial };
  }
  const hits =
    cursor ||
    index.filter(
      ({ row, words }) =>
        (kind !== "international" ||
          (!["report", "newspaper", "magazine"].includes(scope) &&
            !Object.hasOwn(specialties, scope)) ||
          collections[row[0]]?.[2] === scope) &&
        (kind !== "agda" ||
          scope === "all" ||
          scope === "records" ||
          row[6] === scope) &&
        (kind !== "globalDocs" ||
          scope !== "report" ||
          globalRecord(row).format === "report") &&
        (!options.allowed ||
          !["holdings", "international", "globalDocs"].includes(kind) ||
          options.allowed.has(row[0])) &&
        (tokens.every((t) => words.includes(t)) ||
          alternate.some((name) => words.includes(name))) &&
        (scope !== "manuscript" ||
          (kind === "international"
            ? collections[row[0]]?.[2] === "ms" ||
              [
                "nplmedievalmanuscripts",
                "bplscarwm",
                "dharmarthtrustjkcollectionbyegangotri",
                "bplmanuscriptcatalog",
              ].includes(row[0]) ||
              manuscript.test(row[2] + " " + row[6])
            : manuscript.test(row[1] + " " + row[2]))) &&
        (!(
          options.from ||
          options.to ||
          options.language ||
          options.author ||
          options.title ||
          options.publisher
        ) ||
          matches(
            {
              ...record(kind, row, lang),
              dateRange: ["agda", "british"].includes(kind)
                ? row[kind === "british" ? 3 : 4]
                : "",
            },
            options,
          )),
    );
  // Give each selected collection a place on the first page before repeating it.
  if (
    !cursor &&
    (options.allowed?.size > 1 || Object.hasOwn(specialties, scope)) &&
    ["international", "holdings", "globalDocs"].includes(kind)
  ) {
    const counts = new Map();
    const rank = new Map();
    for (const item of hits) {
      const key = item.row[0],
        n = counts.get(key) || 0;
      rank.set(item, n);
      counts.set(key, n + 1);
    }
    hits.sort((a, b) => rank.get(a) - rank.get(b));
  }
  const offset = (page - 1) * 40;
  return {
    rows: hits
      .slice(offset, offset + 40)
      .map(({ row }) => record(kind, row, lang)),
    cursor: hits,
    partial,
    more: hits.length > offset + 40,
  };
}
async function request(kind, path, params, signal) {
  const u = new URL(path, origins[kind]);
  u.search = new URLSearchParams(params);
  const r = await fetch(u, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { Accept: "application/json" },
  });
  if (!r.ok) throw Error(String(r.status));
  return r.json();
}
export async function federatedSearch(engine, text, signal, options) {
  const { scope, page } = options;
  const { kind } = engine;
  if (kind === "community")
    return communitySearch(
      text,
      { ...options, lookups: engine.lookups },
      signal,
    );
  if (kind === "broadcast")
    return broadcastSearch(engine, text, signal, options, fold);
  if (Object.hasOwn(extra, kind))
    return expanded(engine, text, signal, options, fold, aliases, manuscript);
  const lang = /\p{Script=Arabic}/u.test(text) ? "ar" : "en";
  if (localKinds.includes(kind))
    return lookup(kind, text, page, scope, lang, signal, engine.cursor, {
      ...options,
      lookups: engine.lookups || options.lookups,
    });
  if (kind === "gulfText") {
    const result = await request(
      kind,
      "/api/catalogue-archive",
      {
        search: text,
        lang,
        sort: "rank:asc",
        page,
        pageSize: 16,
        status: "published",
      },
      signal,
    );
    const rows = result.data
      .filter(
        (x) => x.isPublished && /^[a-z0-9]+(?:-[a-z0-9]+){3}$/i.test(x.pieceId),
      )
      .map((x) => ({
        title: clean(x.displayTitle),
        author: x.catalogueReference,
        format:
          x.documentType === "photograph" ||
          x.documentType === "audio" ||
          x.documentType === "video"
            ? x.documentType
            : "records",
        category: gulfTypes[x.documentType] || "وثيقة",
        publisher: x.displayDate,
        url: gulfURL(x.pieceId, lang),
        source: federation.agda,
        summary: clean(x.description),
        summaryKind: "description",
        matchedPage: x.foundPages?.firstPageNumber,
      }));
    return { rows, more: page * 16 < result.pagination.total };
  }
  if (kind === "oxford") {
    const data = await request(kind, "/search/", { q: text, page }, signal);
    const rows = (data.totalItems === 0 ? [] : data.member)
      .map((x) => {
        const f = x.displayFields || {};
        return {
          title: f.title?.join(" · ") || x.shelfmark,
          author: f.people?.join("، ") || x.shelfmark,
          language: f.languages?.join("، "),
          category: x.shelfmark,
          publisher: f.dateStatement?.join("، "),
          url: x.id,
          cover: x.thumbnail?.[0]?.id,
          summary: clean(f.snippet?.[0]),
          summaryKind: "extract",
        };
      })
      .filter(
        (x) =>
          x.url?.startsWith(origins.oxford + "/objects/") &&
          (scope !== "manuscript" ||
            manuscript.test(x.category + " " + x.title)),
      );
    return { rows, more: page < data.view?.totalPages };
  }
  if (kind === "cambridge") {
    const data = await request(
      kind,
      "/search/JSON",
      { keyword: text, start: (page - 1) * 20, end: page * 20 },
      signal,
    );
    if (data.info.error) throw Error("search");
    const rows = data.items
      .filter(
        (x) =>
          x.itemType === "bookormanuscript" && !x.item.unreleased && x.item.id,
      )
      .map(({ item: x, startPage, pageThumbnailURL, snippets }) => ({
        title: x.title || x.shelfLocator,
        author: x.shelfLocator,
        category: "مجموعات كامبريدج",
        summary: clean(x.abstractShort),
        summaryKind: "abstract",
        excerpt: clean(snippets?.[0]),
        cover: pageThumbnailURL,
        url:
          origins.cambridge +
          "/view/" +
          encodeURIComponent(x.id) +
          "/" +
          (Number(startPage) || 1),
      }))
      .filter(
        (x) =>
          scope !== "manuscript" || manuscript.test(x.author + " " + x.title),
      );
    return { rows, more: page * 20 < data.info.hits };
  }
  const types = {
    book: "book|book-chapter",
    thesis: "dissertation",
    report: "report",
    journal: "article",
  };
  const language = language2(options.language);
  const data = await request(
    kind,
    "/works",
    {
      search: text,
      filter: [
        "type:" +
          (types[scope] ||
            "book|book-chapter|article|report|dissertation|other"),
        language && "language:" + language,
        options.from &&
          "from_publication_date:" + options.from.padStart(4, "0") + "-01-01",
        options.to &&
          "to_publication_date:" + options.to.padStart(4, "0") + "-12-31",
      ]
        .filter(Boolean)
        .join(","),
      per_page: 20,
      page,
      select:
        "title,type,publication_year,language,authorships,locations,doi,abstract_inverted_index,keywords",
    },
    signal,
  );
  const rows = data.results.flatMap((x) => {
    const locations = x.locations || [];
    const location =
      locations.find(
        (l) =>
          l.landing_page_url?.startsWith("https://") &&
          l.source?.type === "repository",
      ) || locations.find((l) => l.landing_page_url?.startsWith("https://"));
    const url = location?.landing_page_url || x.doi;
    if (!url) return [];
    return [
      {
        title: x.title,
        summary: openAlexAbstract(x),
        summaryKind: "abstract",
        subjects: Array.isArray(x.keywords)
          ? x.keywords.slice(0, 6).map((k) => k?.display_name)
          : [],
        doi: x.doi,
        author: x.authorships
          ?.slice(0, 6)
          .map((a) => a.author.display_name)
          .join("، "),
        publisher: location?.source?.display_name,
        year: x.publication_year,
        language: x.language,
        url,
        category: x.type,
        format:
          {
            book: "book",
            "book-chapter": "book",
            report: "report",
            dissertation: "thesis",
            article: "journal",
          }[x.type] || "research",
      },
    ];
  });
  return { rows, more: page * 20 < Math.min(data.meta.count, 10000) };
}
