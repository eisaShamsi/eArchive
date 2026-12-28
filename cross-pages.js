// The expanded check reads the site's page indexes, never a remote catalogue.
// Page postings are leads. Only a genuine passage can supply a quotation.
import { createPilot, byVolume, volumeRows } from "./pilot-search.js";
import { indexedPages } from "./gulf-pages.js";
import { fold } from "./catalogue-text.js";

const pilot = createPilot();

export async function pageWitnesses(terms, providers, signal) {
  const names = [...new Set(terms.filter((t) => fold(t).length >= 2))];
  if (!names.length) return { rows: [], partial: false };
  // Bound downloads for long bibliographic titles or large sets of aliases.
  const selected = [];
  let budget = 16;
  for (const name of names) {
    const length = fold(name).split(" ").length;
    if (length > budget) continue;
    budget -= length;
    selected.push(name);
  }
  const tasks = [];
  const gulf = providers.filter((p) => p === "agda" || p === "qdl");
  if (gulf.length)
    tasks.push(
      indexedPages(gulf, names, {}, signal).then(({ items, note }) => ({
        rows: items,
        partial: note?.includes("تعذّر"),
      })),
    );
  if (
    providers.includes("archive") &&
    selected.length &&
    selected[0] === names[0]
  ) {
    const plan = {
      groups: [{ term: selected[0], aliases: selected.slice(1) }],
    };
    tasks.push(
      pilot.search(plan, signal).then((hits) => ({
        rows: volumeRows(byVolume(hits)),
        partial: selected.length < names.length,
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
      (providers.includes("archive") && selected[0] !== names[0]),
  };
}
