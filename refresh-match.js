// Row numbers are ephemeral. A refreshed project may have a different order,
// different citation IDs and corrected metadata. Keep only opaque comparison
// keys in the exported document, never a copy of the research library.
import { canonicalISBN } from "./library-records.js";

const identifiers = ["doi", "pmid", "isbn"];
const anchors = [...identifiers, "archive", "file", "url"];
const allowed = new Set(["scope", "facts", ...anchors]);
const utf8 = new TextEncoder();

async function digest(name, value) {
  const bytes = utf8.encode(JSON.stringify(["eArchive/1", name, value]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}

const plain = (value) =>
  String(value ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ");
const fold = (value) => plain(value).toLowerCase();
const names = (list) =>
  list?.map(({ literal, family, given }) => [
    fold(literal),
    fold(family),
    fold(given),
  ]) ?? [];

function address(value) {
  if (!value) return "";
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password) return "";
    for (const k of [...u.searchParams.keys()])
      if (/^(?:utm_|fbclid$|gclid$)/i.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    return u.href;
  } catch {
    return "";
  }
}

function localSource(work) {
  // Only keys assigned by cleanRecord for a file, a printed entry or a
  // catalogue record. Do not treat an arbitrary CSL item.id as persistent.
  try {
    const key = JSON.parse(work);
    if (!Array.isArray(key)) return "";
    if (key[0] === "pdf" && /^[a-f0-9]{64}$/.test(key[1])) return key;
    if (key[0] === "printed" && key[1]) return key;
    if (Number.isSafeInteger(key[0])) return key;
  } catch {
    /* No portable identifier. */
  }
  return "";
}

async function identify({ item, work }) {
  const at = item.custom?.eArchive;
  const isbn = canonicalISBN(item.ISBN);
  const facts = [
    fold(item.title),
    names(item.author),
    item.issued ?? null,
    fold(item["container-title"]),
  ];
  const ref = plain(item.archive_location);
  const values = {
    // Never substitute a different scan, edition, translation, article
    // range or course assignment, even if its parent identifier matches.
    scope: [
      item.type,
      fold(item.language),
      fold(item.edition),
      names(item.translator),
      fold(item.volume),
      fold(item.issue),
      fold(item.page).replaceAll("–", "-"),
      ref,
      plain(at?.page),
      plain(at?.folio),
      plain(at?.locator),
      // A chapter normally inherits its parent ISBN. Its own metadata is
      // needed even if the project contains only one chapter of the book.
      item.type === "chapter" ||
      (isbn && item.type !== "book" && !item.DOI && !item.PMID)
        ? facts
        : null,
    ],
    facts,
    doi: fold(item.DOI).replace(
      /^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/,
      "",
    ),
    pmid: fold(item.PMID),
    isbn,
    archive: ref && item.archive && [fold(item.archive), ref],
    url: address(item.URL),
    file: localSource(work),
  };
  return Object.fromEntries(
    await Promise.all(
      Object.entries(values)
        .filter(([, value]) => value)
        .map(async ([name, value]) => [name, await digest(name, value)]),
    ),
  );
}

export async function identifyRows(rows) {
  const out = [];
  // Bound the number of pending crypto jobs when loading a whole project.
  for (let i = 0; i < rows.length; i += 32)
    out.push(...(await Promise.all(rows.slice(i, i + 32).map(identify))));
  return out;
}

export function validateIdentity(value) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Object.hasOwn(value, "scope") &&
    Object.hasOwn(value, "facts") &&
    Object.entries(value).every(
      ([k, v]) =>
        allowed.has(k) &&
        typeof v === "string" &&
        v.length === 64 &&
        /^[a-f0-9]+$/.test(v),
    )
  );
}

function matchOne(saved, current, byKey) {
  const strong = identifiers.filter((k) => saved[k]);
  // Never fall back to a catalogue URL when a previously known identifier
  // disappears. A shared link is only evidence alongside matching metadata.
  const keys = strong.length ? strong : ["archive", "file", "url"];
  const candidates = new Set();
  for (const key of keys)
    for (const i of byKey.get(saved[key]) ?? [])
      if (current[i][key] === saved[key]) candidates.add(i);
  if (!candidates.size) return { status: "missing" };
  let index = -1;
  for (const i of candidates) {
    const other = current[i];
    if (saved.scope !== other.scope) continue;
    if (!strong.length && saved.facts !== other.facts) continue;
    if (
      identifiers.some((k) => saved[k] && other[k] && saved[k] !== other[k]) ||
      (saved.archive && other.archive && saved.archive !== other.archive) ||
      (saved.file && other.file && saved.file !== other.file)
    )
      return { status: "conflict" };
    if (index !== -1) return { status: "ambiguous" };
    index = i;
  }
  return index === -1 ? { status: "conflict" } : { status: "matched", index };
}

export function matchRows(saved, current) {
  if (!saved.every(validateIdentity) || !current.every(validateIdentity))
    throw Error("invalid");
  const byKey = new Map();
  current.forEach((identity, i) => {
    for (const key of anchors) {
      const token = identity[key];
      if (!token) continue;
      if (!byKey.has(token)) byKey.set(token, []);
      byKey.get(token).push(i);
    }
  });
  const matches = saved.map((s) => matchOne(s, current, byKey));
  // Two references may now point at one merged library entry. Require a
  // researcher decision instead of consuming it twice or picking the first.
  const counts = new Map();
  for (const { index } of matches)
    if (index !== undefined) counts.set(index, (counts.get(index) ?? 0) + 1);
  return matches.map((m) =>
    counts.get(m.index) > 1 ? { status: "ambiguous" } : m,
  );
}
