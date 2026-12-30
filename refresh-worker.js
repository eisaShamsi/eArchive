// Each job owns an isolated processor and document. Terminating the worker
// drops the original file, preview and all locally computed changes.
import { format } from "./citation-formatter.js";
import { renderSheet, linkedDocx, previewRefresh } from "./refresh-docx.js";
let save, active;
const send = ({ rows, style, lang, marks }) => format(rows, style, lang, marks);
function deliver(file) {
  self.postMessage({ file }, [file.buffer]);
}
self.onmessage = async ({ data }) => {
  try {
    if (data.action === "save") {
      if (!save) throw Error("invalid");
      if (active && !data.current) throw Error("stale");
      deliver(await save(active ? data.current : undefined));
      save = undefined;
      return;
    }
    const { file, rows, style, lang, marks } = data;
    if (data.action === "create") {
      const sheet = await renderSheet(rows, marks, style, lang, send);
      deliver(await linkedDocx(sheet, rows, marks, style));
      return;
    }
    active = data.active;
    const { save: next, ...result } = await previewRefresh(
      file,
      rows,
      style,
      send,
      marks,
      data.previous,
    );
    save = next;
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: err?.message || "invalid" });
  }
};
