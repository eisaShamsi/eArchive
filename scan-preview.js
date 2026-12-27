import { locate } from "./page-layout.js";
import { layoutFor, paintMatch, aligned } from "./scan-marks.js";

// Render our own page layer instead of guessing the reader iframe's zoom,
// page offsets or line breaks. Never draw if the source disagrees with OCR.
export async function markedScan({ hit, groups }, signal) {
  const book = await layoutFor(hit.volume, signal);
  const page = book.pages.find((p) => p.page === hit.page);
  if (!page) return;
  const matches = await locate(
    book,
    groups.map((g) => [g.term, ...g.aliases]),
    {
      from: hit.page,
      to: hit.page,
      signal,
    },
  );
  if (!matches.length) return;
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
    </div>`;
  const get = (s) => pane.querySelector("." + s);
  const ink = get("inlineInk"),
    viewport = get("inlineViewport");
  get("inlineSheet").prepend(scan);
  let active = 0;
  function center() {
    const r = matches[active].box;
    viewport.scrollTop =
      ((r.y + r.height / 2) * scan.clientHeight) / page.h -
      viewport.clientHeight / 2;
  }
  function draw() {
    const current = matches[active];
    ink.replaceChildren();
    for (const match of matches.slice(0, 500))
      if (match !== current) paintMatch(ink, match, false);
    paintMatch(ink, current, true);
    const name = document.createElement("bdi");
    name.textContent = current.label;
    const description = current.split
      ? "كلمة متفرقة من التسمية"
      : current.wrapped
        ? "مطابقة ممتدة على سطرين أو أكثر"
        : "التسمية المطابقة";
    get("inlineCaption").replaceChildren(
      description + " · ",
      name,
      " · الصورة " + hit.page,
    );
    get("step").textContent = active + 1 + " / " + matches.length;
    get("prior").disabled = active === 0;
    get("next").disabled = active === matches.length - 1;
    center();
  }
  get("prior").onclick = () => {
    active--;
    draw();
  };
  get("next").onclick = () => {
    active++;
    draw();
  };
  get("toggle").onclick = (e) => {
    ink.hidden = !ink.hidden;
    e.currentTarget.textContent = ink.hidden
      ? "إظهار التظليل"
      : "إخفاء التظليل";
    e.currentTarget.setAttribute("aria-pressed", String(!ink.hidden));
    if (!ink.hidden) center();
  };
  if (matches.length === 1) {
    get("prior").hidden = get("next").hidden = get("step").hidden = true;
  }
  const observer = new ResizeObserver(center);
  observer.observe(viewport);
  observer.observe(scan);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  draw();
  return pane;
}
