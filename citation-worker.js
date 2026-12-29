import { format } from "./citation-formatter.js";
self.onmessage = ({ data: { id, rows, style, lang, marks } }) => {
  try {
    self.postMessage({ id, result: format(rows, style, lang, marks) });
  } catch {
    self.postMessage({ id, error: true });
  }
};
