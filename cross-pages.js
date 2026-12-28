// The expanded check reads the site's page indexes, never a remote catalogue.
// Page postings are leads. Only a genuine passage can supply a quotation.
import { createPilot, byVolume, volumeRows } from "./pilot-search.js";
import { gulfSupplement } from "./pilot-gulf.js";
import { indexedPages } from "./gulf-pages.js";
import { fold } from "./catalogue-text.js";

const pilot = createPilot();

export async function pageWitnesses(terms, providers, signal, pair) {
  const names = [...new Set(terms.filter((t) => fold(t).length >= 2))];
  if (!names.length) return { rows: [], partial: false };
  // Bound downloads for long bibliographic titles or large sets of aliases.
  const paired = pair?.length === 2;
  const groups = paired ? pair : [{ term: names[0], aliases: names.slice(1) }];
  const selected = groups.map((g) => ({ term: g.term, aliases: [] }));
  // Reserve both literal topics before considering translations, alternating
  // between them so the topic with more aliases never crowds out the other.
  const size = (t) => fold(t).split(" ").length;
  let omitted = false;
  const reserved = groups.reduce((n, g) => n + size(g.term), 0);
  let remaining = 16 - reserved;
  for (
    let i = 0;
    i < Math.max(...groups.map((g) => g.aliases?.length || 0));
    i++
  ) {
    groups.forEach((g, k) => {
      const alias = g.aliases?.[i];
      if (!alias) return;
      if (size(alias) > remaining) omitted = true;
      else {
        selected[k].aliases.push(alias);
        remaining -= size(alias);
      }
    });
  }
  const tasks = [];
  const gulf = providers.filter((p) => p === "agda" || p === "qdl");
  if (gulf.length)
    tasks.push(
      paired
        ? gulfSupplement({ groups, supplement: true }, signal, gulf).then(
            ({ hits, partial }) => ({
              rows: volumeRows(byVolume(hits)),
              partial,
            }),
          )
        : indexedPages(gulf, names, {}, signal).then(({ items, note }) => ({
            rows: items,
            partial: note?.includes("تعذّر"),
          })),
    );
  if (providers.includes("archive") && reserved <= 16) {
    const plan = {
      groups: selected,
    };
    tasks.push(
      pilot.search(plan, signal).then((hits) => ({
        rows: volumeRows(byVolume(hits)),
        partial: omitted,
      })),
    );
  }
  const output = await Promise.allSettled(tasks);
  signal.throwIfAborted();
  if (!output.some((r) => r.status === "fulfilled"))
    throw Error("No page index available for this query");
  return {
    rows: output
      .flatMap((r) => r.value?.rows || [])
      .map((row) => ({ ...row, fromPageCheck: true })),
    partial:
      output.some((r) => r.status === "rejected" || r.value.partial) ||
      (providers.includes("archive") && reserved > 16),
  };
}
