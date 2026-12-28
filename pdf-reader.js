import { getDocument, GlobalWorkerOptions, TextLayer } from "pdfjs-dist";
import { rangeMatcher } from "./position-links.js";
import { highlightTools, matchLabels } from "./highlight-tools.js";
import "./pdf-reader.css";

// The production assets live beside the application, including when served
// from a subdirectory. Never load a worker, font or decoder from a CDN.
const assets = new URL(
  import.meta.env.DEV ? "./node_modules/pdfjs-dist/" : "./pdf-support/",
  document.baseURI,
).href;
GlobalWorkerOptions.workerSrc = assets + "build/pdf.worker.min.mjs";
const batchSize = 500;

// PDF writers sometimes emit one RTL glyph per item in left-to-right
// paint order. Restore reading order within a single horizontal line,
// retaining the original glyph coordinates and leaving mixed runs alone.
function orderRuns(items) {
  for (let i = 0; i < items.length; i++) {
    const start = items[i];
    if (start.dir !== "rtl" || start.transform[1] || start.transform[2])
      continue;
    let end = i;
    for (let j = i + 1; j < items.length; j++) {
      const next = items[j],
        prev = items[j - 1];
      if (
        prev.hasEOL ||
        (next.dir !== "rtl" && next.str.trim()) ||
        next.transform[1] ||
        next.transform[2] ||
        Math.abs(next.transform[5] - start.transform[5]) >
          start.height * 0.25 ||
        next.transform[4] < prev.transform[4] ||
        next.transform[4] - prev.transform[4] - prev.width > start.height * 2
      )
        break;
      if (next.str.trim()) end = j;
    }
    if (end !== i) {
      start.hasEOL = items[end].hasEOL;
      items[end].hasEOL = false;
      const group = items.slice(i, end + 1).reverse();
      items.splice(i, group.length, ...group);
      i = end;
    }
  }
}

// Keep offsets in the unmodified text runs. A word can be split between
// fonts, and one occurrence can occupy multiple lines of a printed page.
function readingText(items) {
  const offsets = [];
  let text = "",
    previous,
    left,
    right;
  for (const item of items) {
    if (item.str.trim()) {
      const x = item.transform[4],
        end = x + item.width;
      // PDF.js often emits a plain space across a column gutter and a
      // single newline across a large vertical gap. Both would make false
      // phrases. Only apply the geometry rule to horizontal text runs.
      const horizontal = !item.transform[1] && !item.transform[2];
      let reset = true;
      if (previous && horizontal) {
        const em = Math.max(item.height, previous.height);
        const dy = Math.abs(item.transform[5] - previous.transform[5]);
        const newLine = dy > em * 0.6;
        const gap = Math.max(x - right, left - end);
        const separate = em > 0 && (dy > em * 2.25 || gap > em * 2);
        if (separate) text += "\n\n";
        else if (newLine && !text.endsWith("\n")) text += "\n";
        reset = newLine || separate;
      }
      left = reset ? x : Math.min(x, left);
      right = reset ? end : Math.max(end, right);
      previous = horizontal ? item : null;
    }
    offsets.push(text.length);
    text += item.str + (item.hasEOL ? "\n" : "");
  }
  return { text, offsets };
}

async function readText(page, signal) {
  const reader = page.streamTextContent().getReader();
  const content = { items: [], styles: Object.create(null) };
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      Object.assign(content.styles, value.styles);
      content.lang ||= value.lang;
      for (const item of value.items) {
        if (typeof item.str !== "string") continue;
        if (size + item.str.length > 300000 || content.items.length >= 20000) {
          await reader.cancel();
          return { unavailable: true };
        }
        size += item.str.length;
        content.items.push(item);
      }
    }
  } finally {
    reader.releaseLock();
  }
  orderRuns(content.items);
  const { text, offsets } = readingText(content.items);
  return {
    content,
    offsets,
    text,
    hasText: /[\p{L}\p{N}]/u.test(text),
  };
}

async function drawText(container, viewport, { content }) {
  if (!content) return [];
  const layer = new TextLayer({
    container,
    textContentSource: content,
    viewport,
  });
  await layer.render();
  // PDF.js applies the page rotation after laying out the unrotated runs.
  const scale = viewport.userUnit * viewport.scale;
  container.style.setProperty("--pdf-scale", scale);
  container.style.width = viewport.rawDims.pageWidth * scale + "px";
  container.style.height = viewport.rawDims.pageHeight * scale + "px";
  return layer.textDivs;
}

// Reuse the existing glyph layer and canvas when a researcher changes
// the query. Clear old marks without modifying the source or its offsets.
function paintText(divs, { content, offsets }, ranges) {
  const matches = ranges.map(() => []);
  let first = 0;
  for (const [i, div] of divs.entries()) {
    const str = content.items[i].str,
      start = offsets[i],
      end = start + str.length;
    if (div.childElementCount) div.textContent = str;
    while (first < ranges.length && ranges[first].end <= start) first++;
    if (
      !div.parentNode ||
      !str.trim() ||
      first === ranges.length ||
      ranges[first].start >= end
    )
      continue;
    const parts = document.createDocumentFragment();
    let pos = 0;
    for (let j = first; j < ranges.length && ranges[j].start < end; j++) {
      const a = Math.max(0, ranges[j].start - start),
        b = Math.min(str.length, ranges[j].end - start);
      const mark = document.createElement("mark");
      mark.textContent = str.slice(a, b);
      parts.append(str.slice(pos, a), mark);
      matches[j].push(mark);
      pos = b;
    }
    parts.append(str.slice(pos));
    div.replaceChildren(parts);
  }
  return matches;
}

async function drawPage(page, data, signal) {
  const unit = page.getViewport({ scale: 1 });
  const scale = Math.min(
    1750 / unit.width,
    3000 / unit.height,
    Math.sqrt(4000000 / (unit.width * unit.height)),
  );
  const viewport = page.getViewport({ scale });
  if (!(viewport.width >= 1 && viewport.height >= 1))
    throw Error("Invalid page size");
  const paper = document.createElement("div");
  paper.className = "pdfPaper";
  paper.innerHTML =
    '<canvas aria-hidden="true"></canvas><div class="pdfOverlay"><div class="pdfText"></div></div>';
  const canvas = paper.firstElementChild;
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const render = page.render({ canvas, viewport });
  const cancel = () => render.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await render.promise;
    signal.throwIfAborted();
    const divs = await drawText(
      paper.querySelector(".pdfText"),
      viewport,
      data,
    );
    return { paper, divs };
  } finally {
    signal.removeEventListener("abort", cancel);
    page.cleanup();
  }
}

export async function createPdfReader({ url, page, labels = [], signal }) {
  signal.throwIfAborted();
  const blob = new URL(url);
  if (blob.protocol !== "blob:" || blob.origin !== location.origin)
    throw Error("Expected local PDF");
  const raw = await (await fetch(blob, { signal })).arrayBuffer();
  if (!raw.byteLength || raw.byteLength > 32 * 1024 * 1024)
    throw Error("Invalid PDF size");
  signal.throwIfAborted();
  const task = getDocument({
    data: new Uint8Array(raw),
    cMapUrl: assets + "cmaps/",
    standardFontDataUrl: assets + "standard_fonts/",
    wasmUrl: assets + "wasm/",
    enableXfa: false,
    maxImageSize: 32000000,
    canvasMaxAreaInBytes: 16000000,
    useSystemFonts: true,
    verbosity: 0,
  });
  let observer;
  const close = () => {
    observer?.disconnect();
    task.destroy().catch(() => {});
  };
  signal.addEventListener("abort", close, { once: true });
  try {
    const doc = await task.promise;
    const pages = doc.numPages;
    const initial = Number(page ?? 1);
    if (!Number.isInteger(initial) || initial < 1 || initial > pages)
      throw Error("Page out of range");
    const pane = document.createElement("section");
    pane.className = "pdfReader";
    pane.dir = "rtl";
    pane.setAttribute("aria-label", "قارئ ملف PDF");
    pane.innerHTML = `<div class="pdfControls">
      <button type="button" class="pdfPrev">الصفحة السابقة</button>
      <label>صفحة <input class="pdfNumber" type="number" min="1" dir="ltr"></label>
      <span class="pdfTotal"></span>
      <button type="button" class="pdfNext">التالية</button>
      <button type="button" class="pdfMinus" aria-label="تصغير">−</button>
      <button type="button" class="pdfPlus" aria-label="تكبير">+</button>
    </div>
    <div class="pdfMatches">
      <button type="button" class="pdfFindPrev">الموضع السابق</button>
      <button type="button" class="pdfFind">الموضع التالي</button>
      <button type="button" class="pdfToggle" aria-pressed="true">إخفاء التظليل</button>
    </div>
    <div class="pdfStatus" role="status"></div>
    <div class="pdfViewport" dir="ltr" tabindex="0" aria-label="صفحة الوثيقة"></div>`;
    const get = (name) => pane.querySelector(".pdf" + name);
    const view = get("Viewport"),
      input = get("Number"),
      status = get("Status");
    input.max = pages;
    get("Total").textContent = "من " + pages;
    const tools = highlightTools({
      labels,
      scan: false,
      onChange: ({ mode, labels }) => {
        if (signal.aborted) return;
        targets = matchLabels(labels, mode);
        matches = rangeMatcher(targets, mode);
        remark();
      },
    });
    get("Matches").before(tools.element);
    let targets = matchLabels(tools.labels, tools.mode),
      matches = rangeMatcher(targets, tools.mode);
    let current = initial,
      active = 0,
      groups = [],
      zoom = 1,
      busy = false,
      resume,
      paper,
      pageText,
      divs,
      ranges = [],
      batchStart,
      pageNote;
    const selected = () => groups[active - batchStart] || [];
    function center() {
      if (!paper?.clientWidth) return;
      paper.lastElementChild.style.transform =
        "scale(" + paper.clientWidth / paper.firstElementChild.width + ")";
      const hit = selected()[0];
      if (!hit) return;
      const a = hit.getBoundingClientRect(),
        b = view.getBoundingClientRect();
      view.scrollTop += a.top - b.top - view.clientHeight / 3;
      view.scrollLeft += a.left - b.left + (a.width - view.clientWidth) / 2;
    }
    observer = new ResizeObserver(center);
    observer.observe(view);
    function controls() {
      input.disabled = busy || pages === 1;
      get("Prev").disabled = busy || current === 1;
      get("Next").disabled = busy || current === pages;
      tools.element.hidden = pages === 1 && !pageText?.hasText;
      tools.element.inert = busy;
      get("Matches").hidden = !targets.length || tools.element.hidden;
      get("FindPrev").disabled = get("Find").disabled =
        busy || (pages === 1 && ranges.length < 2);
      get("Toggle").hidden = !ranges.length;
      get("Minus").disabled = zoom === 1;
      get("Plus").disabled = zoom === 4;
    }
    function select(index) {
      selected()[0]?.removeAttribute("aria-current");
      for (const mark of selected()) mark.classList.remove("pdfCurrent");
      active = index;
      // Bound the number of live marks, not the number of reachable hits.
      const start = Math.floor(active / batchSize) * batchSize;
      if (start !== batchStart) {
        batchStart = start;
        groups = paintText(
          divs,
          pageText,
          ranges.slice(start, start + batchSize),
        );
      }
      for (const mark of selected()) mark.classList.add("pdfCurrent");
      selected()[0]?.setAttribute("aria-current", "true");
      const batch =
        ranges.length > batchSize
          ? " · المعروض " +
            (batchStart + 1) +
            "–" +
            (batchStart + groups.length)
          : "";
      const missing = selected().length
        ? ""
        : " · تعذّر تعيين الموضع على الصورة";
      status.textContent = ranges.length
        ? "الصفحة " +
          current +
          " · الموضع " +
          (index + 1) +
          " من " +
          ranges.length +
          batch +
          missing
        : pageNote;
      center();
    }
    async function read(n) {
      signal.throwIfAborted();
      const pg = await doc.getPage(n);
      // A page with an unreadable text stream can still be displayed.
      // Skip it during a search and count it as unexamined.
      const data = await readText(pg, signal).catch(() => {
        signal.throwIfAborted();
        return { failed: true };
      });
      return { pg, data };
    }
    async function show(n, source, direction = 1) {
      const { pg, data } = source || (await read(n));
      const result = await drawPage(pg, data, signal);
      signal.throwIfAborted();
      current = n;
      input.value = n;
      paper = result.paper;
      divs = result.divs;
      pageText = data;
      view.replaceChildren(paper);
      view.scrollTop = view.scrollLeft = 0;
      remark(direction);
    }
    function remark(direction = 1) {
      resume = null;
      batchStart = null;
      groups = [];
      ranges = pageText.hasText ? [...matches(pageText.text)] : [];
      const nextPageHint =
        pages > 1 ? " استخدم أزرار المواضع للبحث في بقية الملف." : "";
      pageNote = pageText.failed
        ? "تعذّرت قراءة نص الصفحة. يمكنك مراجعة الصورة." + nextPageHint
        : pageText.unavailable
          ? "نص الصفحة كبير جدًا للتأشير. يمكنك قراءة الصورة."
          : !pageText.hasText
            ? "لا يتوفر نص قابل للبحث في هذه الصفحة." + nextPageHint
            : targets.length
              ? "لم نجد تطابقًا في نص هذه الصفحة." + nextPageHint
              : "الصفحة " + current;
      select(direction < 0 && ranges.length ? ranges.length - 1 : 0);
      controls();
    }
    async function seek(direction = 1) {
      const adjacent = active + direction;
      if (adjacent >= 0 && adjacent < ranges.length) {
        resume = null;
        return select(adjacent);
      }
      // Scan up to 20 pages at a time. Direction changes and new queries
      // start from the displayed page, never from a stale continuation.
      const continuing = resume?.direction === direction;
      let offset = continuing ? resume.offset : 1;
      let skipped = continuing ? resume.skipped : Number(!pageText.hasText);
      const end = Math.min(pages, offset + 20);
      for (; offset < end; offset++) {
        const n = ((current - 1 + direction * offset + pages) % pages) + 1;
        status.textContent = "جارٍ البحث في الصفحة " + n;
        const found = await read(n);
        if (found.data.hasText && !matches(found.data.text).next().done)
          return show(n, found, direction);
        if (!found.data.hasText) skipped++;
        found.pg.cleanup();
      }
      if (offset < pages) {
        resume = { direction, offset, skipped };
        const label = direction > 0 ? "الموضع التالي" : "الموضع السابق";
        status.textContent =
          "لم يظهر تطابق في الصفحات المفحوصة. اضغط «" +
          label +
          "» لمتابعة البحث.";
      } else {
        resume = null;
        select(direction > 0 || !ranges.length ? 0 : ranges.length - 1);
        if (!ranges.length)
          status.textContent =
            "لم نجد تطابقًا في النص المتاح للبحث في الملف." +
            (skipped
              ? " صفحات تعذّر فحص نصها " + skipped + " من " + pages + "."
              : "");
      }
    }
    async function run(action) {
      if (busy || signal.aborted) return;
      busy = true;
      controls();
      try {
        await action();
      } catch {
        if (!signal.aborted)
          status.textContent = "تعذّر عرض الصفحة. يمكنك فتح الملف الأصلي.";
      } finally {
        busy = false;
        input.value = current;
        controls();
      }
    }
    get("Prev").onclick = () => run(() => show(current - 1));
    get("Next").onclick = () => run(() => show(current + 1));
    input.onchange = () => {
      const n = input.valueAsNumber;
      if (input.checkValidity() && Number.isInteger(n) && n !== current)
        run(() => show(n));
      else input.value = current;
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
    };
    get("FindPrev").onclick = () => run(() => seek(-1));
    get("Find").onclick = () => run(() => seek(1));
    get("Toggle").onclick = () => {
      const off = pane.classList.toggle("pdfUnmarked");
      get("Toggle").setAttribute("aria-pressed", String(!off));
      get("Toggle").textContent = off ? "إظهار التظليل" : "إخفاء التظليل";
    };
    function resize(by) {
      zoom = Math.min(4, Math.max(1, zoom + by));
      view.style.setProperty("--pdf-zoom", zoom);
      center();
      controls();
    }
    get("Plus").onclick = () => resize(0.5);
    get("Minus").onclick = () => resize(-0.5);
    await show(initial);
    if (
      page == null &&
      targets.length &&
      !ranges.length &&
      pages > 1 &&
      pages <= 12
    )
      await run(seek);
    signal.throwIfAborted();
    return pane;
  } catch (error) {
    signal.removeEventListener("abort", close);
    close();
    throw error;
  }
}
