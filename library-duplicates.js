import { cleanRecord, canonicalISBN } from "./library-records.js";
import { combineFiles } from "./library-files.js";

const fold = (value) =>
  (value || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
const authorKey = (value) => fold(value).split(" ").sort().join(" ");
function fingerprint(item) {
  const r = item.record;
  return {
    title: fold(r.title),
    author: authorKey(r.author),
    year: fold(r.year),
    doi: r.doi.toLowerCase(),
    isbn: canonicalISBN(r.isbn),
    pmid: r.pmid,
    hashes: [r.fileKey, ...(item.attachments || []).map((f) => f.hash)].filter(
      Boolean,
    ),
  };
}
function evidence(a, b, x = fingerprint(a), y = fingerprint(b)) {
  // A parent identifier may be shared by many pages and chapters.
  const r = a.record,
    s = b.record;
  for (const k of [
    "page",
    "folio",
    "locator",
    "reference",
    "firstPage",
    "lastPage",
    "publicationVolume",
    "issueNumber",
  ]) {
    if ((r[k] || "") !== (s[k] || "")) return "";
  }
  for (const k of ["edition", "translator", "language"]) {
    if (r[k] && s[k] && fold(r[k]) !== fold(s[k])) return "";
  }
  for (const k of ["doi", "pmid", "isbn"]) {
    if (x[k] && y[k] && x[k] !== y[k]) return "";
  }
  if (r.format === "chapter" || s.format === "chapter") {
    if (
      r.format !== s.format ||
      !x.title ||
      x.title !== y.title ||
      x.author !== y.author
    )
      return "";
  }
  if (x.doi && x.doi === y.doi) return "DOI";
  if (x.pmid && x.pmid === y.pmid) return "PMID";
  if (x.isbn && x.isbn === y.isbn) return "ISBN";
  if (x.hashes.some((h) => y.hashes.includes(h))) return "PDF";
  if (
    !x.title ||
    x.title !== y.title ||
    !x.author ||
    x.author !== y.author ||
    !x.year ||
    x.year !== y.year
  )
    return "";
  if (
    r.format !== s.format &&
    ![r.format, s.format].some((v) => ["research", "records"].includes(v))
  )
    return "";
  if (
    r.containerTitle &&
    s.containerTitle &&
    fold(r.containerTitle) !== fold(s.containerTitle)
  )
    return "";
  return "metadata";
}

export function duplicatePairs(items) {
  // Enumerate a bounded set of pairs on demand, never all pairs of all items.
  const buckets = new Map(),
    pairs = [];
  for (const item of items) {
    const fp = fingerprint(item);
    const keys = ["doi", "pmid", "isbn"]
      .filter((k) => fp[k])
      .map((k) => k + ":" + fp[k]);
    for (const h of fp.hashes) keys.push("pdf:" + h);
    if (fp.title && fp.author && fp.year)
      keys.push(JSON.stringify([fp.title, fp.author, fp.year]));
    const compared = new Set();
    for (const key of new Set(keys)) {
      const bucket = buckets.get(key) || [];
      for (const other of bucket) {
        if (compared.has(other.item)) continue;
        compared.add(other.item);
        const reason = evidence(other.item, item, other.fp, fp);
        if (reason) {
          pairs.push({ a: other.item, b: item, reason });
          if (pairs.length === 100) return pairs;
        }
      }
      bucket.push({ item, fp });
      if (bucket.length > 40) bucket.shift();
      buckets.set(key, bucket);
    }
  }
  return pairs;
}

export function mergedItem(primary, secondary) {
  if (!evidence(primary, secondary)) throw Error("conflict");
  const r = primary.record,
    s = secondary.record;
  const data = { ...r };
  for (const [key, value] of Object.entries(s)) {
    if (
      !data[key] &&
      value &&
      !["key", "id", "brief", "citation"].includes(key)
    )
      data[key] = value;
  }
  data.refs = [
    ...new Map([...s.refs, ...r.refs].map((row) => [row[1], row])).values(),
  ];
  data.aliases = [...new Set([...r.aliases, ...s.aliases, s.title])].filter(
    (value) => value !== r.title,
  );
  data.issn = [...new Set([...r.issn, ...s.issn])];
  const record = cleanRecord(data);
  const tags = [
    ...new Map(
      [...primary.tags, ...secondary.tags].map((t) => [
        t.normalize("NFKC").toLowerCase(),
        t,
      ]),
    ).values(),
  ];
  const note = [
    ...new Set([primary.note, secondary.note].filter(Boolean)),
  ].join("\n\n");
  // Refuse a lossy merge, including cases where a second work has many links.
  if (
    !record ||
    note.length > 2000 ||
    tags.length > 20 ||
    data.refs.length > 24 ||
    data.aliases.length > 48 ||
    data.issn.length > 4
  )
    throw Error("mergeLimit");
  const ranks = ["high", "normal", "low"];
  const item = {
    ...primary,
    record,
    tags,
    note,
    priority:
      ranks[
        Math.min(
          ranks.indexOf(primary.priority),
          ranks.indexOf(secondary.priority),
        )
      ],
    folderIds: [...new Set([...primary.folderIds, ...secondary.folderIds])],
    added: Math.min(primary.added, secondary.added),
  };
  const files = combineFiles(primary.attachments, secondary.attachments);
  if (files.length) item.attachments = files;
  return item;
}
