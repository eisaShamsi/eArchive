import {
  createElement,
  X,
  Copy,
  Highlighter,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Trash2,
  Pencil,
  Check,
  BookOpen,
} from "lucide";
import { labels } from "./ui-locales/annotations.js";
import { captureSelection } from "./annotation-selection.js";
import { citationButton } from "./citations.js";
import "./pdf-reader.css";
import "./annotation-reader.css";

const colors = ["gold", "green", "blue", "rose"];
function el(tag, cls = "", text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function box(cls, ...children) {
  const n = el("div", cls);
  n.append(...children);
  return n;
}
function icon(glyph) {
  const svg = createElement(glyph);
  svg.setAttribute("aria-hidden", "true");
  return svg;
}
function auto(tag, cls, text) {
  const n = el(tag, cls, text);
  n.dir = "auto";
  return n;
}

// Render one local page at a time. Text and canvas share the same rotation
// and viewport. Saved rectangles use fractions of the final visible page.
async function renderPage(page, signal) {
  const unit = page.getViewport({ scale: 1 });
  const scale = Math.min(
    1800 / unit.width,
    3000 / unit.height,
    Math.sqrt(4000000 / (unit.width * unit.height)),
  );
  const viewport = page.getViewport({ scale });
  if (!(viewport.width >= 1 && viewport.height >= 1))
    throw Error("Invalid page size");
  const canvas = el("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const text = el("div", "pdfText");
  const overlay = box("pdfOverlay", text);
  const marks = box("annMarks");
  marks.setAttribute("aria-hidden", "true");
  const paper = box("pdfPaper", canvas, marks, overlay);
  const draw = page.render({ canvas, viewport });
  let layer;
  const cancel = () => {
    draw.cancel();
    layer?.cancel();
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await draw.promise;
    signal.throwIfAborted();
    const { TextLayer } = await import("pdfjs-dist");
    signal.throwIfAborted();
    layer = new TextLayer({
      container: text,
      viewport,
      textContentSource: page.streamTextContent(),
    });
    await layer.render();
    signal.throwIfAborted();
    const ratio = viewport.userUnit * viewport.scale;
    text.style.setProperty("--pdf-scale", ratio);
    text.style.width = viewport.rawDims.pageWidth * ratio + "px";
    text.style.height = viewport.rawDims.pageHeight * ratio + "px";
    const sync = () =>
      (overlay.style.transform =
        "scale(" + paper.clientWidth / viewport.width + ")");
    return {
      paper,
      text,
      marks,
      sync,
      selectable: layer.textContentItemsStr.some((str) => str.trim()),
    };
  } finally {
    signal.removeEventListener("abort", cancel);
    page.cleanup();
  }
}

export function openAnnotations({
  file,
  language = 0,
  annotations = [],
  save,
  record,
}) {
  const t = (key) => labels[key][language];
  const rtl = language === 0;
  const d = el("dialog", "annReader");
  d.translate = false;
  d.lang = ["ar", "en", "fr", "es", "zh"][language];
  d.dir = rtl ? "rtl" : "ltr";
  d.setAttribute("aria-label", t("reader"));
  d.onclick = (e) => e.stopPropagation();
  const life = new AbortController();
  const { signal } = life;
  let notes = annotations.slice(),
    current = 1,
    zoom = 1,
    busy = true,
    saving = false,
    doc,
    task,
    visible,
    observer,
    draft,
    active;
  let color = "gold";
  const status = el("p", "annStatus");
  status.role = "status";
  const say = (key) => {
    status.textContent = t(key);
  };
  function button(key, fn, cls = "", glyph, iconOnly = false) {
    const b = el("button", "annBtn " + cls);
    b.type = "button";
    if (glyph) b.append(icon(glyph));
    if (iconOnly) {
      b.title = t(key);
      b.setAttribute("aria-label", t(key));
    } else b.append(el("span", "", t(key)));
    b.onclick = fn;
    return b;
  }
  const close = button(
    "close",
    () => {
      if (!saving && (!draft || window.confirm(t("discard")))) d.close();
    },
    "annClose",
    X,
    true,
  );
  const pageNo = el("input", "annPage");
  pageNo.type = "number";
  pageNo.min = 1;
  pageNo.dir = "ltr";
  pageNo.setAttribute("aria-label", t("page"));
  const total = el("span", "annTotal");
  const prev = button(
    "prev",
    () => go(current - 1),
    "annPrev",
    rtl ? ChevronRight : ChevronLeft,
    true,
  );
  const next = button(
    "next",
    () => go(current + 1),
    "annNext",
    rtl ? ChevronLeft : ChevronRight,
    true,
  );
  const minus = button(
    "zoomOut",
    () => magnify(-0.25),
    "annMinus",
    Minus,
    true,
  );
  const plus = button("zoomIn", () => magnify(0.25), "annPlus", Plus, true);
  const scale = el("span", "annZoom", "100%");
  const capture = button(
    "highlight",
    highlight,
    "annPrimary annHighlight",
    Highlighter,
  );
  capture.onmousedown = (e) => e.preventDefault();
  const pages = box("annGroup", pageNo, total);
  pages.dir = "ltr";
  const tools = box(
    "annTools",
    box("annGroup", prev, pages, next),
    box("annGroup", minus, scale, plus),
    capture,
  );
  const viewport = el("div", "annViewport");
  viewport.dir = "ltr";
  viewport.tabIndex = 0;
  viewport.setAttribute("aria-label", t("page"));
  const side = el("section", "annSide");
  const title = auto("h2", "annTitle", record.title);
  title.title = record.title;
  const heading = box(
    "annHeader",
    icon(BookOpen),
    title,
    citationButton([record]),
    close,
  );
  d.append(
    heading,
    box("annGrid", box("annDocument", tools, viewport, status), side),
  );

  function selectedRange() {
    const sel = window.getSelection();
    if (!visible || !sel?.rangeCount || sel.isCollapsed) return;
    const r = sel.getRangeAt(0);
    if (visible.text.contains(r.commonAncestorContainer)) return r;
  }
  function controls() {
    const locked = busy || saving || !!draft || !doc;
    prev.disabled = locked || current <= 1;
    next.disabled = locked || current >= doc?.numPages;
    pageNo.disabled = locked || doc?.numPages === 1;
    pageNo.value = current;
    capture.disabled = locked || !selectedRange();
    plus.disabled = !visible || zoom >= 3;
    minus.disabled = !visible || zoom <= 1;
    close.disabled = saving;
    side.inert = saving || busy;
    scale.textContent = Math.round(zoom * 100) + "%";
  }
  function magnify(step) {
    if (!visible) return;
    const before = zoom;
    zoom = Math.min(3, Math.max(1, zoom + step));
    const x =
      ((viewport.scrollLeft + viewport.clientWidth / 2) * zoom) / before;
    const y =
      ((viewport.scrollTop + viewport.clientHeight / 2) * zoom) / before;
    visible.paper.style.setProperty("--pdf-zoom", zoom);
    visible.sync();
    viewport.scrollLeft = x - viewport.clientWidth / 2;
    viewport.scrollTop = y - viewport.clientHeight / 2;
    controls();
  }
  function paint(center = false) {
    if (!visible) return;
    const { marks } = visible;
    marks.replaceChildren();
    const shown = draft
      ? [...notes.filter((n) => n.id !== draft.id), draft]
      : notes;
    for (const note of shown) {
      if (note.page !== current) continue;
      for (const [x, y, w, h] of note.rects) {
        const mark = el("span", "annMark");
        mark.dataset.color = note.color;
        mark.style.left = x * 100 + "%";
        mark.style.top = y * 100 + "%";
        mark.style.width = w * 100 + "%";
        mark.style.height = h * 100 + "%";
        if (note.id === active) mark.classList.add("annCurrent");
        marks.append(mark);
      }
    }
    if (center)
      marks
        .querySelector(".annCurrent")
        ?.scrollIntoView({ block: "center", inline: "center" });
  }
  const hint = () => say(visible?.selectable ? "hint" : "noText");
  async function go(number, id) {
    if (
      !doc ||
      busy ||
      saving ||
      !Number.isInteger(number) ||
      number < 1 ||
      number > doc.numPages
    ) {
      pageNo.value = current;
      return;
    }
    active = id;
    if (visible && current === number) {
      paint(true);
      return;
    }
    busy = true;
    current = number;
    observer?.disconnect();
    visible = undefined;
    viewport.replaceChildren();
    controls();
    say("reading");
    try {
      const page = await doc.getPage(number);
      signal.throwIfAborted();
      visible = await renderPage(page, signal);
      signal.throwIfAborted();
      viewport.replaceChildren(visible.paper);
      observer = new ResizeObserver(visible.sync);
      observer.observe(visible.paper);
      viewport.scrollTop = viewport.scrollLeft = 0;
      magnify(0);
      paint(true);
      hint();
    } catch {
      if (!signal.aborted) say("fileError");
    } finally {
      busy = false;
      controls();
    }
  }
  pageNo.onchange = () => go(pageNo.valueAsNumber);
  pageNo.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      pageNo.blur();
    }
  };
  viewport.onkeydown = (e) => {
    if (
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "a" &&
      visible?.selectable
    ) {
      e.preventDefault();
      const range = new Range();
      range.selectNodeContents(visible.text);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };
  document.addEventListener(
    "selectionchange",
    () => {
      capture.disabled = !!draft || busy || saving || !selectedRange();
    },
    { signal },
  );
  async function commit(nextNotes, key) {
    if (saving) return;
    saving = true;
    controls();
    try {
      await save(nextNotes);
      notes = nextNotes;
      draft = undefined;
      list();
      paint();
      say(key);
    } catch {
      say("saveError");
    } finally {
      saving = false;
      controls();
    }
  }
  function highlight() {
    const range = selectedRange();
    if (!range || draft || busy || saving) return;
    const data = captureSelection(visible.text, range);
    if (!data) {
      say("shorter");
      return;
    }
    window.getSelection().removeAllRanges();
    const match = notes.find(
      (n) =>
        n.page === current &&
        n.quote === data.quote &&
        n.rects[0].every((v, i) => Math.abs(v - data.rects[0][i]) < 0.002),
    );
    editor(
      match || {
        ...data,
        page: current,
        id: crypto.randomUUID(),
        created: Date.now(),
        color,
        comment: "",
      },
      !!match,
    );
  }
  function editor(note, isEdit) {
    draft = { ...note };
    active = note.id;
    const comment = el("textarea", "annComment");
    comment.dir = "auto";
    comment.maxLength = 2000;
    comment.rows = 4;
    comment.value = note.comment;
    const label = el("label", "annField", t("comment"));
    label.append(comment);
    const swatches = box("annColors");
    swatches.setAttribute("role", "group");
    swatches.setAttribute("aria-label", t("color"));
    for (const c of colors) {
      const swatch = button(
        c,
        () => {
          color = draft.color = c;
          for (const sibling of swatches.children)
            sibling.setAttribute("aria-pressed", sibling === swatch);
          paint();
        },
        "annSwatch",
        Check,
        true,
      );
      swatch.dataset.color = c;
      swatch.setAttribute("aria-pressed", c === draft.color);
      swatches.append(swatch);
    }
    const submit = button(
      isEdit ? "update" : "save",
      () => {
        draft.comment = comment.value
          .replace(
            /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,
            "",
          )
          .trim();
        commit(
          isEdit
            ? notes.map((n) => (n.id === draft.id ? draft : n))
            : [...notes, draft],
          "saved",
        );
      },
      "annSave annPrimary",
      Check,
    );
    const cancel = button(
      "cancel",
      () => {
        draft = undefined;
        active = undefined;
        paint();
        list();
        controls();
        hint();
      },
      "annCancel",
    );
    side.replaceChildren(
      el("h3", "", t(isEdit ? "edit" : "newQuote")),
      auto("blockquote", "annQuote", note.quote),
      swatches,
      label,
      box("annActions", submit, cancel),
    );
    side.scrollTop = 0;
    controls();
    paint();
    swatches
      .querySelector('[aria-pressed="true"]')
      .focus({ preventScroll: true });
  }
  function list() {
    side.replaceChildren(el("h3", "", t("quotes") + " · " + notes.length));
    if (!notes.length) side.append(el("p", "annEmpty", t("empty")));
    for (const note of notes
      .slice()
      .sort((a, b) => a.page - b.page || a.rects[0][1] - b.rects[0][1])) {
      const card = el("article", "annCard");
      card.dataset.color = note.color;
      const jump = button("page", () => go(note.page, note.id), "annJump");
      jump.querySelector("span").append(" " + note.page);
      const quote = auto("blockquote", "annQuote", note.quote);
      const copy = button(
        "copy",
        async () => {
          try {
            await navigator.clipboard.writeText(note.quote);
            say("copied");
          } catch {
            const r = new Range();
            r.selectNodeContents(quote);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(r);
            say("manual");
          }
        },
        "annCopy",
        Copy,
        true,
      );
      const modify = button(
        "edit",
        async () => {
          await go(note.page, note.id);
          if (visible && !signal.aborted) editor(note, true);
        },
        "annEdit",
        Pencil,
        true,
      );
      const remove = button(
        "remove",
        () => {
          if (window.confirm(t("confirm")))
            commit(
              notes.filter((n) => n.id !== note.id),
              "removed",
            );
        },
        "annDelete",
        Trash2,
        true,
      );
      card.append(box("annActions", jump, copy, modify, remove), quote);
      if (note.comment) card.append(auto("p", "annMemo", note.comment));
      side.append(card);
    }
  }
  async function load() {
    say("reading");
    controls();
    list();
    try {
      const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
      signal.throwIfAborted();
      const assets = new URL(
        import.meta.env.DEV ? "./node_modules/pdfjs-dist/" : "./pdf-support/",
        document.baseURI,
      ).href;
      GlobalWorkerOptions.workerSrc = assets + "build/pdf.worker.min.mjs";
      const bytes = await file.arrayBuffer();
      signal.throwIfAborted();
      task = getDocument({
        data: new Uint8Array(bytes),
        cMapUrl: assets + "cmaps/",
        standardFontDataUrl: assets + "standard_fonts/",
        wasmUrl: assets + "wasm/",
        enableXfa: false,
        maxImageSize: 32000000,
        canvasMaxAreaInBytes: 16000000,
        useSystemFonts: true,
        verbosity: 0,
      });
      doc = await task.promise;
      signal.throwIfAborted();
      total.textContent = "/ " + doc.numPages;
      pageNo.max = doc.numPages;
      busy = false;
      await go(1);
    } catch {
      if (!signal.aborted) {
        busy = false;
        controls();
        say("fileError");
      }
    }
  }
  d.oncancel = (e) => {
    e.preventDefault();
    close.click();
  };
  d.onclose = () => {
    life.abort();
    observer?.disconnect();
    task?.destroy().catch(() => {});
    d.remove();
  };
  document.body.append(d);
  d.showModal();
  load();
  return d;
}
