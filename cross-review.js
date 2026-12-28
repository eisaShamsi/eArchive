import { supportingGroups, unresolved } from "./historical-comparison.js";
import { claimContext } from "./claim-context.js";
import { reviewSummary } from "./cross-evidence.js";

export const assessments = {
  "": "لم أراجع",
  supports: "يؤيد",
  disputes: "يعارض",
  unclear: "غير حاسم",
};

export const alerts = {
  negated: "نفي محتمل في السياق",
  uncertain: "سؤال أو تحفّظ محتمل",
  missing: "راجع ترتيب الكلمات في الأصل",
};

export function assessContexts(items) {
  for (const item of items) {
    // Inspect actual text, never a machine-generated search label. Preserve
    // the URL of any warning found in an alternate copy.
    for (const record of [item, ...item.copies]) {
      for (const copy of [record, ...(record.otherExcerpts || [])]) {
        if (copy.indexOnly || copy.label === "تطابق في بيانات المرجع") continue;
        const readings = (copy.matchedTerms || [copy.term]).map((term) =>
          claimContext(copy.text, term),
        );
        const context =
          readings.find(
            (r) => r.kind === "negated" || r.kind === "uncertain",
          ) || readings[0];
        if (copy === item) item.sentence = context.sentence;
        if (alerts[context.kind] && !item.warning) {
          item.warning = { ...context, url: copy.url || record.url };
        }
      }
    }
  }
}

export function assessment(stats, choices) {
  const { items } = stats;
  const { yes, no, conflict } = reviewSummary(items, choices);
  const approved = items.filter((i) => choices.get(i.id) === "supports");
  const reviewed = items.filter((i) => choices.get(i.id)).length;
  const disagreements = unresolved(stats.history, choices);
  const credit = supportingGroups(approved, stats.history);
  const pending = items.filter(
    (i) =>
      disagreements.has(i.id) ||
      i.mismatch ||
      (i.warning && !choices.get(i.id)),
  ).length;
  const blocked = Boolean(pending || no);
  // Coverage is a count of available sources, including catalogue leads.
  // Only decisions about deduplicated records can affect reviewed support.
  const coverage = Math.min(4, stats.sources) + Number(stats.excerpts > 0);
  const support =
    credit.providers +
    Number(approved.some((i) => i.weight === 3)) +
    Number(credit.providers >= 2 && credit.count >= 3);
  return {
    yes,
    credit,
    disagreements: disagreements.size,
    no,
    conflict,
    reviewed,
    pending,
    blocked,
    supporting: approved.length,
    unclear: items.filter((i) => choices.get(i.id) === "unclear").length,
    coverage: blocked ? null : coverage,
    support: blocked || !approved.length ? null : support,
  };
}
