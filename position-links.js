import { archiveLink } from "./reader-links.js";
import { spellings } from "./ocr-spellings.js";
import { fold } from "./search-intent.js";
import { esc } from "./sources.js";

// Keep source UTF-16 offsets even when folding a letter changes its length.
// An OCR document may contain thousands of pages. Compile the aliases once
// and keep at most a phrase's lookahead while reading each page separately.
export function rangeMatcher(labels, mode = "auto") {
  const glyph = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
  const splitGlyphs = labels?.some((label) => glyph.test(label));
  const tokens = splitGlyphs
    ? /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]\p{M}*|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}\p{M}])+/gu
    : /[\p{L}\p{N}\p{M}]+/gu;
  const root = new Map();
  for (const label of labels || []) {
    let branch = root;
    for (const [token] of fold(label).matchAll(tokens)) {
      if (!branch.has(token)) branch.set(token, new Map());
      branch = branch.get(token);
    }
    if (branch !== root) branch.set(null, true);
  }
  return function* matches(value) {
    if (!root.size) return;
    const source = String(value ?? "");
    const input = source.matchAll(tokens);
    const words = [];
    let previous;
    function wordAt(i) {
      while (i >= words.length) {
        const token = input.next().value;
        if (!token) return;
        const v = /^[a-zA-Z0-9]+$/u.test(token[0])
          ? token[0].toLowerCase()
          : fold(token[0]);
        if (!v) continue;
        const start = token.index,
          end = start + token[0].length;
        const gap = previous == null ? "" : source.slice(previous, start);
        previous = end;
        words.push({
          v,
          start,
          end,
          // One printed line break is legitimate. Never span a paragraph,
          // column separator, page break, or long gap of unreadable data.
          boundary:
            gap.length > 32 ||
            /\f|\u2029|\n[^\S\n]*\n/u.test(gap) ||
            (splitGlyphs && glyph.test(v) && /[，。！？]/u.test(gap)),
          join:
            /^(?:\u00ad|[-‐]\s*\n)\s*$/u.test(gap) &&
            /^\p{Script=Latin}/u.test(v),
        });
      }
      return words[i];
    }
    while (wordAt(0)) {
      const first = words[0];
      let best;
      function attempt(firstWord, start, requirePhrase = false) {
        let branch = root;
        for (let j = 0; branch; j++) {
          const next = wordAt(j);
          if (!next || (j && next.boundary)) break;
          const word = j === 0 ? firstWord : next.v;
          let child = branch.get(word);
          // When OCR splits a word over lines, recover only a complete
          // requested form. Preserve the hyphen and newline on the page.
          if (/\p{Script=Latin}$/u.test(word)) {
            const rest = wordAt(j + 1);
            if (rest?.join && !rest.boundary) {
              const joined = branch.get(word + rest.v);
              if (joined) {
                child = joined;
                j++;
              }
            }
          }
          if (!child) break;
          if (
            child.has(null) &&
            (!requirePhrase || j > 0) &&
            (!best || j + 1 > best.count)
          )
            best = { start, end: words[j].end, count: j + 1 };
          if (child.size === 1 && child.has(null)) break;
          branch = child;
        }
      }
      attempt(first.v, first.start);
      // Arabic conjunctions and prepositions attach to the first word.
      // Keep a two-letter stem (e.g. آل) only with its following name.
      if (mode !== "phrase" && /^[وفبل](?:[ء-ي]{4,}|ال)$/u.test(first.v)) {
        const raw = source.slice(first.start, first.end);
        const prefix = raw.match(/^[وفبل][\p{M}ـ]*/u)?.[0];
        if (prefix)
          attempt(
            first.v.slice(1),
            first.start + prefix.length,
            first.v.length === 3,
          );
        if (/^لل[ء-ي]{3}/u.test(first.v))
          attempt("ا" + first.v.slice(1), first.start);
      }
      if (!best) {
        words.shift();
        continue;
      }
      yield { start: best.start, end: best.end };
      words.splice(0, best.count);
    }
  };
}

export function matchingRanges(value, labels, limit = 3000) {
  const ranges = [];
  if (limit > 0)
    for (const range of rangeMatcher(labels)(value)) {
      ranges.push(range);
      if (ranges.length >= limit) break;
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

// A supplied modifier such as "history of" can be dropped. Both sides
// of an explicit comparison or relationship remain real research topics.
// Recover only the pair actually used for the posting, without guessing
// where two labels in a compound phrase begin or end.
function pageGroups(label, groups, query) {
  if (groups?.[1]?.paired) {
    const [left, right] = groups;
    const key = fold(label);
    for (const a of [left.term, ...left.aliases])
      for (const b of [right.term, ...right.aliases])
        if (key === fold(a + " " + b))
          return [a, b].map((name) => pageGroup(name, [], query));
  }
  return [pageGroup(label, groups, query)];
}

export function sourceLabels(record, { groups, query, labels }) {
  if (record.passages?.length) {
    const verified = passageLabels(record.passages);
    if (verified.length) return verified;
  }
  if (!record.fullTextQuery) return labels;
  return pageGroups(record.fullTextQuery, groups, query).flatMap((g) => [
    g.term,
    ...g.aliases,
  ]);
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
    ? pageGroups(b.fullTextQuery, groups, query)
    : groups;
  const hit = {
    page,
    url,
    labels: matched.map((g) => g.term),
    quoted: /["«»“”]/u.test(query),
    volume: { id, title: b.title },
  };
  btn.type = "button";
  btn.className = "openMarks";
  btn.onclick = () => showViewer(btn, hit, matched, query);
  dialog.querySelector(".info")?.after(btn);
  return { hit, groups: matched };
}
