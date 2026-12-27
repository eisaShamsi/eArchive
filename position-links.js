import { archiveLink } from "./reader-links.js";
import { spellings } from "./ocr-spellings.js";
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
// A lookup can combine a translated subject with a research focus, e.g.
// "History of Muscat". Only drop a known focus alongside a complete subject.
// Prefer the longest name so "New York" can never become just "York".
function matchedSubject(label, [subject, focus]) {
  if (!subject || !focus) return label;
  const key = fold(label);
  const aspects = new Set(
    [focus.term, ...focus.aliases].map(fold).filter(Boolean),
  );
  const names = [subject.term, ...subject.aliases]
    .map((name) => [name, fold(name)])
    .filter(([, word]) => word)
    .sort((a, b) => b[1].length - a[1].length);
  for (const [name, word] of names) {
    if (key === word) return label;
    if (key.startsWith(word + " ") && aspects.has(key.slice(word.length + 1)))
      return name;
    if (key.endsWith(" " + word)) {
      // Accept only the connectors emitted by discovery's translated pairs.
      const prefix = key.slice(0, -word.length - 1);
      if (
        aspects.has(prefix) ||
        aspects.has(
          prefix.replace(
            / (?:of(?: the)?|de(?: la| los| las| l)?|del|du|des|der|von)$/,
            "",
          ),
        )
      )
        return name;
    }
  }
  return label;
}

function pageGroup(label, groups, query) {
  if (/["«»“”]/u.test(query)) return { term: label, aliases: [] };
  const term = matchedSubject(label, groups);
  // Use only the matched label plus the same whole-word spellings the
  // index accepts. Preserve all other words and bound compound alternatives.
  const parts = term.split(/([^\p{L}\p{N}\p{M}]+)/u);
  const forms = [parts];
  for (let i = 0; i < parts.length && forms.length < 64; i += 2) {
    const variants = spellings.get(fold(parts[i]));
    if (!variants) continue;
    for (const form of forms.slice())
      for (const word of variants.slice(1))
        if (forms.length < 64) forms.push(form.with(i, word));
  }
  return { term, aliases: forms.slice(1).map((form) => form.join("")) };
}

// Gulf page postings may verify several spellings even when the excerpt
// contains only the first. Keep those actual words, not inferred variants.
function passageLabels(pages) {
  const names = new Map();
  for (const { term, wordMatches = [] } of pages) {
    for (const name of [term, ...wordMatches.map((m) => m.term)]) {
      if (!name) continue;
      const key = fold(name);
      if (key && !names.has(key)) names.set(key, name);
    }
  }
  return [...names.values()];
}

export function sourceLabels(record, { groups, query, labels }) {
  if (record.passages?.length) {
    const verified = passageLabels(record.passages);
    if (verified.length) return verified;
  }
  if (!record.fullTextQuery) return labels;
  const { term, aliases } = pageGroup(record.fullTextQuery, groups, query);
  return [term, ...aliases];
}

export function attachSourceViewer(dialog, b, preview, query, groups = []) {
  const qa = b.passages;
  if (qa?.length) {
    for (const p of qa) {
      const a = Array.from(dialog.querySelectorAll("li a")).find(
        (el) => el.getAttribute("href") === p.url,
      );
      if (!a || !p.term) continue;
      if (!p.folio && !p.wordMatches?.length) continue;
      const labels = passageLabels([p]);
      const button = document.createElement("button");
      button.textContent = p.folio ? "تأشير المواضع" : "مواضع النص";
      button.type = "button";
      button.onclick = () =>
        showViewer(
          button,
          {
            ...p,
            labels,
            volume: { gulf: true, id: b.author, title: b.title },
          },
          [{ term: p.term, aliases: labels.slice(1) }],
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
  const matched = b.fullTextQuery
    ? [pageGroup(b.fullTextQuery, groups, query)]
    : groups;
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
