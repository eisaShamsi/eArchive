import { createFormatter } from "./citation-engine.js";
import apa from "./csl/apa.csl?raw";
import mla from "./csl/mla.csl?raw";
import chicago from "./csl/chicago.csl?raw";
import harvard from "./csl/harvard.csl?raw";
import ieee from "./csl/ieee.csl?raw";
import vancouver from "./csl/vancouver.csl?raw";
import notes from "./csl/notes.csl?raw";
import ar from "./csl/ar.xml?raw";
import en from "./csl/en.xml?raw";
import fr from "./csl/fr.xml?raw";
import es from "./csl/es.xml?raw";
import zh from "./csl/zh.xml?raw";

const format = createFormatter(
  { apa, mla, chicago, harvard, ieee, vancouver, notes },
  { ar, en, fr, es, zh },
);
self.onmessage = ({ data: { id, rows, style, lang, marks } }) => {
  try {
    self.postMessage({ id, result: format(rows, style, lang, marks) });
  } catch {
    self.postMessage({ id, error: true });
  }
};
