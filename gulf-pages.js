import files from "./gulf-pages.json" with { type: "json" };
import { fold } from "./search-intent.js";
import { normalize, safe, esc } from "./sources.js";
import { matches } from "./advanced.js";

const credit = {
  qdl: "مكتبة قطر الرقمية · سجلات مكتب الهند بالمكتبة البريطانية",
  agda: "الأرشيف الرقمي للخليج العربي · الأرشيف الوطني البريطاني",
};

// Preserve offsets into the original transcription. A match must be one
// contiguous phrase in one page, never words taken from separate pages.
function words(text) {
  return Array.from(text.matchAll(/[\p{L}\p{N}\p{M}]+/gu), (m) => ({
    value: fold(m[0]),
    start: m.index,
    end: m.index + m[0].length,
  })).filter((word) => word.value);
}
const index = files.map((file) => ({
  ...file,
  pages: file.pages.map((page) => ({
    ...page,
    words: words(page.text || page.quote || ""),
  })),
}));

function passage(page, queries) {
  const { words } = page;
  const text = page.text || page.quote;
  for (const query of queries) {
    const start = words.findIndex(
      (w, i) =>
        w.value === query[0] &&
        query.every((term, offset) => words[i + offset]?.value === term),
    );
    if (start < 0) continue;
    const last = start + query.length - 1;
    const left = words[Math.max(0, start - 10)].start;
    const right = words[Math.min(words.length - 1, last + 10)].end;
    return {
      page: page.page,
      url: page.url,
      folio: page.folio,
      licensed: !!page.text,
      term: text.slice(words[start].start, words[last].end),
      excerpt:
        (left ? "… " : "") +
        text.slice(left, right) +
        (right < text.length ? " …" : ""),
    };
  }
}

// Each posting is an absolute word offset. The build leaves one unused
// position between pages, so adjacent terms cannot straddle a scan boundary.
function upperBound(list, value, key = (v) => v) {
  let low = 0,
    high = list.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (key(list[mid]) <= value) low = mid + 1;
    else high = mid;
  }
  return low;
}

// Keep the regular catalogue's compact page-to-term map by default. Only
// the research view requests ranges. These are 1-based inclusive positions
// in the normalised OCR, never pixel coordinates or indexes into a quote.
export const maxPageMatches = 300;
export function pageMatches({ pages, postings }, queries, withOffsets = false) {
  const matches = new Map();
  for (const query of queries) {
    const term = query.join(" ");
    const lists = query.map((t) =>
      Object.hasOwn(postings, t) ? postings[t] : [],
    );
    if (!lists.length || lists.some((ids) => !ids.length)) continue;
    const anchor = lists.reduce(
      (best, l, i) => (l.length < lists[best].length ? i : best),
      0,
    );
    for (const position of lists[anchor]) {
      if (
        !lists.every((ids, i) => {
          if (i === anchor) return true;
          const target = position - anchor + i;
          return ids[upperBound(ids, target) - 1] === target;
        })
      )
        continue;
      const first = position - anchor;
      const page = upperBound(pages, first, (p) => p[2]) - 1;
      if (page < 0 || first + query.length > pages[page + 1]?.[2]) continue;
      const [reference, number, base] = pages[page];
      if (!matches.has(reference)) matches.set(reference, new Map());
      const record = matches.get(reference);
      if (!withOffsets) {
        if (!record.has(number)) record.set(number, term);
        continue;
      }
      if (!record.has(number)) record.set(number, { term, wordMatches: [] });
      const evidence = record.get(number);
      const start = first - base + 1;
      if (evidence.wordMatches.length < maxPageMatches)
        evidence.wordMatches.push({
          term,
          start,
          end: start + query.length - 1,
        });
      else evidence.wordMatchesTruncated = true;
    }
  }
  return matches;
}

let positions;
export async function indexedPages(
  sources,
  names,
  filters,
  signal,
  withOffsets = false,
) {
  if (!sources.includes("agda")) return searchPages(sources, names, filters);
  positions ??= fetch("./indices/gulf-positions.bin", {
    credentials: "omit",
    signal: AbortSignal.timeout(8000),
  })
    .then((r) => {
      if (!r.ok) throw Error("AGDA positions");
      return new Response(
        r.body.pipeThrough(new DecompressionStream("gzip")),
      ).json();
    })
    .catch(() => {
      positions = undefined;
      return null;
    });
  const data = await positions;
  signal?.throwIfAborted();
  const result = searchPages(sources, names, filters, data, withOffsets);
  if (!data) result.note += " · تعذّر تحميل فهرس الصفحات الإضافية";
  return result;
}

export function searchPages(
  sources,
  names,
  filters,
  data,
  withOffsets = false,
) {
  const queries = [...new Set(names.map(fold).filter(Boolean))].map((s) =>
    s.split(" "),
  );
  const found = data ? pageMatches(data, queries, withOffsets) : new Map();
  const items = [];
  let count = 0;
  for (const file of index) {
    if (!sources.includes(file.source)) continue;
    const row = {
      title: file.title,
      author: file.reference,
      dateRange: file.date,
      language: file.language || "eng",
      format: "records",
      category: "وثيقة أرشيفية",
      publisher: credit[file.source],
      source:
        file.source === "qdl"
          ? "مكتبة قطر الرقمية · نصوص النسخ الرقمية"
          : "AGDA · الأرشيف الرقمي للخليج العربي · نصوص النسخ الرقمية",
    };
    if (!matches(row, filters)) continue;
    const passages = file.pages.map((p) => passage(p, queries)).filter(Boolean);
    const other = found.get(file.reference);
    if (other) {
      const verified = new Map(passages.map((p) => [p.page, p]));
      for (const [page, match] of other) {
        const evidence = withOffsets ? match : { term: match };
        const { term } = evidence;
        if (verified.has(page)) {
          // A short verified quote may mention only one of several
          // occurrences. Preserve the quote's spelling and the complete set
          // of page-relative matches from the posting lists.
          const p = verified.get(page);
          if (withOffsets) {
            p.wordMatches = evidence.wordMatches;
            if (evidence.wordMatchesTruncated) p.wordMatchesTruncated = true;
          }
          continue;
        }
        const link = new URL(file.pages[0].url);
        link.search = new URLSearchParams({ search: term, page });
        passages.push({ page, ...evidence, url: link.href });
      }
    }
    if (!passages.length) continue;
    const first = passages[0];
    const result = normalize({ ...row, url: first.url });
    if (!result) continue;
    const numbers = passages
      .slice(0, 4)
      .map((p) => p.page)
      .join("، ");
    items.push({
      ...result,
      passages,
      excerpt: first.excerpt,
      matchedPage: first.page,
      fullTextQuery: first.term,
      proof:
        "في النص · " +
        first.term +
        " · ص " +
        numbers +
        (passages.length > 4 ? " …" : ""),
    });
    count += passages.length;
  }
  return { items, note: count + " صفحة مطابقة في النصوص والمقتطفات المحفوظة" };
}

export function pageLinks(passages) {
  const links = passages
    .map(
      (p) =>
        '<li><a target="_blank" rel="noopener noreferrer" href="' +
        esc(safe(p.url)) +
        '">' +
        (p.folio
          ? "الورقة <bdi>" + esc(p.folio) + "</bdi> · الصورة "
          : "الصفحة ") +
        esc(p.page) +
        " ↗</a>" +
        (p.excerpt ? '<p dir="auto">' + esc(p.excerpt) + "</p>" : "") +
        "</li>",
    )
    .join("");
  return (
    '<section class="pageHits"><h3>مواضع المطابقة في الملف</h3><ol>' +
    links +
    "</ol><small>قد يخطئ التفريغ الآلي. راجع صورة الصفحة في المصدر للتحقق.</small>" +
    (passages.some((p) => p.licensed)
      ? '<p dir="ltr"><small>British Library, India Office Records via Qatar Digital Library. Contains public sector information licensed under the <a target="_blank" rel="noopener noreferrer" href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/2/">Open Government Licence v2.0</a>.</small></p>'
      : "") +
    (passages.some((p) => p.url.startsWith("https://agda.ae/")) ? '<p><small>© الأرشيف والمكتبة الوطنية لدولة الإمارات العربية المتحدة، عبر الأرشيف الرقمي للخليج العربي.</small></p>' : "") +
    "</section>"
  );
}
