// TextLayer uses absolute, sometimes individually placed glyphs. Keep
// only text inside the selected range and merge adjacent runs on one line.
export function captureSelection(layer, range) {
  const page = layer.closest(".pdfPaper").getBoundingClientRect();
  const rows = [];
  let length = 0;
  for (const span of layer.querySelectorAll("span")) {
    const text = span.firstChild;
    if (text?.nodeType !== Node.TEXT_NODE || !range.intersectsNode(text))
      continue;
    const a = range.startContainer === text ? range.startOffset : 0;
    const b = range.endContainer === text ? range.endOffset : text.length;
    if (a >= b) continue;
    const part = new Range();
    part.setStart(text, a);
    part.setEnd(text, b);
    const rect = part.getBoundingClientRect();
    const word = text.data.slice(a, b);
    length += word.length;
    if (length > 8000) return null;
    if (!rect.width || !rect.height) continue;
    const row = rows.at(-1);
    const em = rect.height;
    if (
      row &&
      Math.abs((row.top + row.bottom - rect.top - rect.bottom) / 2) <
        em * 0.44 &&
      rect.left - row.right < em &&
      row.left - rect.right < em
    ) {
      row.top = Math.min(row.top, rect.top);
      row.left = Math.min(row.left, rect.left);
      row.bottom = Math.max(row.bottom, rect.bottom);
      row.right = Math.max(row.right, rect.right);
    } else {
      if (rows.length >= 128) return null;
      rows.push({
        top: rect.top,
        left: rect.left,
        bottom: rect.bottom,
        right: rect.right,
        runs: [],
      });
    }
    rows.at(-1).runs.push({
      word,
      rtl: span.dir === "rtl",
      x: rect.left,
      end: rect.right,
    });
  }
  // PDF.js already orders characters inside each run. Reverse only runs
  // for Arabic lines whose glyphs were painted from left to right.
  const quote = rows
    .map((row) => {
      const words = row.runs.filter((r) => /\p{L}/u.test(r.word));
      if (
        words.length > 1 &&
        words.every((r) => r.rtl) &&
        words[0].x < words.at(-1).x
      )
        row.runs.reverse();
      return row.runs
        .map((r, i) => {
          const prev = row.runs[i - 1];
          const gap = prev ? Math.max(r.x - prev.end, prev.x - r.end) : 0;
          return (gap > (row.bottom - row.top) * 0.18 ? " " : "") + r.word;
        })
        .join("");
    })
    .join("\n")
    .replace(/[\ufb50-\ufdff\ufe70-\ufefc]/gu, (c) => c.normalize("NFKC"))
    .normalize("NFC")
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/ +/g, " ")
    .trim();
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const rects = rows
    .map((row) => {
      const left = clamp((row.left - page.left) / page.width),
        top = clamp((row.top - page.top) / page.height);
      return [
        left,
        top,
        clamp((row.right - page.left) / page.width) - left,
        clamp((row.bottom - page.top) / page.height) - top,
      ];
    })
    .filter((r) => r[2] > 0 && r[3] > 0);
  if (!quote || quote.length > 4000 || !rects.length) return null;
  return { quote, rects };
}
