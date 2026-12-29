import { parseIdentifier } from "./identifier-import.js";

export const MAX_PDF_BYTES = 50 * 1024 * 1024;

const clean = (s, limit = 1500) =>
  typeof s !== "string" && typeof s !== "number"
    ? ""
    : String(s)
        .slice(0, limit)
        .normalize("NFKC")
        .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ")
        .replace(/[\u200b-\u200f\ufeff\u00ad]/gu, "")
        .replace(/\s+/gu, " ")
        .trim();
const digits = (value) =>
  value.replace(/[٠-٩۰-۹]/gu, (c) => String(c.charCodeAt(0) & 15));
const placeholder =
  /^(?:unknown|none|n\/a|null|about:blank|untitled(?: \d+)?|document\d*|scanner|administrator|user|بدون عنوان|بلا عنوان)$/iu;
const references =
  /^(?:\p{Nd}{1,2}[.)]?\s*)?(?:references?(?: cited| list)?|list of references|bibliography|works cited|literature cited|bibliographie|références(?: bibliographiques)?|referencias(?: bibliográficas)?|bibliograf[ií]a|literaturverzeichnis|список литературы|(?:قائمة )?(?:المراجع(?: والمصادر)?|المصادر(?: والمراجع)?)|مصادر البحث|参考文献)(?:$|[\s:.،—-])/iu;
const stop =
  /^(?:\p{Nd}{1,2}[.)]?\s*)?(?:(?:abstract|introduction|resumen|résumé|الهوامش|المقدمة|مقدمة|ملخص|الملخص)(?:$|[\s:.،—-])|摘要)/iu;
const byline =
  /^(?:(?:authors?|by|par|por|auteurs?|autores?|تأليف|المؤلف(?:ون)?|إعداد|بقلم)[ :：-]+|作者[ :：-]*)/iu;
const imprint =
  /^(?:(?:publisher|published by|éditeur|editorial|الناشر|نشر)[ :：-]+|出版社[ :：-]*)/iu;
const identifierLine =
  /^(?:https?:\/\/|(?:e-?)?isbn|ردمك|pmid|doi|issn|www\.|10\.\d+\/)/iu;

function useful(...values) {
  for (const raw of values) {
    const s = clean(raw);
    if (
      s &&
      !placeholder.test(s) &&
      !/^(?:file:|[\\/]|[A-Z]:[\\/])|\.(pdf|docx?|indd|tex)$/i.test(s)
    )
      return s;
  }
  return "";
}

export function scanIdentifiers(lines, add) {
  for (const raw of lines) {
    const line = digits(raw).replace(/[‐‑‒–—−]/gu, "-");
    for (const [value] of line.matchAll(/\b10\.\d{4,9}\/[^\s<>"'،؛?#]+/giu)) {
      let doi = value.replace(/[.,;:!?۔»。；，]+$/u, "");
      if (doi.endsWith(")") && doi.split(")").length > doi.split("(").length)
        doi = doi.slice(0, -1);
      add(doi, "doi");
    }
    for (const [, value] of line.matchAll(
      /(?:\bPMID[\s:#=-]*|(?:pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov\/pubmed)\/)(\d{1,9})\b/giu,
    ))
      add(value, "pmid");
    for (const [, value] of line.matchAll(
      /(?:ISBN(?:[ -]?1[03])?|ردمك|الرقم الدولي المعياري للكتاب)[\s:=-]*(?:\([^)]{1,30}\)[\s:]*)?((?:\d[ -]*){9}(?:(?:\d[ -]*){3})?[\dX])\b/giu,
    ))
      add(value, "isbn");
  }
}

// Only explicit identifier types are considered. A bare inventory, page
// or repository number is not evidence that a reference has a PMID.
function identifiers(meta, lines) {
  const results = [];
  const add = (input, hint) => {
    if (!input || results.length >= 8) return;
    const id = parseIdentifier(input, hint);
    if (id && !results.some((r) => r.kind === id.kind && r.value === id.value))
      results.push(id);
  };
  for (const kind of ["doi", "isbn", "pmid"]) {
    for (const prefix of ["prism:", "pdfx:", "pdf:", "dc:", ""])
      add(meta(prefix + kind), kind);
  }
  const identifier = meta("dc:identifier");
  add(identifier, "isbn");
  scanIdentifiers([identifier, ...lines], add);
  return results;
}

function describe({ info, metadata }, pages, pageCount) {
  const custom = new Map();
  if (info.Custom instanceof Map) {
    for (const [key, value] of info.Custom)
      custom.set(key.toLowerCase(), value);
  }
  function meta(key) {
    const v = metadata?.get(key) ?? custom.get(key);
    return Array.isArray(v)
      ? v
          .map((item) => clean(item))
          .filter(Boolean)
          .join(" | ")
      : clean(v);
  }
  const lines = [];
  for (const page of pages) {
    let ended = false;
    for (const line of page) {
      if (references.test(line) || stop.test(line) || lines.length >= 60) {
        ended = true;
        break;
      }
      lines.push(line);
    }
    // Do not follow a full first page into the body of an article.
    if (ended || lines.join(" ").length > 1800) break;
  }
  const valueFor = (pattern) =>
    lines.find((s) => pattern.test(s))?.replace(pattern, "");
  const heading = lines
    .slice(0, 8)
    .find(
      (line) =>
        line.length >= 3 &&
        line.length <= 280 &&
        /\p{L}/u.test(line) &&
        !byline.test(line) &&
        !imprint.test(line) &&
        !identifierLine.test(line) &&
        !/^(?:©|copyright|published|vol\.|volume |page |حقوق|الطبعة|سنة النشر)/iu.test(
          line,
        ),
    );
  // File creation and modification dates often belong to the scanner.
  // They never substitute for a publication year.
  const year =
    [
      meta("prism:publicationdate"),
      meta("prism:coverdate"),
      meta("dcterms:issued"),
      meta("dc:date"),
      meta("publicationdate"),
      meta("year"),
      ...lines.filter((s) =>
        /(?:©|copyright|published|publication date|^year\s*[:：]|سنة النشر|تاريخ النشر|الطبعة|صدرت|نشر عام)|^\p{Nd}{4}$/iu.test(
          s,
        ),
      ),
    ]
      .map((s) => digits(s).match(/(?:^|\D)(1\d{3}|20\d{2})(?!\d|\s*ه)/u)?.[1])
      .find(Boolean) || "";
  return {
    title: useful(meta("dc:title"), info.Title, meta("pdf:title"), heading),
    author: useful(
      meta("dc:creator"),
      info.Author,
      meta("pdf:author"),
      valueFor(byline),
    ),
    publisher: useful(
      meta("dc:publisher"),
      meta("prism:publisher"),
      meta("publisher"),
      valueFor(imprint),
    ),
    year,
    identifiers: identifiers(meta, lines),
    hasText: pages.some((page) => page.some((s) => /[\p{L}\p{N}]/u.test(s))),
    pageCount,
  };
}

// PDF.js resolves bidi within each text run, but a writer can store runs
// (including spaces) in physical order. Reverse a clearly RTL line only
// when the glyphs progress from left to right. Preserve numeric runs.
function joinLine(parts, full) {
  const words = parts.filter((p) => /\p{L}/u.test(p.str));
  if (
    words.length > 1 &&
    words.every((w) => w.dir === "rtl") &&
    words[0].transform[4] < words.at(-1).transform[4]
  )
    parts.reverse();
  let value = "",
    prev;
  for (const p of parts) {
    if (prev) {
      const dx = p.transform[4] - prev.transform[4];
      const gap = Math.max(dx - prev.width, -dx - p.width);
      if (gap > Math.max(p.height, prev.height, 1) * 0.18) value += " ";
    }
    value += p.str;
    prev = p;
  }
  return clean(value, full ? value.length : 1500);
}

async function textLines(page, signal, full = false) {
  const reader = page.streamTextContent().getReader();
  const lines = [];
  let size = 0,
    items = 0,
    line = [],
    previous;
  function flush() {
    const s = joinLine(line, full);
    if (s) lines.push(s);
    line = [];
    previous = null;
  }
  try {
    while (true) {
      const { value, done } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      for (const item of value.items) {
        if (typeof item.str !== "string") continue;
        size += item.str.length;
        if (++items > 8000 || size > 32000 || lines.length >= 240) {
          await reader.cancel();
          if (full) throw Error("batchLimit");
          flush();
          return lines;
        }
        if (
          previous &&
          Math.abs(previous.transform[5] - item.transform[5]) >
            Math.max(previous.height, item.height, 1) * 0.6
        )
          flush();
        line.push(item);
        previous = item;
        if (item.hasEOL) flush();
      }
    }
    flush();
    return lines;
  } finally {
    reader.releaseLock();
    page.cleanup();
  }
}

async function cited(doc, pages, own, signal) {
  const results = [];
  const seen = new Set(own.map((r) => r.kind + ":" + r.value));
  let inList = false;
  for (let n = Math.max(doc.numPages - 7, 1); n <= doc.numPages; n++) {
    signal?.throwIfAborted();
    const lines =
      pages[n - 1] ?? (await textLines(await doc.getPage(n), signal));
    for (const line of lines) {
      if (!inList && references.test(line)) inList = true;
      if (!inList) continue;
      if (
        /^(?:appendices|appendix|annex(?:es)?|supplementary material|الملاحق|الملحق|附录)(?:$|[\s:.،—-])/iu.test(
          line,
        )
      )
        return results;
      scanIdentifiers([line], (input, hint) => {
        if (results.length >= 40) return;
        const id = parseIdentifier(input, hint);
        if (!id) return;
        const key = id.kind + ":" + id.value;
        if (seen.has(key)) return;
        results.push({ ...id, page: n });
        seen.add(key);
      });
      if (results.length >= 40) return results;
    }
  }
  return results;
}

// Only bytes from the selected file are parsed. No remote document URL,
// attachment, annotation action or PDF script is opened. Worker support
// files are served by the same installation as the PDF reader.
async function withPdf(file, signal, read, identify = false) {
  signal?.throwIfAborted();
  if (!file || !file.size || !file.arrayBuffer) throw Error("pdfInvalid");
  if (file.size > MAX_PDF_BYTES) throw Error("pdfLimit");
  let task, cleanup;
  const close = () => (cleanup ??= task?.destroy().catch(() => {}));
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    signal?.throwIfAborted();
    if (!/%PDF-\d\.\d/.test(new TextDecoder().decode(bytes.subarray(0, 1024))))
      throw Error("pdfInvalid");
    // PDF.js transfers the original bytes to a worker. Batch scans don't
    // identify the source file because their records are separate works.
    let fileKey;
    if (identify) {
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      fileKey = Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
    }
    const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
    signal?.throwIfAborted();
    let support = {};
    if (typeof document !== "undefined") {
      const assets = new URL(
        import.meta.env.DEV ? "./node_modules/pdfjs-dist/" : "./pdf-support/",
        document.baseURI,
      ).href;
      GlobalWorkerOptions.workerSrc = assets + "build/pdf.worker.min.mjs";
      support = {
        cMapUrl: assets + "cmaps/",
        standardFontDataUrl: assets + "standard_fonts/",
        wasmUrl: assets + "wasm/",
      };
    }
    task = getDocument({
      ...support,
      data: bytes,
      enableXfa: false,
      disableFontFace: true,
      maxImageSize: 0,
      verbosity: 0,
    });
    signal?.addEventListener("abort", close, { once: true });
    const doc = await task.promise;
    if (!doc.numPages) throw Error("pdfInvalid");
    return await read(doc, fileKey);
  } catch (err) {
    signal?.throwIfAborted();
    if (["range", "batchLimit"].includes(err?.message)) throw err;
    throw Error(
      err.name === "PasswordException" ? "pdfPassword" : "pdfInvalid",
      { cause: err },
    );
  } finally {
    signal?.removeEventListener("abort", close);
    await close();
  }
}

// Consume one page at a time rather than retaining text from an entire book.
export async function scanPdfPages(file, { signal, from = 1, to, onPage }) {
  return withPdf(file, signal, async (doc) => {
    const last = to ?? doc.numPages;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(last) ||
      from < 1 ||
      from > last ||
      last > doc.numPages
    )
      throw Error("range");
    for (let n = from; n <= last; n++) {
      signal?.throwIfAborted();
      const lines = await textLines(await doc.getPage(n), signal, true);
      onPage(lines, n, last);
    }
  });
}

export async function extractPdfReference(file, { signal } = {}) {
  return withPdf(
    file,
    signal,
    async (doc, fileKey) => {
      const meta = await doc.getMetadata();
      const pages = [];
      for (let n = 1; n <= Math.min(doc.numPages, 2); n++) {
        signal?.throwIfAborted();
        pages.push(await textLines(await doc.getPage(n), signal));
      }
      const record = describe(meta, pages, doc.numPages);
      const citedIdentifiers = await cited(
        doc,
        pages,
        record.identifiers,
        signal,
      );
      signal?.throwIfAborted();
      return { ...record, fileKey, citedIdentifiers };
    },
    true,
  );
}
