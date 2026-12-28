// Match update_text.layout_backlog and the full-text search: these are
// five-field IA scan records with page postings, never catalogue-only rows.
// The page count includes blank scans and is not a count of searchable pages.
const natural = (n) => Number.isSafeInteger(n) && n > 0;
const key = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
export function scanInventory(parts) {
  const scans = new Map();
  for (const part of parts) {
    for (const row of part.volumes) {
      if (!row || row.length !== 5 || row[0] === "frUS") continue;
      const [, id, , , images] = row;
      if (typeof id !== "string" || !key.test(id) || !natural(images)) continue;
      if (scans.has(id) && scans.get(id) !== images)
        throw Error("Conflicting scan editions");
      scans.set(id, images);
    }
  }
  return scans;
}

// Each EAL1 range is half-open. Summing image slots or subtracting the
// independently refreshed manifest totals would overstate alignment.
export function publishedLayouts(index) {
  if (
    index?.version !== 1 ||
    typeof index.volumes !== "object" ||
    !index.volumes ||
    Array.isArray(index.volumes)
  )
    throw Error("Missing layout index");
  const volumes = new Map();
  let pages = 0,
    words = 0;
  for (const [id, row] of Object.entries(index.volumes)) {
    if (!Array.isArray(row) || row.length !== 5)
      throw Error("Invalid layout entry");
    const [hash, bytes, images, tokens, ranges] = row;
    if (
      !key.test(id) ||
      !/^[0-9a-f]{24}$/.test(hash) ||
      !natural(bytes) ||
      bytes > 24000000 ||
      !natural(images) ||
      images > 100000 ||
      !natural(tokens) ||
      !Array.isArray(ranges) ||
      !ranges?.length
    )
      throw Error("Invalid layout");
    let end = 0,
      count = 0;
    for (const [start, stop] of ranges) {
      if (
        !Number.isSafeInteger(start) ||
        !natural(stop) ||
        start < end ||
        stop <= start ||
        stop > images
      )
        throw Error("Invalid layout range");
      count += stop - start;
      end = stop;
    }
    if (count > tokens) throw Error("Missing word positions");
    volumes.set(id, { images, pages: count, words: tokens });
    pages += count;
    words += tokens;
  }
  if (
    !Number.isSafeInteger(words) ||
    index.words !== words ||
    index.pages !== pages
  )
    throw Error("Invalid layout totals");
  return { volumes, pages, words };
}

export function positionInventory(scans, layouts) {
  let images = 0,
    ready = 0,
    pendingImages = 0,
    pages = 0,
    words = 0;
  for (const [id, count] of scans) {
    images += count;
    const item = layouts.volumes.get(id);
    if (!item) {
      pendingImages += count;
      continue;
    }
    if (item.images !== count) throw Error("Mismatched edition");
    ready++;
    pages += item.pages;
    words += item.words;
  }
  return {
    texts: scans.size,
    images,
    ready,
    pending: scans.size - ready,
    pendingImages,
    pages,
    words,
    unmarked: images - pendingImages - pages,
  };
}

// Keep counts with their message so each language can reorder them.
const fmt = (n) => n.toLocaleString("en-US");
export function renderPositions(panel, scans, layouts, sample) {
  if (scans && layouts && !sample) {
    try {
      const {
        texts,
        images,
        ready,
        pending,
        pages,
        words,
        pendingImages,
        unmarked,
      } = positionInventory(scans, layouts);
      panel.innerHTML = `<dl>
        <div><dt>مواد مفهرسة نصيًا</dt><dd>${fmt(texts)}</dd><dd><small>${fmt(images)} صورة في هذه المواد</small></dd></div>
        <div><dt>منها مواد بإحداثيات</dt><dd>${fmt(ready)}</dd><dd><small>${fmt(pages)} صورة بإحداثيات</small></dd></div>
        <div><dt>مواد تنتظر الإحداثيات</dt><dd>${fmt(pending)}</dd><dd><small>${fmt(pendingImages)} صورة في هذه المواد</small></dd></div>
        </dl>
        <p>حُفظت إحداثيات ${fmt(words)} موضع كلمة. ضمن المواد التي لها إحداثيات، بقيت ${fmt(unmarked)} صورة بلا مواضع كلمات، وقد تشمل صفحات فارغة.</p>`;
      return;
    } catch {
      // The two indexes can change between requests. Never present an
      // edition mismatch as a missing layout.
    }
  }
  const messages = [
    "تعذّرت المقارنة بين الفهرسين الحاليين. لا تتوفر حصيلة المواد المنتظرة.",
  ];
  if (scans) messages.push("مواد مفهرسة نصيًا · " + fmt(scans.size));
  if (layouts)
    messages.push(
      (sample ? "عيّنة الإحداثيات المرفقة" : "فهرس الإحداثيات المنشور") +
        " · " +
        fmt(layouts.volumes.size) +
        " مادة · " +
        fmt(layouts.pages) +
        " صورة · " +
        fmt(layouts.words) +
        " موضع كلمة",
    );
  panel.innerHTML = messages.map((text) => "<p>" + text + "</p>").join("");
}
