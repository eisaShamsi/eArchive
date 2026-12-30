import { textDirection, referenceId } from "./word-direction.js";

// Render the same citation in the archive and the Word task pane. Isolate
// identifiers without changing the text copied from the preview.
export function citationLine(runs, lang) {
  const p = document.createElement("p");
  p.dir = textDirection(runs.map((run) => run.text).join(""), lang);
  for (const run of runs) {
    let span = document.createDocumentFragment();
    let start = 0;
    for (const match of run.text.matchAll(referenceId)) {
      const isolate = document.createElement("bdi");
      isolate.dir = "ltr";
      isolate.textContent = match[0];
      span.append(run.text.slice(start, match.index), isolate);
      start = match.index + match[0].length;
    }
    span.append(run.text.slice(start));
    for (const key of ["italic", "bold"]) {
      if (!run[key]) continue;
      const parent = document.createElement(key === "italic" ? "em" : "strong");
      parent.append(span);
      span = parent;
    }
    p.append(span);
  }
  return p;
}
