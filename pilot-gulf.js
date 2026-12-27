import { inScope } from "./pilot-search.js";
import { indexedPages } from "./gulf-pages.js";

// Keep the positional supplement separate from the image-level test corpus.
// With multiple concepts, require that every group has a hit on the same folio.
export async function gulfSupplement(plan, signal) {
  if (
    plan.country ||
    !plan.supplement ||
    plan.excludeTypes?.includes("records") ||
    (plan.types?.length && !plan.types.includes("records"))
  )
    return { hits: [] };
  const groups = await Promise.all(
    plan.groups.map((group) =>
      indexedPages(
        ["agda", "qdl"],
        [group.term, ...group.aliases],
        { from: plan.from, to: plan.to },
        signal,
      ),
    ),
  );
  let kept;
  for (const result of groups) {
    const matches = new Map();
    for (const file of result.items) {
      for (const p of file.passages) {
        const id = file.author + ":" + p.page;
        if (kept && !kept.has(id)) continue;
        const v = {
          gulf: true,
          id: file.author,
          repository: file.publisher,
          title: file.title,
          year: file.dateRange,
          type: "records",
        };
        if (plan.within && !inScope(v, { within: plan.within })) continue;
        matches.set(id, {
          ...p,
          volume: v,
          labels: [...(kept?.get(id)?.labels || []), p.term],
        });
      }
    }
    kept = matches;
  }
  return {
    hits: [...kept.values()],
    partial: groups.some((g) => g.note?.includes("تعذّر")),
  };
}
