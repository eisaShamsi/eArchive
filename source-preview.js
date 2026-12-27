import { addQdlReader } from "./qdl-reader.js";
import "./source-preview.css";
import { safe } from "./sources.js";
import { textSource, archiveLink } from "./reader-links.js";
import { addTextReader } from "./text-reader.js";
import { markedExcerpt } from "./position-links.js";
import { publisherDownload } from "./local-ocr.js";
import { fileKind } from "./file-media.js";
import { archiveDownloads } from "./archive-downloads.js";

const active = new WeakMap();
const unavailable = "تعذّر عرض الملف هنا. يمكنك فتحه لدى المصدر.";
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}
function link(url, title, download = false) {
  const a = element("a", download ? "sourceDownload" : "sourceOriginal", title);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  if (download) a.download = "";
  return a;
}

// Only direct files and known reader endpoints. Titles, formats and covers
// alone do not establish either a displayable original or a download.
function previewFor(source, b) {
  const u = new URL(source);
  if (
    u.port ||
    !u.hostname.includes(".") ||
    u.hostname.endsWith(".") ||
    /\.(?:local|localhost|internal|\d+)$/.test(u.hostname)
  )
    return;
  if (u.hostname === "archive.org" || u.hostname === "www.archive.org") {
    const archive = archiveLink(source, b.matchedPage);
    if (archive) return archive;
    if (!u.pathname.startsWith("/download/")) return;
  }
  let url = source;
  if (
    u.hostname === "commons.wikimedia.org" &&
    u.pathname.startsWith("/wiki/")
  ) {
    const name = u.pathname.match(/^\/wiki\/File(?::|%3A)([^/]+)$/i)?.[1];
    if (!name || /%2f|%5c/i.test(name)) return;
    url = "https://commons.wikimedia.org/wiki/Special:FilePath/" + name;
  }
  const kind =
    /\.pdf$/i.test(u.pathname) || publisherDownload(u)
      ? "pdf"
      : /\.txt$/i.test(u.pathname)
        ? "text"
        : fileKind({ url });
  if (kind) return { kind, url };
}

function frame(title, url) {
  const el = element("iframe");
  el.title = title;
  el.referrerPolicy = "no-referrer";
  el.src = url;
  return el;
}

// Never navigate an iframe to an untrusted URL just because it ends in .pdf.
// Bound both declared and streamed sizes. Render text as text, even for OCR.
async function documentPreview({ kind, url }, stage, download, signal, labels) {
  const pdf = kind === "pdf";
  const limit = (pdf ? 32 : 2) * 1024 * 1024;
  // The Archive's direct download redirects to a storage server.
  // Its public CORS endpoint serves the same file to browser readers.
  const requestURL = url.replace(
    /^https:\/\/(?:www\.)?archive\.org\/download\//,
    "https://archive.org/cors/",
  );
  const r = await fetch(requestURL, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  const mime = r.headers.get("content-type")?.split(";")[0].toLowerCase();
  if (
    !r.ok ||
    !r.body ||
    (mime &&
      mime !== "application/octet-stream" &&
      mime !== (pdf ? "application/pdf" : "text/plain"))
  ) {
    download.remove();
    await r.body?.cancel();
    throw Error();
  }
  if (Number(r.headers.get("content-length")) > limit) {
    await r.body.cancel();
    throw Error();
  }
  const reader = r.body.getReader();
  const chunks = [];
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) {
      await reader.cancel();
      throw Error();
    }
    chunks.push(value);
  }
  const blob = new Blob(chunks, {
    type: pdf ? "application/pdf" : "text/plain",
  });
  if (!bytes || (pdf && (await blob.slice(0, 5).text()) !== "%PDF-")) {
    download.remove();
    throw Error();
  }
  if (signal.aborted) return;
  const local = URL.createObjectURL(blob);
  signal.addEventListener("abort", () => URL.revokeObjectURL(local), {
    once: true,
  });
  // Save verified bytes directly, also for cross-origin files whose server
  // otherwise ignores the download attribute.
  download.href = local;
  download.download =
    new URL(url).pathname.split("/").pop() ||
    (pdf ? "document.pdf" : "document.txt");
  if (!pdf) {
    const pre = element("pre");
    const value = await blob.text();
    signal.throwIfAborted();
    pre.innerHTML = markedExcerpt(value, labels);
    pre.dir = "auto";
    if (!signal.aborted) {
      stage.replaceChildren(pre);
      const first = pre.querySelector("mark");
      if (first)
        pre.scrollTop =
          first.getBoundingClientRect().top -
          pre.getBoundingClientRect().top -
          pre.clientHeight / 3;
    }
    return;
  }
  const page = new URL(url).hash.match(/^#page=\d{1,7}$/i)?.[0] || "";
  const native = () => frame("معاينة ملف PDF", local + page);
  if (labels.length) {
    try {
      const { createPdfReader } = await import("./pdf-reader.js");
      const pane = await createPdfReader({
        url: local,
        page: page ? Number(page.slice(6)) : undefined,
        labels,
        signal,
      });
      signal.throwIfAborted();
      const button = element("button", "nativeReader", "فتح قارئ PDF الأصلي");
      button.type = "button";
      button.onclick = () => {
        const open = stage.contains(pane);
        stage.replaceChildren(open ? native() : pane);
        button.textContent = open
          ? "العودة إلى التأشير"
          : "فتح قارئ PDF الأصلي";
      };
      stage.before(button);
      stage.replaceChildren(pane);
      return;
    } catch {
      signal.throwIfAborted();
    }
  }
  stage.replaceChildren(native());
}

function showMedia({ kind, url }, stage, title) {
  const media = element(kind === "image" ? "img" : kind);
  if (kind === "image") {
    media.alt = title;
    media.referrerPolicy = "no-referrer";
  } else {
    media.controls = true;
    media.preload = "metadata";
    media.setAttribute("aria-label", title);
    media.crossOrigin = "anonymous";
  }
  media.onerror = () => {
    stage.textContent = unavailable;
  };
  stage.replaceChildren(media);
  media.src = url;
}

async function filesFor(id, downloads, signal) {
  downloads.textContent = "جارٍ التحقق من الملفات المتاحة للتنزيل…";
  try {
    const files = await archiveDownloads(
      id,
      AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    );
    if (signal.aborted) return;
    downloads.replaceChildren();
    for (const file of files) {
      const url = safe(file.url);
      if (!url.startsWith("https://archive.org/download/" + id + "/")) continue;
      const size = file.size
        ? " · " +
          (file.size / 1048576).toLocaleString("ar-AE", {
            maximumFractionDigits: 2,
          }) +
          " م.ب."
        : "";
      downloads.append(link(url, "تنزيل " + file.label + size, true));
    }
    if (!downloads.children.length)
      downloads.textContent = "لم نجد ملفات عامة متاحة للتنزيل من هذا السجل.";
  } catch {
    if (!signal.aborted)
      downloads.textContent =
        "تعذّر التحقق من ملفات التنزيل. راجع المصدر الأصلي.";
  }
}

export function attachSourcePreview(dialog, b, scan, labels = []) {
  active.get(dialog)?.();
  const refs = (b.refs || []).map((r) => safe(r[1])).filter(Boolean);
  if (!refs.length) return;
  const text = refs.map(textSource).find(Boolean);
  const choices = b.passages?.length
    ? []
    : refs
        .map((source) => ({ source, preview: previewFor(source, b) }))
        .filter((r) => r.preview);
  // A merged edition may provide both its catalogue entry and a page hit.
  const target =
    choices.find(({ source }) => source === scan?.hit.url) ||
    choices.find(({ source }) => /\/page\/n?\d+|#page=\d+/i.test(source)) ||
    choices[0];
  const box = element("section", "sourcePreview");
  box.setAttribute("aria-label", "المصدر الأصلي");
  // The first nested heading may belong to the scanned page evidence.
  dialog.insertBefore(
    box,
    dialog.querySelector(":scope > .pageHits, :scope > h3"),
  );
  const controller = new AbortController();
  const signal = controller.signal;
  function close() {
    controller.abort();
    const media = box.querySelector("video,audio,img");
    if (media) {
      media.onerror = null;
      media.pause?.();
      media.removeAttribute("src");
      media.load?.();
    }
    box.remove();
    active.delete(dialog);
  }
  active.set(dialog, close);
  dialog.addEventListener("close", close, { signal, once: true });
  if (target) {
    const { kind, url, id } = target.preview;
    const stage = element("div", "sourceStage", "جارٍ تحميل المعاينة…");
    const downloads = element("div", "sourceDownloads");
    downloads.setAttribute("role", "status");
    box.append(
      element("strong", "sourceHeading", "معاينة المصدر"),
      stage,
      downloads,
    );
    if (kind === "archive") {
      const reader = frame("قارئ أرشيف الإنترنت", url);
      reader.setAttribute("sandbox", "allow-scripts allow-same-origin");
      reader.allowFullscreen = true;
      reader.credentialless = true;
      const externalReader = () => {
        const original = element("a", "nativeReader", "فتح قارئ المجلد ↗");
        original.href = target.source;
        original.target = "_blank";
        original.rel = "noopener noreferrer";
        stage.before(original);
      };
      if (
        scan?.hit.page &&
        scan.hit.url === target.source &&
        scan.hit.volume.id === id
      ) {
        const note = element(
          "div",
          "scanState",
          "جارٍ التحقق من موضع الاسم على الصورة…",
        );
        note.setAttribute("role", "status");
        const switchMode = element("button", "scanSwitch", "فتح قارئ المجلد");
        switchMode.type = "button";
        stage.before(note, switchMode);
        let pane;
        const switchView = (showMarked) => {
          stage.replaceChildren(showMarked ? pane : reader);
          switchMode.textContent = showMarked
            ? "فتح قارئ المجلد"
            : "عرض الصورة المؤشّرة";
          switchMode.disabled = !showMarked && !pane;
          note.textContent = showMarked
            ? ""
            : "قارئ المجلد الخارجي يعرض الأصل دون تظليل.";
        };
        switchMode.onclick = () => switchView(!!pane && !stage.contains(pane));
        const timer = new AbortController();
        const timeout = setTimeout(() => timer.abort(), 60000);
        const attempt = AbortSignal.any([signal, timer.signal]);
        const fallback = () => {
          if (signal.aborted) return;
          if (!stage.contains(reader)) stage.replaceChildren(reader);
          switchMode.remove();
          externalReader();
          note.textContent =
            "تعذّر توثيق موضع العبارة على الصورة. يظهر قارئ المجلد دون تأشير.";
        };
        const timedOut = () => {
          clearTimeout(timeout);
          if (!pane) fallback();
        };
        attempt.addEventListener("abort", timedOut, { once: true });
        import("./scan-preview.js")
          .then((m) => m.markedScan(scan, attempt))
          .then((result) => {
            if (attempt.aborted) return;
            if (!result) return fallback();
            pane = result;
            if (stage.contains(reader)) {
              switchMode.disabled = false;
            } else switchView(true);
          })
          .catch(() => {
            if (!attempt.aborted) fallback();
          })
          .finally(() => clearTimeout(timeout));
      } else {
        stage.replaceChildren(reader);
        externalReader();
      }
      filesFor(id, downloads, signal);
    } else {
      const download = link(url, "تنزيل الملف من المصدر", true);
      downloads.append(download);
      if (kind === "pdf" || kind === "text") {
        documentPreview(target.preview, stage, download, signal, labels).catch(
          () => {
            if (!signal.aborted) stage.textContent = unavailable;
          },
        );
      } else showMedia(target.preview, stage, b.title);
    }
    box.append(
      element(
        "p",
        null,
        "قد يفتح الملف في المتصفح للحفظ، وقد يشترط المصدر تسجيل الدخول.",
      ),
    );
  } else if (text) {
    addTextReader(box, text, labels, signal, b.matchedPage);
  } else if (
    !refs.some((url) => addQdlReader(box, url, labels, signal)) &&
    !b.passages?.length
  ) {
    box.append(
      element(
        "p",
        null,
        "يتوفر وصف السجل هنا. لم يُرفق رابط مباشر لملف يمكن عرضه أو تنزيله.",
      ),
    );
  }
  box.append(link(target?.source || refs[0], "فتح المصدر الأصلي ↗"));
}
