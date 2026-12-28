// Extracted statements are leads for comparison, never automatic votes.
import { eventYears } from "./event-years.js";
import { distanceFacts } from "./evidence-distance.js";
import { sourceLineage } from "./source-lineage.js";
import { claimContext } from "./claim-context.js";

const key = (value) =>
  String(value)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const subjectKey = (term) => key(term).replace(/^ال بو (\S+)/u, "ال بو$1");

// Preserve the cited wording, including uncertainty. Do not construct a
// family tree from personal names, patronymics or mere co-occurrence.
function branchMentions(text, term) {
  const subject = key(term);
  if (!/^[\p{Script=Arabic} ]{3,90}$/u.test(subject)) return [];
  const found = [];
  for (const part of text.split(/(?<=[\n.؛!?؟。])/u)) {
    const raw = part.trim();
    if (!raw || raw.length > 360) continue;
    const words = " " + key(raw) + " ";
    const at = words.indexOf(" " + subject + " ");
    if (at < 0) continue;
    const left = words.slice(0, at).trim();
    const right = words.slice(at + subject.length + 2);
    const phrase = /(?:^| )بطن$/.test(left)
      ? /^من (.+)/u
      : /^(?:(?:هو |هي )?(?:احد بطون |بطن من (?:بطون )?|فرع من (?:فروع )?))(.+)/u;
    const parent = phrase.exec(right)?.[1]?.trim();
    if (
      !parent ||
      !/^(?:ال[\p{Script=Arabic}]{3,}|(?:ال|بني|بنو) [\p{Script=Arabic}]{2,})(?: |$)/u.test(
        parent,
      )
    )
      continue;
    const context = claimContext(raw, term);
    const qualified =
      /[?؟]$/u.test(raw) || /(?:ربما|يقال|لم يثبت|من المحتمل)\s*،/u.test(raw);
    found.push({
      event: "branch",
      sentence: raw,
      polarity: qualified
        ? "uncertain"
        : context.kind === "literal"
          ? "stated"
          : context.kind === "negated"
            ? "negated"
            : "uncertain",
    });
  }
  return found;
}

function compareKey(f, term) {
  const subject = subjectKey(term);
  if (f.event === "distance")
    return JSON.stringify([
      subject,
      "distance",
      f.unit,
      f.direction,
      key(f.landmark),
    ]);
  return JSON.stringify([subject, f.event, f.calendar]);
}

// Do not compare a denial with an unrelated year. Multiple positive dates
// for an opening or foundation may describe successive historical phases.
function conflictingWitnesses(facts) {
  const value = (f) => (f.event === "distance" ? f.value : f.year);
  const relevant = facts.filter(
    (f) => f.event !== "branch" && f.polarity !== "uncertain",
  );
  const values = (polarity) =>
    new Set(relevant.filter((f) => f.polarity === polarity).map(value));
  const stated = values("stated"),
    denied = values("negated");
  return new Set(
    relevant
      .filter((f) =>
        f.polarity === "stated"
          ? stated.size > 1 || denied.has(value(f))
          : stated.has(value(f)),
      )
      .map((f) => f.id),
  );
}

export function historicalComparison(items) {
  const { groups, chronology } = sourceLineage(items);
  const groupById = new Map();
  for (const group of groups)
    for (const id of group.ids) groupById.set(id, group);
  const dates = new Map(chronology.map((d) => [d.id, d]));
  const byFact = new Map();
  for (const item of items) {
    const seen = new Set();
    for (const record of [item, ...item.copies]) {
      for (const part of [record, ...(record.otherExcerpts || [])]) {
        if (part.weight !== 3 || part.indexOnly || !part.text || !part.term)
          continue;
        const { text, term } = part;
        const input = [
          ...eventYears(text, term),
          ...distanceFacts(text, term).map((f) => ({
            ...f,
            event: "distance",
          })),
          ...branchMentions(text, term),
        ];
        for (const fact of input) {
          const url = part.url || record.url;
          const id = compareKey(fact, term);
          const dedup = JSON.stringify([
            id,
            url,
            fact.sentence,
            fact.year,
            fact.value,
            fact.polarity,
          ]);
          if (seen.has(dedup)) continue;
          seen.add(dedup);
          if (!byFact.has(id))
            byFact.set(id, { event: fact.event, term, facts: [] });
          byFact.get(id).facts.push({
            ...fact,
            term,
            id: item.id,
            url,
            page: part.page,
            source: record.reference || record.author || record.title,
            title: record.title,
            provider: record.source,
          });
        }
      }
    }
  }
  const conflicts = new Set();
  const findings = [...byFact.values()]
    .map((entry) => {
      const { facts } = entry;
      const ids = new Set(facts.map((f) => f.id));
      const distinct = new Set([...ids].map((id) => groupById.get(id) || id))
        .size;
      const disputed = conflictingWitnesses(facts);
      const differs = disputed.size > 0;
      for (const id of disputed) conflicts.add(id);
      const repeated =
        entry.event !== "branch" &&
        new Set(facts.filter((f) => f.polarity === "stated").map((f) => f.id))
          .size > 1;
      return { ...entry, references: ids.size, distinct, differs, repeated };
    })
    .sort(
      (a, b) =>
        Number(b.differs) - Number(a.differs) ||
        b.references - a.references ||
        b.facts.length - a.facts.length,
    );
  return { groups, groupById, chronology, dates, findings, conflicts };
}

export function unresolved(history, choices) {
  const ids = new Set();
  for (const entry of history?.findings || []) {
    if (!entry.differs) continue;
    const active = entry.facts.filter((f) => choices.get(f.id) !== "unclear");
    for (const id of conflictingWitnesses(active)) ids.add(id);
  }
  return ids;
}

// Credit at most one provider per possible common origin. Pick a maximum
// matching up to the three-provider cap, independent of display order.
export function supportingGroups(approved, history) {
  const candidates = new Map();
  for (const item of approved) {
    const group = history?.groupById.get(item.id) || item.id;
    if (!candidates.has(group)) candidates.set(group, new Set());
    candidates.get(group).add(item.origin);
  }
  const selected = new Map();
  function assign(group, visited) {
    for (const provider of candidates.get(group)) {
      if (visited.has(provider)) continue;
      visited.add(provider);
      if (!selected.has(provider) || assign(selected.get(provider), visited)) {
        selected.set(provider, group);
        return true;
      }
    }
    return false;
  }
  for (const group of candidates.keys()) {
    assign(group, new Set());
    if (selected.size === 3) break;
  }
  return { count: candidates.size, providers: selected.size };
}
