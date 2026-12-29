import {
  createElement,
  Quote,
  X,
  Copy,
  Download,
  FileText,
  LibraryBig,
} from "lucide";
import { messages } from "./ui-locales/citations.js";
import { citationRows } from "./citation-rows.js";

import {
  languages,
  names,
  processor,
  citationSheet,
} from "./citation-sheet.js";
import { refreshLabels } from "./ui-locales/refresh.js";
const language = () =>
  languages.includes(document.documentElement.lang.split("-")[0])
    ? document.documentElement.lang.split("-")[0]
    : "en";
const preference = "ear-citation-style";
const label = (key) => messages[key][languages.indexOf(language())];
const node = (tag, cls = "", text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
function group(cls, ...children) {
  const n = node("div", cls);
  n.append(...children);
  return n;
}
function icon(symbol) {
  const svg = createElement(symbol);
  svg.setAttribute("aria-hidden", "true");
  return svg;
}
function btn(text, fn, cls = "", symbol) {
  const b = node("button", "citeBtn " + cls);
  b.type = "button";
  if (symbol) b.append(icon(symbol));
  b.append(node("span", "", text));
  b.onclick = (e) => {
    e.stopPropagation();
    fn();
  };
  return b;
}
function field(title, el) {
  const l = node("label", "citeField");
  l.append(node("span", "", title), el);
  return l;
}
function select(name, options) {
  const s = node("select");
  s.name = name;
  for (const [v, txt] of options) s.add(new Option(txt, v));
  return s;
}
function link(text, url) {
  const a = node("a", "", text);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
function download(name, type, data) {
  const a = node("a");
  a.download = "eArchive-" + name;
  const uri = URL.createObjectURL(new Blob([data], { type }));
  a.href = uri;
  a.click();
  setTimeout(() => URL.revokeObjectURL(uri), 30000);
}
function line(runs) {
  const p = node("p", "citeLine");
  p.dir = "auto";
  for (const run of runs) {
    let span = document.createDocumentFragment();
    // Keep a Latin URL's last slash inside the URL in RTL paragraphs.
    for (const chunk of run.text.split(/(https?:\/\/[^\s<>،]+)/gu)) {
      if (!chunk.startsWith("http")) {
        span.append(chunk);
        continue;
      }
      const url = chunk.replace(/[.,;]+$/u, "");
      const isolate = node("bdi", "", url);
      isolate.dir = "ltr";
      span.append(isolate, chunk.slice(url.length));
    }
    for (const key of ["italic", "bold"]) {
      if (!run[key]) continue;
      const parent = node(key === "italic" ? "em" : "strong");
      parent.append(span);
      span = parent;
    }
    p.append(span);
  }
  return p;
}

export function citationButton(source, multiple = false) {
  const key = multiple ? "citeAll" : "cite";
  const button = btn(
    label(key),
    () => openCitations(typeof source === "function" ? source() : source),
    multiple ? "citeAll" : "citeOne",
    Quote,
  );
  button.dataset.citeLabel = key;
  button.translate = false;
  return button;
}
new MutationObserver(() => {
  document.querySelectorAll("[data-cite-label]").forEach((b) => {
    b.querySelector("span").textContent = label(b.dataset.citeLabel);
  });
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["lang"],
});

export function openCitations(records) {
  const lang = language(),
    t = (k) => messages[k][languages.indexOf(lang)];
  const rows = citationRows(records);
  const d = node("dialog", "citeDialog");
  d.translate = false;
  d.lang = lang;
  d.dir = lang === "ar" ? "rtl" : "ltr";
  d.setAttribute("aria-label", t("title"));
  const close = btn(t("close"), () => d.close(), "citeClose", X);
  const heading = node("h2", "", t("title"));
  heading.prepend(icon(Quote));
  d.append(group("citeHeader", heading, close));
  d.addEventListener("click", (event) => event.stopPropagation());
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
  if (!rows.length) {
    d.append(node("p", "citeInfo", t("empty")));
    return;
  }
  const engine = processor(),
    marks = rows.map(() => ({ label: "page", value: "" }));
  let tab = "inline",
    at = 0,
    revision = 0,
    timer,
    batch = 25;
  const cache = new Map();
  const style = select("style", Object.entries(names));
  style.dir = "ltr";
  try {
    const last = localStorage.getItem(preference);
    if (Object.hasOwn(names, last)) style.value = last;
  } catch {}
  const toLabel = ({ item }, i) => {
    const x = item.custom?.eArchive;
    return [
      rows.length > 1 ? String(i + 1) : "",
      item.title,
      item.archive_location,
      x?.folio || x?.page,
      x?.locator,
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const source = select(
    "source",
    rows.map((row, i) => [String(i), toLabel(row, i)]),
  );
  const single = node("strong", "citeSingle", toLabel(rows[0], 0));
  single.dir = "auto";
  const designation =
    rows.length > 1 ? field(t("source") + " · " + rows.length, source) : single;
  const meta = node("div", "citeMeta");
  meta.dir = "auto";
  const missing = node("div", "citeMissing");
  const detail = group("citeSource", designation, meta, missing);
  const tabs = group("citeTabs");
  tabs.role = "group";
  tabs.setAttribute("aria-label", t("title"));
  for (const [key, symbol] of [
    ["inline", Quote],
    ["notes", FileText],
    ["bibliography", LibraryBig],
  ]) {
    const b = btn(
      t(key),
      () => {
        tab = key;
        batch = 25;
        refresh();
      },
      "",
      symbol,
    );
    b.dataset.tab = key;
    tabs.append(b);
  }
  const where = select(
    "label",
    ["page", "chapter", "section", "volume", "paragraph"].map((k) => [k, t(k)]),
  );
  const locator = node("input");
  locator.name = "locator";
  locator.maxLength = 90;
  locator.dir = "auto";
  locator.placeholder = t("example");
  locator.autocomplete = "off";
  const locatorField = field(t("locationValue"), locator),
    whereField = field(t("locator"), where);
  const styleField = field(t("style"), style);
  const controls = group("citeControls", styleField, whereField, locatorField);
  const help = node("p", "citeHint");
  const output = group("citeOutput");
  output.setAttribute("aria-live", "polite");
  const status = node("span", "citeStatus");
  status.role = "status";
  const copy = btn(t("copy"), () => copyText(false), "citeCopy", Copy);
  const all = btn(t("copyAll"), () => copyText(true), "citeCopyAll", Copy);
  const word = btn(t("word"), saveWord, "citeWord citeMain", Download);
  const textFile = btn(
    t("text"),
    () =>
      download(
        "references.txt",
        "text/plain;charset=utf-8",
        "\ufeff" + outputText(true),
      ),
    "citeText",
    FileText,
  );
  const json = btn(
    "CSL-JSON",
    () => {
      const items = rows.map(({ item }, i) => {
        if (!marks[i].value) return item;
        return {
          ...item,
          custom: {
            eArchive: { ...item.custom?.eArchive, pinpoint: marks[i] },
          },
        };
      });
      download(
        "references.json",
        "application/json",
        JSON.stringify(items, null, 2),
      );
    },
    "citeJson",
    Download,
  );
  const toolrow = group("citeTools", copy, all, status);
  const footer = group("citeFooter", word, textFile, json);
  const rt = (key) => refreshLabels[key][languages.indexOf(lang)];
  const updatable = node("input", "citeLinked");
  updatable.type = "checkbox";
  const choice = node("label");
  choice.append(updatable, node("span", "", rt("linked")));
  const options = group("citeDocOptions", choice);
  const tips = node("p", "citeHint", rt("hint") + " ");
  tips.append(link(rt("refresh"), "./word.html?lang=" + lang + "#refresh"));
  options.append(tips);
  tips.hidden = true;
  updatable.onchange = () => {
    tips.hidden = !updatable.checked;
  };
  const overLimit = rows.length > 200;
  if (overLimit) {
    updatable.disabled = true;
    tips.textContent = rt("tooLarge");
    tips.hidden = false;
  }
  const credit = group(
    "citeCredit",
    link(
      "citeproc-js implements the Citation Style Language",
      "https://citationstyles.org/",
    ),
    " (c) Frank Bennett · ",
    link(
      "CSL · CC BY-SA 3.0",
      "https://creativecommons.org/licenses/by-sa/3.0/",
    ),
    " · ",
    link("CPAL 1.0 / MIT", "./citation-licenses.txt"),
  );
  credit.dir = "ltr";
  d.append(
    detail,
    tabs,
    controls,
    help,
    output,
    toolrow,
    options,
    footer,
    node("p", "citePolicy", t("review") + " " + t("local")),
    credit,
  );
  d.onclose = () => {
    clearTimeout(timer);
    engine.clear();
    d.remove();
  };
  let current = null;
  function metadata() {
    const { item } = rows[at];
    const author = (item.author || [])
      .map((n) => n.literal || [n.given, n.family].filter(Boolean).join(" "))
      .join(" · ");
    meta.textContent = [
      author,
      item.issued?.literal || item.issued?.["date-parts"]?.[0]?.[0],
      item.archive || item.publisher || item.source,
      item.DOI || item.ISBN || (item.PMID && "PMID " + item.PMID),
    ]
      .filter(Boolean)
      .join(" · ");
    const warn = [
      !author && !item.archive && !item.archive_location && t("author"),
      !item.issued && t("date"),
    ].filter(Boolean);
    missing.textContent = warn.length
      ? t("missing") + " · " + warn.join(" / ")
      : "";
    where.value = marks[at].label;
    locator.value = marks[at].value;
  }
  function data(key) {
    if (!cache.has(key)) {
      const task = engine.send({ rows, style: key, marks, lang });
      cache.set(key, task);
      task.catch(() => {
        if (cache.get(key) === task) cache.delete(key);
      });
    }
    return cache.get(key);
  }
  function outputText(every) {
    if (tab === "bibliography") return current.bibliography.join("\n\n");
    if (!every) return current.entries[at].formatted;
    return current.entries
      .map((row, i) =>
        tab === "notes" ? i + 1 + ". " + row.formatted : row.formatted,
      )
      .join("\n\n");
  }
  async function copyText(every) {
    try {
      const plain = outputText(every);
      const runs =
        tab === "bibliography"
          ? current.bibliographyRich
          : every
            ? current.entries.map((e) => e.rich)
            : [current.entries[at].rich];
      const doc = node("div");
      runs.forEach((r, i) => {
        const p = line(r);
        if (every && tab === "notes") p.prepend(i + 1 + ". ");
        doc.append(p);
      });
      if (globalThis.ClipboardItem && navigator.clipboard?.write) {
        const item = new ClipboardItem({
          "text/plain": new Blob([plain], { type: "text/plain" }),
          "text/html": new Blob([doc.outerHTML], { type: "text/html" }),
        });
        await navigator.clipboard
          .write([item])
          .catch(() => navigator.clipboard.writeText(plain));
      } else await navigator.clipboard.writeText(plain);
      status.textContent = t("copied");
    } catch {
      status.textContent = t("copyError");
    }
  }
  function busy(loading) {
    for (const b of [all, copy, textFile, word]) b.disabled = loading;
    output.setAttribute("aria-busy", String(loading));
  }
  function paint() {
    output.replaceChildren();
    if (tab === "bibliography") {
      output.append(...current.bibliographyRich.slice(0, batch).map(line));
      if (current.bibliography.length > batch)
        output.append(
          btn(t("showMore"), () => {
            batch += 25;
            paint();
          }),
        );
    } else output.append(line(current.entries[at].rich));
    busy(false);
  }
  function fail() {
    engine.clear();
    cache.clear();
    output.setAttribute("aria-busy", "false");
    output.replaceChildren(
      node("p", "", t("failure")),
      btn(t("retry"), () => refresh()),
    );
  }
  async function refresh(delay = 0) {
    const run = ++revision;
    clearTimeout(timer);
    for (const b of tabs.children)
      b.setAttribute("aria-pressed", String(b.dataset.tab === tab));
    const bib = tab === "bibliography";
    whereField.hidden = locatorField.hidden = bib;
    styleField.hidden = tab === "notes";
    controls.dataset.mode = tab;
    help.textContent =
      tab === "notes"
        ? t("guide")
        : bib
          ? t("listGuide")
          : style.value === "vancouver"
            ? t("vancouver")
            : t("guide");
    all.hidden = bib || rows.length === 1;
    copy.querySelector("span").textContent = t(bib ? "copyAll" : "copy");
    status.textContent = "";
    busy(true);
    output.replaceChildren(node("p", "citeBusy", t("busy")));
    async function load() {
      try {
        const result = await data(tab === "notes" ? "notes" : style.value);
        if (!d.open || revision !== run) return;
        current = result;
        paint();
      } catch {
        if (d.open && revision === run) fail();
      }
    }
    if (delay) timer = setTimeout(load, delay);
    else await load();
  }
  async function saveWord() {
    const run = revision;
    const linked = updatable.checked;
    updatable.disabled = true;
    word.disabled = true;
    status.textContent = t("busy");
    try {
      const key = style.value;
      const [inText, notes, { citationDocx }] = await Promise.all([
        data(key),
        data("notes"),
        import("./citation-docx.js"),
      ]);
      if (!d.open || run !== revision) return;
      const sheet = citationSheet(lang, key, inText, notes);
      const file = linked
        ? await (
            await import("./refresh-docx.js")
          ).linkedDocx(sheet, rows, marks, key)
        : citationDocx(sheet);
      if (!d.open || run !== revision) return;
      download(
        linked ? "linked.docx" : "citations.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        file,
      );
      status.textContent = "";
    } catch {
      if (d.open && run === revision)
        status.textContent = linked ? rt("linkFailed") : t("failure");
    } finally {
      updatable.disabled = overLimit;
      if (run === revision) word.disabled = false;
    }
  }
  source.onchange = () => {
    at = Number(source.value);
    metadata();
    refresh();
  };
  style.onchange = () => {
    try {
      localStorage.setItem(preference, style.value);
    } catch {}
    refresh();
  };
  where.onchange = locator.oninput = () => {
    marks[at] = { label: where.value, value: locator.value.trim() };
    cache.clear();
    refresh(220);
  };
  metadata();
  refresh();
}
