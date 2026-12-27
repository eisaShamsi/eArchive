// One match can have several visible regions. Only the combined extent
// may be used to center the page, never to paint over intervening text.
import { loadBook } from "./page-layout.js";

const loaded = new WeakMap();
export async function layoutFor(volume, signal) {
  signal.throwIfAborted();
  if (loaded.has(volume)) return loaded.get(volume);
  let book = await loadBook(volume, signal);
  if (!book.pages.length && !volume.gulf) {
    const { liveLayout } = await import("./on-demand-layout.js");
    book = (await liveLayout(volume, signal)) || book;
  }
  signal.throwIfAborted();
  if (book.pages.length && !book.partial) loaded.set(volume, book);
  return book;
}
export function aligned(image, page) {
  return (
    image.naturalWidth > 0 &&
    image.naturalHeight > 0 &&
    Math.abs(
      (image.naturalWidth * page.h) / (image.naturalHeight * page.w) - 1,
    ) <= 0.012
  );
}
export function region(ink, page, rect, kind, margin = 0) {
  const el = document.createElement("span");
  el.className = kind;
  const x = Math.max(0, rect.x - margin);
  const y = Math.max(0, rect.y - margin);
  el.style.left = (100 * x) / page.w + "%";
  el.style.top = (100 * y) / page.h + "%";
  el.style.width =
    (100 * (Math.min(page.w, rect.x + rect.width + margin) - x)) / page.w + "%";
  el.style.height =
    (100 * (Math.min(page.h, rect.y + rect.height + margin) - y)) / page.h +
    "%";
  ink.append(el);
}
export function paintMatch(ink, hit, active) {
  const kind =
    "pvMark" + (active ? " pvCurrent" : "") + (hit.split ? " pvFragment" : "");
  for (const rect of hit.boxes || [hit.box])
    region(ink, hit.page, rect, kind, active ? 3 : 2);
}
