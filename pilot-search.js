// Search the first-party, page-level pilot without sending a user query to a
// catalogue. The posting lists contain word presence, not occurrence counts.
import credits from "./pilot-credits.json" with { type: "json" };
import { matches } from "./advanced.js";
import { fold } from "./catalogue-text.js";

export const material = {
  book: "كتاب",
  newspaper: "صحيفة",
  magazine: "مجلة",
  report: "تقرير",
  records: "وثيقة",
  manuscript: "مخطوطة",
};
export function bucket(word, n) {
  let hash = 0;
  for (const c of word) hash = (31 * hash + c.codePointAt(0)) % n;
  return hash;
}
export function decode(list, size) {
  let sum = 0;
  return Uint32Array.from(list, (d, i) => {
    if (!Number.isSafeInteger(d) || d < (i ? 1 : 0) || (sum += d) >= size)
      throw Error("Bad posting");
    return sum;
  });
}
export async function loadPilotFile(name, signal) {
  const res = await fetch("./indices/pilot/" + name, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!res.ok) throw Error("Index unavailable");
  return name.endsWith(".bin")
    ? new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).json()
    : res.json();
}
export function inScope(volume, plan) {
  if (plan.types?.length && !plan.types.includes(volume.type)) return false;
  if (plan.excludeTypes?.includes(volume.type)) return false;
  if (plan.country && plan.country !== volume.country) return false;
  if (plan.language && !matches(volume, { language: plan.language }))
    return false;
  if (plan.within) {
    const key = fold(plan.within);
    if (
      !key ||
      ![volume.title, volume.id, volume.repository].some(
        (s) => s && (" " + fold(s) + " ").includes(" " + key + " "),
      )
    )
      return false;
  }
  if (plan.from || plan.to) {
    const years = String(volume.year)
      .match(/(?<!\d)\d{3,4}(?!\d)/g)
      ?.map(Number);
    if (
      !years?.length ||
      Math.max(...years) < (plan.from || 1) ||
      Math.min(...years) > (plan.to || 9999)
    )
      return false;
  }
  return true;
}
function groupsFor(plan) {
  if (!Array.isArray(plan.groups) || !plan.groups.length)
    throw Error("Empty query");
  return plan.groups.map((group) => {
    const choices = new Map();
    for (const label of [group.term, ...(group.aliases || [])]) {
      const key = fold(label);
      if (key && !choices.has(key))
        choices.set(key, {
          label,
          words: [...new Set(key.split(" "))],
          direct: label === group.term,
        });
    }
    if (!choices.size) throw Error("Empty group");
    return [...choices.values()];
  });
}
// Lists are sorted and unique. Intersect one spelling at a time to prevent
// constructing a phrase from pieces of two different translations.
function both(a, b) {
  const out = [];
  let i = 0,
    j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] < b[j]) i++;
    else if (a[i] > b[j]) j++;
    else {
      out.push(a[i]);
      i++;
      j++;
    }
  }
  return out;
}
export function rankPages(info, pages, groups, terms, plan) {
  const { volumes, avgLength, pages: size } = info;
  if (
    pages.lengths.length !== size ||
    pages.positions.length !== size ||
    !(avgLength > 0)
  )
    throw Error("Bad page index");
  const allowed = volumes.map((v) => inScope(v, plan));
  let matches;
  for (const group of groups) {
    const current = new Map();
    for (const { words, label, direct } of group) {
      const lists = words
        .map((t) => terms.get(t))
        .sort((a, b) => a.length - b.length);
      let ids = lists[0];
      if (!ids.length) continue;
      for (let i = 1; i < lists.length && ids.length; i++)
        ids = both(ids, lists[i]);
      // Binary BM25. The length is the number of distinct words on a page.
      // Average IDF prevents long translated names getting a length bonus.
      const rarity =
        lists.reduce(
          (n, l) =>
            n + Math.log(1 + (size - l.length + 0.5) / (l.length + 0.5)),
          0,
        ) / lists.length;
      const weight = 1 + Math.min(rarity, 9) / 10 + (direct ? 1 : 0);
      for (const id of ids) {
        if (matches && !matches.has(id)) continue;
        if ((current.get(id)?.weight || 0) >= weight) continue;
        current.set(id, { label, weight });
      }
    }
    if (!current.size) return [];
    if (!matches) {
      matches = new Map();
      for (const [id, { label, weight }] of current)
        matches.set(id, { id, labels: [label], score: weight });
    } else {
      for (const [id, hit] of matches) {
        const next = current.get(id);
        if (!next) matches.delete(id);
        else {
          hit.labels.push(next.label);
          hit.score += next.weight;
        }
      }
    }
  }
  const results = [];
  const hits = [...matches.values()].sort((a, b) => a.id - b.id);
  let v = 0;
  for (const hit of hits) {
    while (v + 1 < volumes.length && volumes[v + 1].base <= hit.id) v++;
    if (!allowed[v]) continue;
    const volume = volumes[v],
      pos = pages.positions[hit.id],
      length = pages.lengths[hit.id];
    if (
      hit.id >= volume.base + volume.count ||
      !Number.isSafeInteger(pos) ||
      pos < 0 ||
      !(length > 0)
    )
      throw Error("Invalid page link");
    const title = " " + fold(volume.title) + " ";
    const titleHits = hit.labels.filter((name) =>
      title.includes(" " + fold(name) + " "),
    ).length;
    const k = 1.2,
      b = 0.35;
    hit.score =
      (hit.score * (1 + k)) / (1 + k * (1 - b + (b * length) / avgLength)) +
      titleHits * 0.65;
    hit.page = pos + 1;
    hit.url = volume.url + "/page/n" + pos + "/mode/1up";
    hit.volume = volume;
    results.push(hit);
  }
  return results.sort((a, b) => b.score - a.score || a.id - b.id);
}
export function createPilot(load = loadPilotFile) {
  let info,
    pages,
    languagesLoaded = false;
  const cache = new Map();
  async function manifest(signal) {
    if (info) return info;
    const data = await load("manifest.json", signal);
    if (!data.version || !Number.isSafeInteger(data.shards) || data.shards <= 0)
      throw Error("Bad manifest");
    let n = 0;
    for (const v of data.volumes) {
      if (
        n !== v.base ||
        v.count < 1 ||
        !/^https:\/\/archive\.org\/details\/[\w.%-]+$/.test(v.url)
      )
        throw Error("Invalid volume");
      // Use the catalogue snapshot only for an exact Internet Archive ID.
      // No user query is sent to the catalogue for attribution.
      if (
        v.url === "https://archive.org/details/" + v.id &&
        Object.hasOwn(credits.records, v.id)
      ) {
        const labels = credits.records[v.id];
        if (!v.author && labels.author) v.author = labels.author;
        if (!v.publisher && labels.publisher) v.publisher = labels.publisher;
      }
      n += v.count;
    }
    if (n !== data.pages) throw Error("Incomplete sample");
    signal?.throwIfAborted();
    // A deep link can start a search while the UI is loading the manifest.
    // Keep both callers on the same volumes even if their requests overlap.
    return (info ??= data);
  }
  async function search(plan, signal) {
    const groups = groupsFor(plan);
    const info = await manifest(signal);
    // The source records describe entire volumes. Join by immutable archive
    // identifier once, so lexical results and semantic suggestions agree.
    if (plan.language && !languagesLoaded) {
      const languages = await load("languages.json", signal);
      signal?.throwIfAborted();
      for (const volume of info.volumes) {
        const lang = languages[volume.id];
        if (typeof lang === "string" && lang) volume.language = lang;
      }
      languagesLoaded = true;
    }
    const requests = new Map();
    for (const { words } of groups.flat())
      for (const word of words) {
        const n = bucket(word, info.shards);
        if (!requests.has(n)) requests.set(n, new Set());
        requests.get(n).add(word);
      }
    const queue = [...requests],
      terms = new Map();
    let index = 0;
    async function process() {
      while (index < queue.length) {
        signal?.throwIfAborted();
        const [n, words] = queue[index++];
        const data = cache.get(n) || (await load(n + ".bin", signal));
        signal?.throwIfAborted();
        cache.delete(n);
        if (cache.size >= 32) cache.delete(cache.keys().next().value);
        cache.set(n, data);
        for (const word of words) {
          const list = Object.hasOwn(data, word) ? data[word] : [];
          terms.set(word, decode(list, info.pages));
        }
      }
    }
    const [pageTable] = await Promise.all([
      pages || load("pages.bin", signal),
      ...Array.from({ length: Math.min(6, queue.length) }, process),
    ]);
    signal?.throwIfAborted();
    const result = rankPages(info, pageTable, groups, terms, plan);
    pages = pageTable;
    return result;
  }
  return { manifest, search, positions: () => pages?.positions };
}

export function volumeRows(volumes) {
  return volumes.map(({ volume, pages }) => ({
    title: volume.title,
    author: volume.author,
    publisher: volume.publisher,
    year: volume.year,
    reference: volume.id,
    source: volume.repository,
    language: volume.language,
    url: pages[0].url,
    passages: pages,
  }));
}

export function byVolume(hits) {
  const sets = new Map();
  for (const hit of hits) {
    const id = hit.volume.id;
    if (!sets.has(id)) sets.set(id, { volume: hit.volume, pages: [] });
    sets.get(id).pages.push(hit);
  }
  return [...sets.values()];
}
const clean = (v) =>
  String(v ?? "")
    .replace(/[\x00-\x1f\x7f]+/g, " ")
    .trim();
export function citation(hit) {
  const { volume: v } = hit;
  return (
    [
      v.author,
      v.title,
      v.publisher,
      v.year,
      v.repository,
      v.id,
      hit.folio ? "الورقة " + hit.folio : "",
      (v.gulf && !hit.folio ? "الصفحة " : "الصورة ") + hit.page,
    ]
      .filter(Boolean)
      .map(clean)
      .join("، ") +
    "\n" +
    hit.url
  );
}
export function ris(hit) {
  const { volume: v } = hit;
  const type =
    { book: "BOOK", report: "RPRT", manuscript: "MANSCPT" }[v.type] || "GEN";
  const fields = [
    ["TY", type],
    ["TI", v.title],
    ...(v.author ? v.author.split(" | ").map((name) => ["AU", name]) : []),
    ...(v.publisher
      ? v.publisher.split(" | ").map((name) => ["PB", name])
      : []),
    ["PY", /^\d{4}$/.test(v.year) ? v.year : null],
    ["DB", v.repository],
    ["AN", v.id],
    ["UR", hit.url],
    ["N1", citation(hit).split("\n")[0]],
    ["ER", ""],
  ];
  return (
    fields
      .filter(([, x]) => x != null)
      .map(([key, val]) => key + "  - " + clean(val))
      .join("\r\n") + "\r\n"
  );
}
