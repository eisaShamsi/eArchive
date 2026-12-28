import { locate } from "./page-layout.js";
import { layoutFor, paintMatch, aligned } from "./scan-marks.js";
import { highlightTools } from "./highlight-tools.js";

// Render our own page layer instead of guessing the reader iframe's zoom,
// page offsets or line breaks. Never draw if the source disagrees with OCR.
export async function markedScan({ hit, groups }, signal) {
  const book = await layoutFor(hit.volume, signal);
  const page = book.pages.find((p) => p.page === hit.page);
  if (!page) return;
  const original = groups.map((g) => [g.term, ...g.aliases]);
  const scan = document.createElement("img");
  scan.alt = "الصورة " + hit.page + " من المصدر";
  scan.referrerPolicy = "no-referrer";
  signal.throwIfAborted();
  scan.src = page.image;
  await scan.decode();
  signal.throwIfAborted();
  if (!aligned(scan, page)) return;
  const pane = document.createElement("div");
  pane.className = "inlinePage";
  pane.innerHTML = `<div class="inlineCaption" aria-live="polite"></div>
    <div class="inlineViewport" dir="ltr" tabindex="0" aria-label="صورة الصفحة مع مواضع البحث">
      <div class="inlineSheet"><div class="inlineInk" aria-hidden="true"></div></div>
    </div>
    <div class="inlineTools">
      <button type="button" class="prior">السابق</button>
      <bdi class="step" dir="ltr"></bdi>
      <button type="button" class="next">التالي</button>
      <button type="button" class="toggle" aria-pressed="true">إخفاء التظليل</button>
      <button type="button" class="zoom" aria-pressed="false">تكبير الموضع</button>
    </div>`;
  const get = (s) => pane.querySelector("." + s);
  const ink = get("inlineInk"),
    viewport = get("inlineViewport");
  get("inlineSheet").prepend(scan);
  let active = 0,
    matches = [],
    revision = 0;
  function center() {
    if (!matches[active] || !scan.clientWidth) return;
    const r = matches[active].box;
    viewport.scrollTop =
      ((r.y + r.height / 2) * scan.clientHeight) / page.h -
      viewport.clientHeight / 2;
    viewport.scrollLeft =
      ((r.x + r.width / 2) * scan.clientWidth) / page.w -
      viewport.clientWidth / 2;
  }
  function draw() {
    const current = matches[active];
    ink.replaceChildren();
    get("prior").hidden =
      get("next").hidden =
      get("step").hidden =
        matches.length < 2;
    get("toggle").hidden = !current;
    if (!current) {
      get("inlineCaption").textContent =
        "لم نحدّد موضعًا بهذه الخيارات في الصورة " +
        hit.page +
        ". جرّب تسمية أخرى من خيارات التأشير.";
      return;
    }
    for (const match of matches.slice(0, 500))
      if (match !== current) paintMatch(ink, match, false);
    paintMatch(ink, current, true);
    const name = document.createElement("bdi");
    name.textContent = current.label;
    const description = current.split
      ? "كلمة منفردة من التسمية"
      : current.wrapped
        ? "مطابقة ممتدة على سطرين أو أكثر"
        : "التسمية المطابقة";
    get("inlineCaption").replaceChildren(
      description + " · ",
      name,
      " · الصورة " + hit.page,
      matches.length > 500 ? " · تُعرض أول 500 علامة والموضع الحالي." : "",
    );
    get("step").textContent = active + 1 + " / " + matches.length;
    get("prior").disabled = active === 0;
    get("next").disabled = active === matches.length - 1;
    center();
  }
  async function find({ labels, mode, custom, selected }) {
    const key = ++revision;
    ink.replaceChildren();
    matches = [];
    active = 0;
    get("prior").disabled = get("next").disabled = true;
    try {
      const results = await locate(
        book,
        custom || selected ? [labels] : original,
        { mode, from: hit.page, to: hit.page, signal },
      );
      if (key !== revision || signal.aborted) return;
      matches = results;
      draw();
    } catch {
      if (key !== revision || signal.aborted) return;
      draw();
      get("inlineCaption").textContent =
        "تعذّرت مطابقة الكلمات. حاول مجددًا أو افتح قارئ المجلد.";
    }
  }
  const options = highlightTools({
    labels: original.flat(),
    scan: true,
    initialMode: hit.quoted ? "phrase" : "auto",
    onChange: find,
  });
  pane.prepend(options.element);
  get("prior").onclick = () => {
    if (active > 0) {
      active--;
      draw();
    }
  };
  get("next").onclick = () => {
    if (active + 1 < matches.length) {
      active++;
      draw();
    }
  };
  get("toggle").onclick = (e) => {
    ink.hidden = !ink.hidden;
    e.currentTarget.textContent = ink.hidden
      ? "إظهار التظليل"
      : "إخفاء التظليل";
    e.currentTarget.setAttribute("aria-pressed", String(!ink.hidden));
    if (!ink.hidden) center();
  };
  get("zoom").onclick = (e) => {
    const large = get("inlineSheet").classList.toggle("inlineZoom");
    e.currentTarget.textContent = large ? "حجم الصفحة" : "تكبير الموضع";
    e.currentTarget.setAttribute("aria-pressed", String(large));
    center();
  };
  const observer = new ResizeObserver(center);
  observer.observe(viewport);
  observer.observe(scan);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  await find(options);
  return pane;
}
