import { fold } from "./search-intent.js";
import { esc } from "./sources.js";

// Split on word boundaries while retaining punctuation and diacritics in
// the original snippet. Never put raw OCR or query HTML into the DOM.
export function markedExcerpt(value, labels) {
  const words = Array.from(value.matchAll(/[\p{L}\p{N}\p{M}]+/gu)).map((m) => ({
    v: fold(m[0]),
    i: m.index,
    end: m.index + m[0].length,
  }));
  const variants = labels
    .map((t) => fold(t).split(" ").filter(Boolean))
    .filter((a) => a.length)
    .sort((a, b) => b.length - a.length);
  let result = "",
    from = 0;
  for (let i = 0; i < words.length; i++) {
    const phrase = variants.find((v) =>
      v.every((s, j) => s === words[i + j]?.v),
    );
    if (!phrase) continue;
    const start = words[i].i;
    i += phrase.length - 1;
    const end = words[i].end;
    result +=
      esc(value.slice(from, start)) +
      '<mark class="evidenceMark">' +
      esc(value.slice(start, end)) +
      "</mark>";
    from = end;
  }
  return result + esc(value.slice(from));
}
export async function showViewer(button, hit, groups) {
  if (!button || button.disabled) return;
  button.disabled = true;
  try {
    const m = await import("./match-viewer.js");
    if (button.isConnected) await m.openPositions(hit, groups);
  } catch {
    button.textContent = "تعذّر فتح العارض · أعد المحاولة";
  } finally {
    button.disabled = false;
  }
}
export function attachSourceViewer(dialog, b, preview) {
  const qa = b.passages;
  if (qa?.length) {
    for (const p of qa) {
      const a = Array.from(dialog.querySelectorAll("li a")).find(
        (el) => el.getAttribute("href") === p.url,
      );
      if (!a || !p.term) continue;
      const excerpt = a.closest("li")?.querySelector("p");
      if (excerpt && p.excerpt)
        excerpt.innerHTML = markedExcerpt(p.excerpt, [p.term]);
      if (!p.folio && !p.wordMatches?.length) continue;
      const button = document.createElement("button");
      button.textContent = p.folio ? "تأشير المواضع" : "مواضع النص";
      button.type = "button";
      button.onclick = () =>
        showViewer(button, {
          ...p,
          labels: [p.term],
          volume: { gulf: true, id: b.author, title: b.title },
        });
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
  if (!b.fullTextQuery) return;
  const url = b.refs
    ?.map((r) => r[1])
    .find((s) =>
      /^https:\/\/archive\.org\/details\/[\w.-]+\/page\/n\d+\/mode\/1up$/.test(
        s,
      ),
    );
  if (!url) return;
  const [, id, page] = url.match(/details\/([\w.-]+)\/page\/n(\d+)/);
  const btn = document.createElement("button");
  btn.textContent = "تأشير المواضع في الصورة " + (+page + 1);
  btn.onclick = () =>
    showViewer(btn, {
      page: +page + 1,
      url,
      labels: [b.fullTextQuery],
      volume: { id, title: b.title },
    });
  dialog.querySelector(".info")?.after(btn);
}
