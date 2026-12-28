// A catalogue is a channel, not necessarily the creator of an account.
// This second grouping is used for credit only. Never attribute copying
// to two works merely because the same creator is named on them.
const fold = (v) =>
  String(v || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const missing =
  /^(?:unknown(?: author)?|not available|none|n d|s n|s l|s l s n|anon(?:ymous)?|various(?: authors)?|author unknown|multiple authors|inconnu|anonyme|anonimo|desconocido|unbekannt|غير (?:معروف|محدد|معلوم)|مجهول(?: المولف)?|بدون مولف|مجموعة مولفين|不详|未知|佚名|n a)$/u;
const catalogue =
  /^(?:google books|internet archive|open library|worldcat|crossref|wikidata|datacite|(?:نسخة رقمية )?ارشيف الانترنت|digital copy|digital collections|digitized by .*)$/u;
function nameOf(v) {
  const s = String(v || "").trim();
  // A library authority heading can include a person's life dates. Retain
  // those dates to distinguish namesakes, while rejecting catalogue codes.
  const base = s.replace(
    /[, (]+(?:[1-2]\d{3}\s*[-–]\s*(?:[1-2]\d{3})?)\)?[ .]*$/u,
    "",
  );
  if (!s || s.length > 220 || /(?:https?:|[\p{N}@/])/u.test(base)) return;
  const k = fold(s);
  if (
    missing.test(fold(base)) ||
    catalogue.test(fold(base)) ||
    base.length < 2 ||
    (!/\p{Script=Han}/u.test(k) && k.length < 5) ||
    k.length < 2
  )
    return;
  return { name: s, key: k };
}

function attribution(record) {
  const a = nameOf(record.author);
  if (
    a &&
    a.key !== fold(record.repository) &&
    a.key !== fold(record.reference)
  )
    return { ...a, role: "creator" };
  const pub = nameOf(record.publisher);
  // Some adapters store a repository credit in the publisher column.
  if (
    !pub ||
    record.origin === "bl.uk" ||
    record.origin === "agda.ae" ||
    [record.source, record.repository].some((v) => fold(v) === pub.key)
  )
    return;
  return { ...pub, role: "publisher" };
}

export function originReview(items, groups) {
  const parents = new Map(items.map((i) => [i.id, i.id]));
  function root(x) {
    while (x !== parents.get(x)) {
      parents.set(x, parents.get(parents.get(x)));
      x = parents.get(x);
    }
    return x;
  }
  function join(a, b) {
    parents.set(root(a), root(b));
  }
  for (const g of groups) for (const id of g.ids) join(g.ids[0], id);
  const labels = new Map(),
    byName = new Map();
  for (const item of items) {
    const found = attribution(item);
    if (found) labels.set(item.id, found);
    for (const row of [item, ...(item.copies || [])]) {
      const label = attribution(row);
      if (!label) continue;
      const { key } = label;
      if (!byName.has(key)) byName.set(key, new Set());
      const ids = byName.get(key);
      if (ids.size) join(ids.values().next().value, item.id);
      ids.add(item.id);
    }
  }
  const creditById = new Map(items.map(({ id }) => [id, root(id)]));
  // Show a reproducible shortlist, one attributed witness per channel
  // and per possible origin, favouring actual passages over metadata.
  const shared = new Set();
  for (const ids of byName.values())
    if (ids.size > 1) for (const id of ids) shared.add(id);
  const ordered = items
    .filter((i) => labels.has(i.id) && i.weight === 3 && !i.indexOnly)
    .sort(
      (a, b) =>
        Number(shared.has(a.id)) - Number(shared.has(b.id)) ||
        a.id.localeCompare(b.id),
    );
  const { selected } = independentSelection(ordered, (item) => root(item.id));
  return {
    creditById,
    labels,
    shared,
    selected,
    unknown: items.length - labels.size,
  };
}

// Pair different origins with different publication channels. A greedy
// choice can discard a viable pair when a creator appears on two sites.
export function independentSelection(items, groupFor, limit = Infinity) {
  const candidates = new Map();
  for (const item of items) {
    if (!item.origin) continue;
    const group = groupFor(item);
    if (!candidates.has(group)) candidates.set(group, new Map());
    const providers = candidates.get(group);
    if (!providers.has(item.origin)) providers.set(item.origin, item.id);
  }
  const assigned = new Map();
  function assign(group, visited) {
    for (const provider of candidates.get(group).keys()) {
      if (visited.has(provider)) continue;
      visited.add(provider);
      if (!assigned.has(provider) || assign(assigned.get(provider), visited)) {
        assigned.set(provider, group);
        return true;
      }
    }
    return false;
  }
  for (const group of candidates.keys()) {
    assign(group, new Set());
    if (assigned.size === limit) break;
  }
  return {
    count: candidates.size,
    selected: new Set(
      [...assigned].map(([provider, group]) =>
        candidates.get(group).get(provider),
      ),
    ),
  };
}
