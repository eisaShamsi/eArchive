import { archiveLink } from "./reader-links.js";
import { fold } from "./search-intent.js";
import { esc } from "./sources.js";

// Split on word boundaries while retaining punctuation and diacritics in
// the original snippet. Never put raw OCR or query HTML into the DOM.
export function matchingRanges(value, labels, limit = 3000) {
  value = String(value ?? "");
  if (!labels?.length) return [];
  const variants = [...new Set(labels.map(fold))]
    .map((t) => t.split(" ").filter(Boolean))
    .filter((a) => a.length)
    .sort((a, b) => b.length - a.length);
  if (!variants.length) return [];
  // A text preview can span a whole volume. Retain just enough lookahead
  // for the longest name and bound the number of DOM nodes, not the text.
  const tokens = value.matchAll(/[\p{L}\p{N}\p{M}]+/gu);
  const words = [];
  const ranges = [];
  while (ranges.length < limit) {
    while (words.length < variants[0].length) {
      const m = tokens.next().value;
      if (!m) break;
      const v = fold(m[0]);
      if (v) words.push({ v, i: m.index, end: m.index + m[0].length });
    }
    if (!words.length) break;
    const phrase = variants.find((v) => v.every((s, j) => s === words[j]?.v));
    if (!phrase) {
      words.shift();
      continue;
    }
    const start = words[0].i;
    const end = words[phrase.length - 1].end;
    ranges.push({ start, end });
    words.splice(0, phrase.length);
  }
  return ranges;
}
export function markedExcerpt(value, labels) {
  value = String(value ?? "");
  let result = "",
    from = 0;
  for (const { start, end } of matchingRanges(value, labels)) {
    result +=
      esc(value.slice(from, start)) +
      '<mark class="evidenceMark">' +
      esc(value.slice(start, end)) +
      "</mark>";
    from = end;
  }
  return result + esc(value.slice(from));
}
// The question is a plain heading. Only source content receives marks.
export function searchHeading(query) {
  if (!query?.trim()) return "";
  return `<div class="searchScope">
    <span>مجال البحث</span>
    <strong role="heading" aria-level="2" dir="auto">${esc(query)}</strong>
  </div>`;
}
export async function showViewer(button, hit, groups, query) {
  if (!button || button.disabled) return;
  button.disabled = true;
  try {
    const m = await import("./match-viewer.js");
    if (button.isConnected && !button.closest("dialog:not([open])"))
      await m.openPositions(hit, groups, query);
  } catch {
    button.textContent = "تعذّر فتح العارض · أعد المحاولة";
  } finally {
    button.disabled = false;
  }
}
export function attachSourceViewer(dialog, b, preview, query, groups = []) {
  function forMatch(label) {
    // Use only the subject behind this result. A secondary focus or another
    // document's spelling must not become a new mandatory term on this page.
    const group = groups.find((g) =>
      [g.term, ...g.aliases].some((t) => fold(t) === fold(label)),
    );
    return group ? [group] : [{ term: label, aliases: [] }];
  }
  const qa = b.passages;
  if (qa?.length) {
    for (const p of qa) {
      const a = Array.from(dialog.querySelectorAll("li a")).find(
        (el) => el.getAttribute("href") === p.url,
      );
      if (!a || !p.term) continue;
      if (!p.folio && !p.wordMatches?.length) continue;
      const button = document.createElement("button");
      button.textContent = p.folio ? "تأشير المواضع" : "مواضع النص";
      button.type = "button";
      button.onclick = () =>
        showViewer(
          button,
          {
            ...p,
            labels: [p.term],
            volume: { gulf: true, id: b.author, title: b.title },
          },
          forMatch(p.term),
          query,
        );
      a.after(button);
      if (preview && p === qa[0] && p.folio) {
        // Only bundled licensed scans are loaded automatically on the home page.
        const pane = dialog.querySelector(".pageHits");
        fetch("./indices/gulf-layout/manifest.json")
          .then((r) => r.json())
          .then(({ pages }) => {
            if (!pane?.isConnected || !dialog.open) return;
            const src = pages.find((row) => row.url === p.url)?.image;
            if (!src?.startsWith("./indices/gulf-layout/")) return;
            const thumb = document.createElement("button");
            thumb.type = "button";
            thumb.className = "folioPreview";
            thumb.title = "تكبير الصورة وتأشير المواضع";
            const img = document.createElement("img");
            img.alt = "عرض الورقة " + p.folio + " مع مواضع المطابقة";
            img.onerror = () => thumb.remove();
            img.src = src;
            thumb.append(img);
            thumb.onclick = () => button.click();
            pane.prepend(thumb);
          })
          .catch(() => {});
      }
    }
    return;
  }
  if (
    (!b.fullTextQuery && !groups.length) ||
    ["audio", "video", "image"].includes(b.format)
  )
    return;
  const candidates = (b.refs || [])
    .map(([, url]) => ({ url, record: archiveLink(url, b.matchedPage) }))
    .filter(({ record }) => record && !record.printed);
  const choice = candidates.find(({ record }) => record.page) || candidates[0];
  if (!choice) return;
  const {
    url,
    record: { page, id },
  } = choice;
  const btn = document.createElement("button");
  btn.textContent = page
    ? "تأشير المواضع في الصورة " + page
    : "البحث وتأشير المواضع داخل المجلد";
  const matched = b.fullTextQuery ? forMatch(b.fullTextQuery) : groups;
  const hit = {
    page,
    url,
    labels: matched.map((g) => g.term),
    volume: { id, title: b.title },
  };
  btn.type = "button";
  btn.className = "openMarks";
  btn.onclick = () => showViewer(btn, hit, matched, query);
  dialog.querySelector(".info")?.after(btn);
  return { hit, groups: matched };
}
