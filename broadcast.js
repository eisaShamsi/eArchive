import snapshot from "./broadcasts.json" with { type: "json" };
import { matches } from "./advanced.js";
const publishers = {
  plusAE: [
    "دبي بلس · مؤسسة دبي للإعلام",
    "https://www.dubaiplus.net/",
    "مسلسلات وأفلام من فهرس دبي بلس، أوان سابقًا.",
  ],
  shahid: [
    "شاهد · MBC",
    "https://shahid.mbc.net/",
    "عناوين الحلقات العربية المنشورة في خرائط موقع شاهد.",
  ],
  feedAE: ["دبي آي 103.8 · Dubai Eye", "https://www.dubaieye1038.com/"],
  feedGB: [
    "إذاعة بي بي سي العالمية · BBC World Service",
    "https://www.bbc.co.uk/worldserviceradio",
  ],
  feedAU: ["إذاعة ABC أستراليا", "https://www.abc.net.au/listen/"],
  feedUS: ["الإذاعة العامة الأمريكية · NPR", "https://www.npr.org/"],
};
const ar = new Intl.DisplayNames(["ar"], { type: "region" });
const station = (k) => k.startsWith("tv") || k.startsWith("fm");
const radio = (k) => k.startsWith("feed") || k.startsWith("fm");
const labels = {
  series: "مسلسل تلفزيوني",
  movie: "فيلم",
  episode: "حلقة تلفزيونية",
  podcast: "حلقة إذاعية",
  station: "موقع محطة",
  directory: "بطاقة محطة إذاعية",
  reference: "مرجع تعريفي بالمحطة",
};
export const broadcastGroups = new Map(
  Object.keys(snapshot.counts).map((id) => {
    const code = id === "shahid" ? "" : id.slice(-2);
    const place = code ? ar.of(code) : "العالم العربي";
    const [name, url, description] = publishers[id] || [
      (radio(id) ? "محطات الإذاعة" : "قنوات التلفزيون") + " · " + place,
      radio(id)
        ? "https://www.radio-browser.info/"
        : "https://github.com/iptv-org/database",
    ];
    const info =
      description ||
      (station(id)
        ? (radio(id)
            ? "دليل المحطات عبر Radio Browser ومراجع محلية"
            : "دليل القنوات عبر IPTV-org ومراجع محلية") +
          " · لا يشمل جميع برامج المحطات."
        : "حلقات من خلاصات البرامج الإذاعية المنشورة.");
    return [id, { name, code, place, url, info, kinds: ["broadcast"] }];
  }),
);
export function broadcastLink(id, q = "") {
  const group = broadcastGroups.get(id);
  return (
    "./search.html?" +
    new URLSearchParams({
      archives: id,
      scope: radio(id) ? "radio" : "television",
      q: q || group.name,
    })
  );
}
export function broadcastSupports(id, scope) {
  return (
    scope === "all" ||
    scope === "records" ||
    (radio(id)
      ? scope === "radio" || (scope === "audio" && !station(id))
      : scope === "television" || (scope === "video" && !station(id)))
  );
}
const base =
  "https://raw.githubusercontent.com/eisaShamsi/eArchive/catalogues/broadcasts/";
let meta;
export async function broadcastMeta() {
  if (!navigator.onLine) return snapshot;
  return (meta ??= fetch(base + "broadcasts.json", {
    signal: AbortSignal.timeout(2200),
  })
    .then((r) => r.json())
    .then((x) => (x.updated > snapshot.updated && x.counts ? x : snapshot))
    .catch(() => snapshot));
}
const cache = new Map();
async function load(name, fold) {
  const info = await broadcastMeta();
  const get = async (url) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(6500) });
    if (!response.ok) throw Error("broadcast index");
    const rows = await new Response(
      response.body.pipeThrough(new DecompressionStream("gzip")),
    ).json();
    if (!Array.isArray(rows) || !rows.length) throw Error("broadcast data");
    return rows.map((row) => [row, fold(row[1] + " " + row[2])]);
  };
  if (info !== snapshot)
    try {
      return await get(base + name + ".bin");
    } catch {}
  return get("./indices/" + name + ".bin");
}
function record([id, title, alternate, url, year, type]) {
  const group = broadcastGroups.get(id);
  return {
    title,
    alternate,
    url,
    year,
    source: group.name,
    author: group.name,
    format: radio(id) ? "radio" : "television",
    category: labels[type],
    summaryKind: "notice",
    summary: [
      alternate,
      station(id)
        ? "بيانات المحطة فقط. لا يضمن الرابط توفر بث أو أرشيف للبرامج."
        : "الرابط إلى صفحة المادة. قد يتطلب التشغيل اشتراكًا أو يختلف حسب المنطقة.",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
const bucket = (id) =>
  station(id) ? "stations" : id === "shahid" ? "shahid" : "programmes";
export function broadcastRequests(engine, scope, allowed) {
  const labels = {
    programmes: "دبي بلس وخلاصات الإذاعة",
    stations: "دليل المحطات",
    shahid: "حلقات شاهد",
  };
  return Object.entries(labels)
    .filter(([name]) =>
      [...broadcastGroups.keys()].some(
        (id) =>
          bucket(id) === name &&
          (!allowed || allowed.has(id)) &&
          broadcastSupports(id, scope),
      ),
    )
    .map(([name, label]) => ({
      ...engine,
      bucket: name,
      name: engine.name + " · " + label,
      page: 1,
    }));
}
export async function broadcastSearch(engine, text, signal, options, fold) {
  const { allowed, scope, page } = options;
  let hits = engine.cursor;
  if (!hits) {
    const groups = new Map();
    for (const [id, group] of broadcastGroups) {
      if (
        (!engine.bucket || bucket(id) === engine.bucket) &&
        (!allowed || allowed.has(id)) &&
        broadcastSupports(id, scope)
      )
        groups.set(
          id,
          fold(
            group.name +
              " " +
              group.place +
              " " +
              (radio(id) ? "راديو إذاعة إذاعي" : "قناة تلفزيون تلفزيوني"),
          ),
        );
    }
    const tokens = fold(text).split(" ").filter(Boolean);
    if (!tokens.length) return { rows: [] };
    const names = new Set([...groups.keys()].map(bucket));
    const result = await Promise.all(
      [...names].map((name) => {
        if (!cache.has(name))
          cache.set(
            name,
            load(name, fold).catch((e) => {
              cache.delete(name);
              throw e;
            }),
          );
        return cache.get(name);
      }),
    );
    const exact = [],
      other = [],
      bySource = [];
    const categories = Object.fromEntries(
      Object.entries(labels).map(([k, v]) => [k, fold(v)]),
    );
    const query = fold(text);
    const constrained =
      options.from ||
      options.to ||
      options.language ||
      options.title ||
      options.publisher ||
      options.author;
    for (const rows of result)
      for (const [row, words] of rows) {
        const id = row[0];
        if (!groups.has(id)) continue;
        if (
          !tokens.every(
            (t) =>
              words.includes(t) ||
              groups.get(id).includes(t) ||
              categories[row[5]]?.includes(t),
          )
        )
          continue;
        if (constrained && !matches(record(row), options)) continue;
        if (fold(row[1]) === query) exact.push(row);
        else if (tokens.some((t) => words.includes(t))) other.push(row);
        else bySource.push(row);
      }
    signal.throwIfAborted();
    hits = exact.concat(other, bySource);
  }
  const offset = (page - 1) * 40;
  return {
    rows: hits.slice(offset, offset + 40).map(record),
    more: hits.length > offset + 40,
    cursor: hits,
  };
}
