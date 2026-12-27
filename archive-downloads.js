// Use only filenames advertised by the item's anonymous metadata response.
// The archive controls whether a browser saves the file or opens its viewer.
const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;

function restricted(record) {
  return [
    record.private,
    record.is_dark,
    record.restricted,
    record["access-restricted-item"],
  ].some(
    (flag) => flag != null && !/^(?:false|0|no|)$/i.test(String(flag).trim()),
  );
}

function filePath(name) {
  if (
    typeof name !== "string" ||
    /[\\%?#:\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(name)
  )
    return null;
  const parts = name.split("/");
  if (parts.some((p) => !p.trim() || p.trimStart().startsWith(".")))
    return null;
  return parts.map(encodeURIComponent).join("/");
}

function format(file) {
  const original = file.source === "original";
  const kind = String(file.format ?? "");
  if (/encrypted|restricted|thumbnail|item tile|metadata/i.test(kind)) return;
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase();
  if (extension === "pdf") {
    if (original) return [0, "الملف الأصلي (PDF)"];
    return [
      1,
      /text pdf/i.test(kind) ? "نسخة قابلة للبحث (PDF)" : "نسخة (PDF)",
    ];
  }
  if (extension === "epub") return [2, "كتاب إلكتروني (EPUB)"];
  if (extension === "djvu") return [3, "نسخة مصوّرة (DjVu)"];
  if (
    original &&
    /^(?:jpe?g|png|webp|tiff?|jp2)$/.test(extension) &&
    !/(?:^|\/)__ia_|(?:^|[_-])thumb(?:nail)?\./i.test(file.name)
  )
    return [4, `الصورة الأصلية (${extension.toUpperCase()})`];
}

async function publicFiles(id, signal) {
  if (typeof id !== "string" || !identifier.test(id)) return [];
  const response = await fetch("https://archive.org/metadata/" + id, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
  });
  if (!response.ok) throw Error("Archive metadata unavailable");
  const item = await response.json();
  if (
    item?.metadata?.identifier !== id ||
    !Array.isArray(item.files) ||
    restricted(item) ||
    restricted(item.metadata) ||
    [item.metadata.collection]
      .flat()
      .some((c) => /^(?:inlibrary|printdisabled)$/i.test(c))
  )
    return [];

  const choices = [];
  // A conflicting private entry must override public duplicates in either order.
  const skip = new Set(
    item.files.filter((f) => f && restricted(f)).map((f) => f.name),
  );
  for (const file of item.files) {
    const path = filePath(file?.name);
    if (!path || skip.has(file.name)) continue;
    choices.push({ file, path });
  }
  return choices;
}
export async function archiveLayoutFile(id, signal) {
  const files = (await publicFiles(id, signal)).filter(
    ({ file }) =>
      /^[^/]+_djvu\.xml$/i.test(file.name) &&
      !/encrypted|restricted/i.test(file.format || ""),
  );
  // Multiple OCR exports can describe different editions/page sequences.
  if (files.length !== 1) return;
  const [{ file, path }] = files,
    size = Number(file.size);
  if (!Number.isSafeInteger(size) || size < 1 || size > 32000000) return;
  return { url: "https://archive.org/cors/" + id + "/" + path, size };
}
export async function archiveDownloads(id, signal) {
  const choices = [],
    skip = new Set();
  for (const { file, path } of await publicFiles(id, signal)) {
    if (skip.has(file.name)) continue;
    const info = format(file);
    if (!info) continue;
    skip.add(file.name);
    const [rank, label] = info;
    const size = Number(file.size);
    const url = "https://archive.org/download/" + id + "/" + path;
    choices.push({
      rank,
      url,
      label,
      size: Number.isSafeInteger(size) && size > 0 ? size : 0,
    });
  }
  const top = choices.sort((a, b) => a.rank - b.rank).slice(0, 4);
  return top.map(({ url, label, size }, i) => ({
    url,
    label: top.some((f, j) => i !== j && f.label === label)
      ? `${label} · ${i + 1}`
      : label,
    size,
  }));
}
