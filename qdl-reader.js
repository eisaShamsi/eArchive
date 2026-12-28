import { fold } from "./catalogue-text.js";
import { highlightTools } from "./highlight-tools.js";
import { locate } from "./page-layout.js";
import { aligned, paintMatch } from "./scan-marks.js";
import { boundedText } from "./text-reader.js";
import "./search-scope.css";
import "./qdl-reader.css";

const site = "https://www.qdl.qa";
const archive =
  /^https:\/\/www\.qdl\.qa\/(?:en|ar)\/archive(\/81055\/vdc_\d{1,24}\.0x[0-9a-f]{1,16})\/?(?:[?#].*)?$/i;
const scanPath =
  /^81055\/vdc_\d{1,24}\.0x[0-9a-f]{1,16}\/[a-z0-9_().-]{1,240}\.jp2$/i;
const official = (path) => site + "/en/universal-viewer" + path;

// QDL's page identifiers are not page numbers. Use the sequence supplied
// by the library, never the filename or an inferred hexadecimal offset.
function filmstrip(html, path) {
  const json = html.match(
    /QDL\.filmstrip\.navItems\s*=\s*(\[[\s\S]*?\])\s*;/,
  )?.[1];
  // A parent volume provides thumbnails instead of a filmstrip. Its
  // lazily loaded images use data-original after the initial few leaves.
  if (!json) {
    const template = document.createElement("template");
    template.innerHTML = html.replace(/(\s)style\s*=/gi, "$1data-qdl-style=");
    const pages = Array.from(
      template.content.querySelectorAll("a.catalogue-nav-item-img"),
      (a) => {
        const img = a.querySelector("img");
        const source =
          img?.getAttribute("data-original") || img?.getAttribute("src");
        const prefix = "https://iiif.qdl.qa/iiif/images/";
        const imagePath = source?.startsWith(prefix)
          ? source.slice(prefix.length).split("/full/")[0]
          : "";
        const urlPath = archive.exec(site + a.getAttribute("href"))?.[1];
        return { urlPath, imagePath };
      },
    );
    if (
      !pages.length ||
      pages.length > 10000 ||
      !pages[0].imagePath.startsWith(path.slice(1) + "/")
    )
      throw Error("Missing catalogue sequence");
    return { pages, index: 0 };
  }
  const pages = JSON.parse(json);
  if (!Array.isArray(pages) || !pages.length || pages.length > 10000)
    throw Error("Missing sequence");
  let index = pages.findIndex((p) => p?.urlPath === path);
  if (index < 0) {
    // Some catalogue links identify the whole volume.
    index = pages.findIndex(
      (p) =>
        p?.current === true && p.imagePath?.startsWith(path.slice(1) + "/"),
    );
  }
  if (index < 0) throw Error("Page unavailable");
  return { pages, index };
}

// The official "Apply page layout" view exposes positioned ALTO words.
// Only read numeric pixel values and normalized tokens from an inert
// template. Never insert the library's HTML or styles into the live page.
function transcription(html, number) {
  const template = document.createElement("template");
  template.innerHTML = html.replace(/(\s)style\s*=/gi, "$1data-qdl-style=");
  const root = template.content.querySelector("#transcription-document");
  // The research page forbids inline CSS. Read only the four numeric
  // coordinates as data, without applying any external style declarations.
  function dimensions(node) {
    const box = {};
    for (const field of (node.getAttribute("data-qdl-style") || "").split(
      ";",
    )) {
      const match = field
        .trim()
        .match(/^(left|top|width|height)\s*:\s*(\d+(?:\.\d+)?)px$/);
      if (match) box[match[1]] = Number(match[2]);
    }
    return box;
  }
  if (!root) return;
  const { width: w, height: h } = dimensions(root);
  if (!(w > 0 && h > 0)) return;
  const rows = [];
  let initial = true;
  for (const node of root.querySelectorAll("p,br,span")) {
    if (node.tagName !== "SPAN") {
      initial = true;
      continue;
    }
    const { left: x, top: y, width, height } = dimensions(node);
    if (!(
      x >= 0 &&
      y >= 0 &&
      width > 0 &&
      height > 0 &&
      x + width <= w &&
      y + height <= h
    )) {
      rows.push({ initial: true, id: null });
      initial = true;
      continue;
    }
    const rect = { x, y, width, height };
    const tokens = fold(node.textContent).split(" ").filter(Boolean);
    for (const token of tokens) {
      rows.push({
        ...rect,
        initial,
        id: node.classList.contains("alto-text") ? token : null,
      });
      initial = false;
    }
  }
  if (rows.length) return { w, h, rows, page: number };
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  if (tag === "button") node.type = "button";
  return node;
}

// The library permits display of IIIF images but does not consistently
// grant pixel access (CORS). Display directly and never read the bitmap.
async function scan(path, signal, number) {
  const img = el("img");
  img.alt = "مكتبة قطر الرقمية، الصورة " + number;
  img.referrerPolicy = "no-referrer";
  const stop = () => img.removeAttribute("src");
  signal.addEventListener("abort", stop, { once: true });
  img.src =
    "https://iiif.qdl.qa/iiif/images/" + path + "/full/1600,/0/default.jpg";
  try {
    await img.decode();
    signal.throwIfAborted();
    return img;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

export function addQdlReader(host, url, labels = [], signal) {
  const path = archive.exec(url)?.[1];
  if (!path || signal?.aborted) return false;
  const button = el("button", "فتح قارئ المجلد", "readVolume");
  const pane = el("div", null, "qdlReader ocrVolume");
  const link = el("a", "فتح القارئ في مكتبة قطر الرقمية ↗", "nativeReader");
  link.href = official(path);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const status = el("div", null, "ocrStatus");
  status.setAttribute("role", "status");
  const nav = el("div", null, "ocrNav");
  const prev = el("button", "السابق"),
    next = el("button", "التالي");
  const list = el("select");
  list.setAttribute("aria-label", "رقم الصورة");
  nav.append(prev, list, next);
  const tools = el("div", null, "ocrTools");
  const previous = el("button", "الموضع السابق"),
    jump = el("button", "الموضع التالي"),
    toggle = el("button", "إخفاء التأشير");
  const zoom = el("button", "تكبير الصورة");
  tools.append(previous, jump, toggle, zoom);
  const viewport = el("div", null, "qdlViewport");
  viewport.dir = "ltr";
  viewport.tabIndex = 0;
  viewport.setAttribute("aria-label", "صورة الوثيقة");
  const sheet = el("div", null, "qdlSheet");
  const ink = el("div", null, "inlineInk");
  ink.setAttribute("aria-hidden", "true");
  viewport.append(sheet);
  pane.append(
    nav,
    status,
    tools,
    viewport,
    el(
      "small",
      "الصور والنصوص من مكتبة قطر الرقمية. تُطبّق شروط الاستخدام الواردة في سجل المصدر.",
      "ocrCredit",
    ),
  );
  host.append(button, pane, link);
  pane.hidden = nav.hidden = tools.hidden = viewport.hidden = true;
  button.setAttribute("aria-expanded", "false");
  let pages, controller, find;
  const options = labels.length
    ? highlightTools({
        labels,
        scan: true,
        initialMode: "phrase",
        onChange: () => find?.(),
      })
    : null;
  if (options) {
    options.element.hidden = true;
    tools.before(options.element);
  }
  signal?.addEventListener("abort", () => controller?.abort(), { once: true });

  // Nothing is fetched until the reader opens. Only the displayed page
  // is requested, and search terms and variants never leave the device.
  async function show(index) {
    controller?.abort();
    find = null;
    if (options) options.element.hidden = true;
    const request = (controller = new AbortController());
    const limited = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(30000),
    ]);
    tools.hidden = viewport.hidden = true;
    sheet.replaceChildren();
    ink.replaceChildren();
    status.textContent = "جارٍ تحميل الصورة من مكتبة قطر الرقمية…";
    try {
      if (!pages) {
        const html = await boundedText(
          site + "/en/archive" + path,
          limited,
          8 * 1024 * 1024,
        );
        limited.throwIfAborted();
        const strip = filmstrip(html, path);
        pages = strip.pages;
        index = strip.index;
        pages.forEach((_, i) =>
          list.add(new Option("الصورة " + (i + 1) + " من " + pages.length, i)),
        );
        nav.hidden = pages.length < 2;
      }
      list.selectedIndex = index;
      prev.disabled = index === 0;
      next.disabled = index === pages.length - 1;
      link.href = official(path);
      const p = pages[index];
      if (
        typeof p?.urlPath !== "string" ||
        archive.exec(site + "/en/archive" + p.urlPath)?.[1] !== p.urlPath ||
        typeof p.imagePath !== "string" ||
        !scanPath.test(p.imagePath)
      )
        throw Error("Invalid page");
      link.href = official(p.urlPath);
      const layout = labels.length
        ? boundedText(
            site + "/get-transcription-page-layout" + p.urlPath,
            limited,
            4 * 1024 * 1024,
          )
            .then((html) => transcription(html, index + 1))
            .catch(() => null)
        : null;
      const img = await scan(p.imagePath, limited, index + 1);
      limited.throwIfAborted();
      sheet.append(img, ink);
      viewport.hidden = tools.hidden = false;
      viewport.scrollTop = viewport.scrollLeft = 0;
      previous.hidden = jump.hidden = toggle.hidden = true;
      status.textContent = labels.length
        ? "جارٍ مطابقة الكلمات داخل الصورة…"
        : "";
      const page = await layout;
      request.signal.throwIfAborted();
      if (!page || !aligned(img, page)) {
        status.textContent = labels.length
          ? "لا تتوفر لهذه الصورة إحداثيات موثوقة للتأشير."
          : "";
        return;
      }
      const book = {
        pages: [page],
        lookup: async (terms) => new Map(terms.map((t) => [t, t])),
      };
      let active = 0,
        hits = [],
        ticket = 0;
      function draw() {
        ink.replaceChildren();
        if (!hits.length) {
          status.textContent =
            "لم نطابق التسمية بهذه الخيارات في الصورة. جرّب صيغة أخرى أو راجع الأصل.";
          previous.hidden = jump.hidden = toggle.hidden = true;
          return;
        }
        toggle.hidden = false;
        for (const h of hits.slice(0, 500))
          if (h !== hits[active]) paintMatch(ink, h, false);
        paintMatch(ink, hits[active], true);
        const rect = hits[active].box;
        viewport.scrollTop =
          ((rect.y + rect.height / 2) * sheet.clientHeight) / page.h -
          viewport.clientHeight / 2;
        viewport.scrollLeft =
          ((rect.x + rect.width / 2) * sheet.clientWidth) / page.w -
          viewport.clientWidth / 2;
        status.textContent =
          "الموضع " +
          (active + 1) +
          " من " +
          hits.length +
          " في هذه الصورة · " +
          (hits[active].split ? "كلمة منفردة · " : "") +
          hits[active].label +
          ". تحقّق من الأصل.";
        previous.hidden = jump.hidden = ink.hidden || hits.length < 2;
        toggle.setAttribute("aria-pressed", String(!ink.hidden));
        toggle.textContent = ink.hidden ? "إظهار التأشير" : "إخفاء التأشير";
      }
      options.element.hidden = false;
      previous.onclick = () => {
        active = (active + hits.length - 1) % hits.length;
        draw();
      };
      jump.onclick = () => {
        active = (active + 1) % hits.length;
        draw();
      };
      toggle.onclick = () => {
        ink.hidden = !ink.hidden;
        draw();
      };
      find = async () => {
        const current = ++ticket;
        ink.replaceChildren();
        previous.hidden = jump.hidden = toggle.hidden = true;
        try {
          const found = await locate(book, [options.labels], {
            mode: options.mode,
            signal: request.signal,
          });
          if (request.signal.aborted || current !== ticket) return;
          hits = found;
          active = 0;
          draw();
        } catch {
          if (!request.signal.aborted && current === ticket)
            status.textContent = "تعذّرت مطابقة النص مع الصورة. جرّب صيغة أخرى.";
        }
      };
      await find();
    } catch {
      if (!request.signal.aborted) {
        request.abort();
        status.textContent =
          "تعذّر عرض هذه الصفحة هنا. جرّب القارئ في مكتبة قطر الرقمية.";
      }
    }
  }
  zoom.onclick = () => {
    zoom.textContent = sheet.classList.toggle("qdlZoom")
      ? "تصغير الصورة"
      : "تكبير الصورة";
    const hit = ink.querySelector(".pvCurrent");
    if (hit && !ink.hidden) {
      viewport.scrollTop = hit.offsetTop - viewport.clientHeight / 2;
      viewport.scrollLeft = hit.offsetLeft - viewport.clientWidth / 2;
    }
  };
  list.onchange = () => show(list.selectedIndex);
  prev.onclick = () => show(list.selectedIndex - 1);
  next.onclick = () => show(list.selectedIndex + 1);
  button.onclick = () => {
    if (signal?.aborted) return;
    pane.hidden = !pane.hidden;
    button.setAttribute("aria-expanded", String(!pane.hidden));
    button.textContent = pane.hidden ? "فتح قارئ المجلد" : "إغلاق قارئ المجلد";
    if (pane.hidden) controller?.abort();
    else show(list.selectedIndex);
  };
  return true;
}
