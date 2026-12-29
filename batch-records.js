import { parseIdentifier, resolveIdentifier } from "./identifier-import.js";
import { scanIdentifiers, scanPdfPages } from "./pdf-import.js";

const maxRows = 1000;
const maxText = 1024 * 1024;
export const lookupLimit = 50;

function append(rows, entry) {
  if (rows.length >= maxRows) throw Error("batchLimit");
  rows.push(entry);
}

export function parseBatchIds(text) {
  if (text.length > maxText || new TextEncoder().encode(text).length > maxText)
    throw Error("batchLimit");
  if (/[\ufffd\u0000]/u.test(text)) throw Error("invalidText");
  const rows = [];
  for (const line of text.split(/[\r\n]+/)) {
    const value = line.trim().replace(/^"([^"]+)"$/, "$1");
    if (
      !value ||
      (!rows.length && /^(?:doi|isbn|pmid|id|identifier|معرّف)$/iu.test(value))
    )
      continue;
    const id = parseIdentifier(value);
    append(
      rows,
      id
        ? { id, data: { [id.kind]: id.value } }
        : { invalid: value.slice(0, 250) },
    );
  }
  return rows;
}

export async function readBatchFile(file) {
  if (file.size > maxText) throw Error("batchLimit");
  return parseBatchIds(await file.text());
}

// Distinguish a section heading from a reference to a bibliography within
// the body, and preserve each printed entry even when no ID is available.
const heading =
  /^(?:\p{Nd}{1,3}[.)]?\s*)?(?:references?(?: cited| list)?|list of references|bibliography|works cited|literature cited|bibliographie|références(?: bibliographiques)?|referencias(?: bibliográficas)?|bibliograf[ií]a|literaturverzeichnis|список литературы|(?:قائمة )?(?:المراجع(?: والمصادر)?|المصادر(?: والمراجع)?)|مصادر البحث|参考文献)(?:\s*\(?(?:continued|تابع)\)?)?\s*[:：.]?$/iu;
const end =
  /^(?:appendices|appendix|annex(?:es)?|supplementary material|acknowledge?ments|index|الملاحق|الملحق|الفهارس|附录|致谢)(?:$|[\s:.،—-])/iu;
const number =
  /^(?:\[\s*\p{Nd}{1,4}\s*\]|\((?:\p{Nd}{1,3}|1000)\)|(?:\p{Nd}{1,3}|1000)\s*[.)、:\-–—](?!\p{Nd})|[•▪●])\s*/u;
const attachment =
  /^(?:doi|https?:\/\/|pmid|isbn|ردمك|10\.\d{4,9}\/|pp?\. |pages |vol\. |ص[. ]|الناشر|دار |مطبعة )/iu;
const onlyPage = /^(?:p(?:age)?\.?|صفحة|ص)?\s*[-–]?\s*\p{Nd}{1,4}\s*[-–]?$/iu;
const englishDigits = (s) =>
  s.replace(/[٠-٩۰-۹]/gu, (c) => String(c.charCodeAt(0) & 15));
const yearPattern =
  /(?:^|[ ,،.([])((?:1\d{3}|20\d{2}))(?:[a-z]?[)\].:،,; ]|$)/iu;
const cleanPart = (value) =>
  value?.trim().replace(/^[,،.:;؛\s]+|[.،,;؛:\s]+$/gu, "") || "";

function parsePrinted(rawReference, page) {
  const ids = [];
  scanIdentifiers([rawReference], (v, kind) => {
    const parsed = parseIdentifier(v, kind);
    if (parsed && !ids.some((a) => a.kind === kind && a.value === parsed.value))
      ids.push(parsed);
  });
  const id = ids.length === 1 ? ids[0] : undefined;
  const body = rawReference.replace(number, "").trim();
  const dated = yearPattern.exec(englishDigits(body));
  let author = "",
    title = "";
  const quoted = body.match(/[«“"]([^»”"]{3,})[»”"]/u);
  if (quoted) title = cleanPart(quoted[1]);
  if (dated && dated.index > 0 && dated.index < 170) {
    const before = body.slice(0, dated.index).trim();
    const after = cleanPart(body.slice(dated.index + dated[0].length));
    if (
      after &&
      !attachment.test(after) &&
      !before.includes("://") &&
      (dated[0].startsWith("(") ||
        /\(\s*$/.test(before) ||
        !before.includes(". "))
    ) {
      author = cleanPart(before.replace(/\($/u, ""));
      if (!title) title = cleanPart(after.split(/(?:\.\s+|[。؛])/u)[0]);
    }
  }
  if (!title)
    title = cleanPart(
      body.replace(
        /(?:https?:\/\/|\b(?:doi|pmid|isbn)\b|ردمك)\s*[: ]?.*$/iu,
        "",
      ),
    );
  if (!/\p{L}/u.test(title) || parseIdentifier(body)) title = "";
  const data = {
    rawReference,
    title,
    author,
    year: dated?.[1] || "",
    format: "research",
  };
  if (id) data[id.kind] = id.value;
  return { page, data, id, ids };
}

// The caller feeds pages in order. Numbered entries may wrap across page
// breaks. With no numbering, prefer author–year starts and sentence ends.
// The page displayed in the preview belongs to the citing PDF only.
export function bibliographyCollector(manual = false) {
  const rows = [];
  let inside = manual,
    numbered = false,
    afterStandaloneId = false,
    current = "",
    firstPage = 0,
    hasText = false;
  function flush() {
    if (current) append(rows, parsePrinted(current, firstPage));
    current = "";
    afterStandaloneId = false;
  }
  function page(lines, n) {
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || onlyPage.test(line)) continue;
      hasText = true;
      if (heading.test(line)) {
        inside = true;
        continue;
      }
      if (!inside) continue;
      if (end.test(line)) {
        flush();
        inside = false;
        numbered = false;
        continue;
      }
      const marker = number.test(line);
      if (marker) {
        flush();
        numbered = true;
      }
      // A title can precede its identifier on a line of its own. Subsequent
      // standalone IDs are independent choices in an unnumbered list. Never
      // split a numbered citation or pick between IDs sharing a single line.
      const standaloneId =
        !numbered &&
        attachment.test(line) &&
        !!parseIdentifier(line.replace(/[.,;،؛。]+$/u, ""));
      if (afterStandaloneId && (standaloneId || !attachment.test(line)))
        flush();
      if (current && !numbered && !attachment.test(line)) {
        const start = /^[^:]{1,145}\s*[(（](?:1\d{3}|20\d\d)[a-z]?[)）]/iu.test(
          englishDigits(line),
        );
        if (
          start ||
          /[.。!?»”]$/u.test(current) ||
          (yearPattern.test(englishDigits(current)) &&
            yearPattern.test(englishDigits(line)))
        )
          flush();
      }
      if (!current) firstPage = n;
      const joinId = /(?:10\.\d{4,9}\/\S*[-/]|10\.\d{4,9}\/|doi\.org\/)$/i.test(
        current,
      );
      current += (current && !joinId ? " " : "") + line;
      afterStandaloneId = standaloneId;
      if (current.length > 3000) throw Error("batchLimit");
    }
  }
  return {
    page,
    finish() {
      flush();
      if (!rows.length) throw Error(hasText ? "noList" : "noLayer");
      return rows;
    },
  };
}

export async function extractBibliography(
  file,
  { signal, from, to, progress } = {},
) {
  const collector = bibliographyCollector(from != null || to != null);
  await scanPdfPages(file, {
    signal,
    from,
    to,
    onPage(lines, n, last) {
      collector.page(lines, n);
      progress?.(n, last);
    },
  });
  signal?.throwIfAborted();
  return collector.finish();
}

function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

// Finish each pass before retrying failures, including when more than
// one full batch failed. Never count an aborted lookup as an attempt.
export function nextLookups(rows) {
  const attempts = (r) => r.attempts ?? (r.error ? 1 : 0);
  const lowest = rows.reduce((n, r) => Math.min(n, attempts(r)), Infinity);
  return rows.filter((r) => attempts(r) === lowest).slice(0, lookupLimit);
}

// A single active lookup per batch, at most one new ID per second. Each
// item has an independent outcome and previously completed work survives stop.
export async function lookupBatch(rows, signal, onResult) {
  const selected = nextLookups(rows);
  for (const [index, row] of selected.entries()) {
    signal.throwIfAborted();
    const started = Date.now();
    try {
      const result = await resolveIdentifier(row.id, { signal });
      signal.throwIfAborted();
      row.provider = result.provider;
      row.data = { ...result.record, rawReference: row.data.rawReference };
      row.error = "";
    } catch (err) {
      signal.throwIfAborted();
      row.error = err.message === "notFound" ? "notFound" : "network";
    }
    row.attempts = (row.attempts || 0) + 1;
    onResult(row, index + 1, selected.length);
    signal.throwIfAborted();
    if (index + 1 < selected.length)
      await pause(Math.max(0, 1000 - (Date.now() - started)), signal);
  }
}
