import { inScope } from "./pilot-search.js";
import { indexedPages, maxPageMatches } from "./gulf-pages.js";

// Several topic groups may resolve to the same spelling on one page.
// Deduplicate overlapping aliases but retain distinct phrase lengths.
function mergeOffsets(previous, passage) {
  if (!passage.wordMatches && !previous?.wordMatches) return {};
  const seen = new Map();
  for (const match of [
    ...(previous?.wordMatches || []),
    ...(passage.wordMatches || []),
  ])
    seen.set(match.start + ":" + match.end, match);
  return {
    wordMatches: [...seen.values()]
      .sort((a, b) => a.start - b.start || a.end - b.end)
      .slice(0, maxPageMatches),
    wordMatchesTruncated: Boolean(
      previous?.wordMatchesTruncated ||
      passage.wordMatchesTruncated ||
      seen.size > maxPageMatches,
    ),
  };
}

// Keep the positional supplement separate from the image-level test corpus.
// With multiple concepts, require that every group has a hit on the same folio.
export async function gulfSupplement(
  plan,
  signal,
  providers = ["agda", "qdl"],
) {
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
        providers,
        [group.term, ...group.aliases],
        { from: plan.from, to: plan.to, language: plan.language },
        signal,
        true,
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
          language: file.language,
          type: "records",
        };
        if (plan.within && !inScope(v, { within: plan.within })) continue;
        matches.set(id, {
          ...p,
          ...mergeOffsets(kept?.get(id), p),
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
