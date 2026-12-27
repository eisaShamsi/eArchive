import { matchingRanges } from "./position-links.js";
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
  if (!pages.some((p) => p.text.trim())) throw Error("No public text");
  const hits = [];
  const max = 3000;
  let total = 0;
  for (const [index, p] of pages.entries()) {
    p.ranges = matchingRanges(p.text, labels, max - total);
    p.start = total;
    for (let i = 0; i < p.ranges.length; i++) hits.push(index);
    total += p.ranges.length;
  }
  const withText = pages.filter((p) => p.text.trim()).length;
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
    <button type="button" class="ocrHide" aria-pressed="true">إخفاء التظليل</button>
  </div>
  <pre class="ocrPaper" dir="auto" tabindex="0"></pre>
  <a class="ocrOriginal" target="_blank" rel="noopener noreferrer"></a>
  <small class="ocrCredit"></small>`;
  const find = (c) => pane.querySelector("." + c);
  const paper = find("ocrPaper"),
    select = find("pageNumber"),
    status = find("ocrStatus");
  find("ocrIntro").textContent = isGulf
    ? "نص مستخرج آليًا متاح في " +
      withText +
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
  if (!isGulf) find("ocrNav").hidden = true;
  for (const [i, p] of pages.entries())
    select.add(
      new Option(
        String(p.number) +
          (p.ranges.length ? " (" + p.ranges.length + ")" : ""),
        i,
      ),
    );
  let current = -1,
    active = -1;
  const position = (pageIndex, hitIndex) => {
    if (pageIndex < 0 || pageIndex >= pages.length) return;
    const p = pages[pageIndex];
    active = hitIndex ?? (p.ranges.length ? p.start : -1);
    if (current !== pageIndex) {
      current = pageIndex;
      select.value = String(current);
      paper.setAttribute(
        "aria-label",
        isGulf ? "نص الصفحة " + p.number : "نص الوثيقة",
      );
      paper.replaceChildren();
      let from = 0;
      for (const { start, end } of p.ranges) {
        const mark = document.createElement("mark");
        mark.textContent = p.text.slice(start, end);
        paper.append(p.text.slice(from, start), mark);
        from = end;
      }
      paper.append(
        p.text.trim()
          ? p.text.slice(from)
          : "لم ينشر الأرشيف نصًا لهذه الصفحة. يمكنك فتح الصورة الأصلية.",
      );
      find("ocrOriginal").href = p.url;
      paper.scrollTop = 0;
    }
    find("pagePrev").disabled = !current;
    find("pageNext").disabled = current === pages.length - 1;
    find("hitPrev").disabled = (active < 0 ? p.start : active) === 0;
    find("hitNext").disabled = (active < 0 ? p.start : active + 1) >= total;
    for (const name of ["hitPrev", "hitNext", "ocrHide"])
      find(name).hidden = !total;
    status.textContent = !total
      ? labels.length
        ? "لم نجد العبارة في النص المتاح."
        : ""
      : (active < 0 ? "لا تطابق في هذه الصفحة" : "الموضع " + (active + 1)) +
        " من " +
        total +
        (total === max ? " أو أكثر" : "");
    paper.querySelector("mark[aria-current]")?.removeAttribute("aria-current");
    const node =
      active >= 0 ? paper.querySelectorAll("mark")[active - p.start] : null;
    if (node) {
      node.setAttribute("aria-current", "true");
      paper.scrollTop +=
        node.getBoundingClientRect().top -
        paper.getBoundingClientRect().top -
        paper.clientHeight / 3;
    }
  };
  find("pagePrev").onclick = () => position(current - 1);
  find("pageNext").onclick = () => position(current + 1);
  select.onchange = () => position(Number(select.value));
  const step = (delta) => {
    const next =
      active >= 0
        ? active + delta
        : pages[current].start + (delta < 0 ? -1 : 0);
    if (hits[next] != null) position(hits[next], next);
  };
  find("hitPrev").onclick = () => step(-1);
  find("hitNext").onclick = () => step(1);
  find("ocrHide").onclick = (e) => {
    const hidden = paper.classList.toggle("ocrPlain");
    e.currentTarget.setAttribute("aria-pressed", String(!hidden));
    e.currentTarget.textContent = hidden ? "إظهار التظليل" : "إخفاء التظليل";
  };
  const requested = pages.findIndex(
    (p) => p.number === (source.page || preferred),
  );
  position(
    requested >= 0
      ? requested
      : (hits[0] ?? pages.findIndex((p) => p.text.trim())),
  );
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
