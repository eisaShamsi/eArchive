import { highlightTools, matchLabels } from "./highlight-tools.js";
import { rangeMatcher } from "./position-links.js";
import "./text-reader.css";

export async function boundedText(url, signal, limit = 16 * 1024 * 1024) {
  const res = await fetch(url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
  });
  if (
    !res.ok ||
    !res.body ||
    Number(res.headers.get("content-length")) > limit
  ) {
    await res.body?.cancel();
    throw Error("Source unavailable");
  }
  const stream = res.body.getReader(),
    decoder = new TextDecoder();
  let total = 0,
    text = "";
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await stream.cancel();
      throw Error("Source too large");
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

export function gulfText(data, source) {
  if (
    data?.isPublished !== true ||
    data.pieceId !== source.id ||
    data.language !== source.lang ||
    data.documentType !== "file" ||
    !Array.isArray(data.pages) ||
    data.pages.length > 10000
  )
    throw Error("Unexpected edition");
  const seen = new Set();
  return data.pages
    .map((row) => {
      const n = row.pageNumber;
      if (
        !Number.isSafeInteger(n) ||
        n < 1 ||
        seen.has(n) ||
        (row.id && row.id !== source.id + "-" + n)
      )
        throw Error("Invalid page");
      seen.add(n);
      return {
        number: n,
        text: typeof row.ocrToShow === "string" ? row.ocrToShow : "",
        url: source.url + "?page=" + n,
      };
    })
    .sort((a, b) => a.number - b.number);
}

function diplomaticText(xml, source) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error("Unsafe TEI");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw Error("Invalid TEI");
  const entry = Array.from(
    doc.getElementsByTagNameNS("http://www.tei-c.org/ns/1.0", "div"),
  ).find(
    (n) =>
      n.getAttribute("type") === "document" &&
      n.getAttribute("xml:id") === source.id,
  );
  if (!entry) throw Error("Missing document");
  for (const note of entry.querySelectorAll("note")) {
    note.prepend(" ");
    note.append(" ");
  }
  for (const node of entry.querySelectorAll(
    "p,head,dateline,closer,opener,item",
  ))
    node.append("\n");
  return [{ number: 1, text: entry.textContent.trim(), url: source.url }];
}

// Never combine words across pages. A catalogue-only match opens the reader
// with an explicit notice if no contiguous name occurs in the source text.
function render(pane, pages, source, labels, preferred) {
  const isGulf = source.kind === "agda";
  const firstText = pages.findIndex((p) => p.text.trim());
  if (firstText < 0) throw Error("No public text");
  const requested = pages.findIndex(
    (p) => p.number === (source.page || preferred),
  );
  pane.innerHTML = `<div class="ocrIntro"></div>
  <div class="ocrNav">
    <button type="button" class="pagePrev">الصفحة السابقة</button>
    <label>الصفحة <select class="pageNumber"></select></label>
    <button type="button" class="pageNext">الصفحة التالية</button>
  </div>
  <div class="ocrTools">
    <button type="button" class="hitPrev">الموضع السابق</button>
    <span role="status" class="ocrStatus"></span>
    <button type="button" class="hitNext">الموضع التالي</button>
    <label class="ocrJump">انتقل إلى الموضع <input type="number" dir="ltr" min="1" inputmode="numeric"></label>
    <button type="button" class="ocrHide" aria-pressed="true">إخفاء التظليل</button>
  </div>
  <pre class="ocrPaper" dir="auto" tabindex="0"></pre>
  <p class="ocrEmpty" hidden>لم ينشر الأرشيف نصًا لهذه الصفحة. يمكنك فتح الصورة الأصلية.</p>
  <a class="ocrOriginal" target="_blank" rel="noopener noreferrer"></a>
  <small class="ocrCredit"></small>`;
  const find = (c) => pane.querySelector("." + c);
  const paper = find("ocrPaper"),
    select = find("pageNumber"),
    status = find("ocrStatus"),
    jump = find("ocrJump").querySelector("input");
  const tools = highlightTools({ labels, onChange: refresh });
  find("ocrIntro").after(tools.element);
  if (source.kind === "file") {
    for (const name of ["ocrIntro", "ocrOriginal", "ocrCredit"])
      find(name).hidden = true;
  } else {
    find("ocrIntro").textContent = isGulf
      ? "نص مستخرج آليًا متاح في " +
        pages.filter((p) => p.text.trim()).length +
        " من " +
        pages.length +
        " صفحة. قد تخطئ القراءة الآلية. راجع الصورة الأصلية."
      : "نص الوثيقة من مجموعة العلاقات الخارجية للولايات المتحدة (FRUS).";
    find("ocrOriginal").textContent = isGulf
      ? "فتح الصفحة الأصلية في الأرشيف ↗"
      : "فتح الوثيقة الأصلية ↗";
    find("ocrCredit").textContent = isGulf
      ? "© الأرشيف والمكتبة الوطنية لدولة الإمارات العربية المتحدة، عبر الأرشيف الرقمي للخليج العربي. للبحث الشخصي والتعليم غير التجاري."
      : "Office of the Historian, U.S. Department of State";
  }
  find("ocrNav").hidden = !isGulf;
  // Store offsets compactly, in blocks (8 bytes per hit). Limit the marks
  // painted at once, never the searchable pages or the reachable matches.
  const block = 1024,
    offsets = [];
  let total = 0,
    current = -1,
    active = -1,
    painted = -1,
    marks = [];
  const position = (pageIndex, hitIndex) => {
    if (pageIndex < 0 || pageIndex >= pages.length) return;
    const p = pages[pageIndex];
    active = hitIndex ?? (p.count ? p.start : -1);
    const start =
      p.start + Math.floor(Math.max(0, active - p.start) / block) * block;
    const end = Math.min(start + block, p.start + p.count);
    if (current !== pageIndex || painted !== start) {
      current = pageIndex;
      painted = start;
      select.value = String(current);
      paper.setAttribute(
        "aria-label",
        isGulf ? "نص الصفحة " + p.number : "نص الوثيقة",
      );
      const content = document.createDocumentFragment();
      marks = [];
      let from = 0;
      for (let i = start; i < end; i++) {
        const chunk = offsets[Math.floor(i / block)],
          j = (i % block) * 2;
        const a = chunk[j],
          b = chunk[j + 1];
        const mark = document.createElement("mark");
        mark.className = "evidenceMark";
        mark.textContent = p.text.slice(a, b);
        marks.push(mark);
        content.append(p.text.slice(from, a), mark);
        from = b;
      }
      // Keep interface notices separate from the original transcription.
      paper.hidden = !p.text.trim();
      find("ocrEmpty").hidden = !paper.hidden;
      content.append(p.text.slice(from));
      paper.replaceChildren(content);
      if (p.url) find("ocrOriginal").href = p.url;
      paper.scrollTop = 0;
    }
    find("pagePrev").disabled = !current;
    find("pageNext").disabled = current === pages.length - 1;
    find("hitPrev").disabled = (active < 0 ? p.start : active) === 0;
    find("hitNext").disabled = (active < 0 ? p.start : active + 1) >= total;
    for (const name of ["hitPrev", "hitNext", "ocrHide"])
      find(name).hidden = !total;
    find("ocrJump").hidden = total < 2;
    jump.value = active >= 0 ? String(active + 1) : "";
    status.textContent = !total
      ? !tools.labels.length
        ? ""
        : tools.mode === "words"
          ? "لم نجد كلمات التأشير في النص المتاح."
          : "لم نجد العبارة في النص المتاح. يمكنك اختيار «أيّ كلمة من العبارة»."
      : active < 0
        ? "لا تطابق في هذه الصفحة. مجموع المواضع " + total
        : "الموضع " +
          (active + 1) +
          " من " +
          total +
          (p.count > block
            ? " · تظهر مواضع الصفحة من " + (start + 1) + " إلى " + end
            : "");
    paper.querySelector("mark[aria-current]")?.removeAttribute("aria-current");
    const node = marks[active - start];
    if (node) {
      node.setAttribute("aria-current", "true");
      paper.scrollTop +=
        node.getBoundingClientRect().top -
        paper.getBoundingClientRect().top -
        paper.clientHeight / 3;
    }
  };
  function refresh({ labels, mode, custom = false, selected = false }) {
    const match = rangeMatcher(matchLabels(labels, mode), mode);
    total = offsets.length = 0;
    const options = document.createDocumentFragment();
    for (const [index, p] of pages.entries()) {
      p.start = total;
      for (const { start, end } of match(p.text)) {
        const j = (total % block) * 2;
        if (!j) offsets.push(new Uint32Array(block * 2));
        const chunk = offsets.at(-1);
        chunk[j] = start;
        chunk[j + 1] = end;
        total++;
      }
      p.count = total - p.start;
      options.append(
        new Option(
          String(p.number) + (p.count ? " (" + p.count + ")" : ""),
          index,
        ),
      );
    }
    select.replaceChildren(options);
    jump.max = String(total);
    painted = -1;
    const original = !custom && !selected && mode === "auto";
    const target = original && requested >= 0 ? requested : current;
    const first = pages.findIndex((p) => p.count);
    position(
      target >= 0 &&
        (pages[target].count || first < 0 || (original && requested >= 0))
        ? target
        : first >= 0
          ? first
          : firstText,
    );
  }
  find("pagePrev").onclick = () => position(current - 1);
  find("pageNext").onclick = () => position(current + 1);
  select.onchange = () => position(Number(select.value));
  const go = (next) => {
    if (next >= 0 && next < total)
      position(
        pages.findIndex((p) => next < p.start + p.count),
        next,
      );
  };
  const step = (delta) =>
    go(
      active >= 0
        ? active + delta
        : pages[current].start + (delta < 0 ? -1 : 0),
    );
  find("hitPrev").onclick = () => step(-1);
  find("hitNext").onclick = () => step(1);
  jump.onchange = () => {
    if (jump.checkValidity() && Number.isInteger(jump.valueAsNumber))
      go(jump.valueAsNumber - 1);
    else jump.value = active >= 0 ? String(active + 1) : "";
  };
  jump.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      jump.blur();
    }
  };
  find("ocrHide").onclick = (e) => {
    const hidden = paper.classList.toggle("ocrPlain");
    e.currentTarget.setAttribute("aria-pressed", String(!hidden));
    e.currentTarget.textContent = hidden ? "إظهار التظليل" : "إخفاء التظليل";
  };
  refresh(tools);
}

export function renderTextFile(pane, value, labels) {
  render(pane, [{ number: 1, text: value }], { kind: "file" }, labels);
}

export function addTextReader(host, source, labels, signal, preferred) {
  const button = document.createElement("button"),
    pane = document.createElement("section");
  button.type = "button";
  button.className = "readVolume";
  const open = source.kind === "agda" ? "فتح قارئ المجلد" : "فتح قارئ الوثيقة";
  button.textContent = open;
  button.setAttribute("aria-expanded", "false");
  pane.className = "ocrVolume";
  pane.hidden = true;
  host.append(button, pane);
  let loaded = false;
  button.onclick = async () => {
    pane.hidden = loaded && !pane.hidden;
    button.setAttribute("aria-expanded", String(!pane.hidden));
    button.textContent = pane.hidden ? open : "إغلاق القارئ";
    if (pane.hidden || loaded) return;
    loaded = true;
    pane.textContent = "جارٍ تحميل نص الوثيقة من الأرشيف…";
    try {
      const raw = await boundedText(
        source.api,
        AbortSignal.any([signal, AbortSignal.timeout(40000)]),
      );
      signal.throwIfAborted();
      const pages =
        source.kind === "agda"
          ? gulfText(JSON.parse(raw).data, source)
          : diplomaticText(raw, source);
      render(pane, pages, source, labels, preferred);
    } catch {
      if (signal.aborted) return;
      loaded = false;
      pane.textContent =
        "تعذّر تحميل نص منشور لهذه الوثيقة. افتح المصدر الأصلي أو أعد المحاولة.";
      button.textContent = "إعادة تحميل النص";
      button.setAttribute("aria-expanded", "true");
    }
  };
}
