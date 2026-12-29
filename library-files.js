// Binary PDFs stay in IndexedDB under separate keys. A project backup
// carries the page anchors but cannot grant access to any local file.
export const fileKey = (hash) => "pdf:" + hash;
export const MAX_FILE_SIZE = 50 * 1024 * 1024;
const check = (ok) => {
  if (!ok) throw Error("invalid");
};
const str = (s, max) => {
  check(
    typeof s === "string" &&
      s.length <= max &&
      !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u.test(
        s,
      ),
  );
  return s;
};

export function validateMarks(list) {
  check(Array.isArray(list));
  const ids = new Set();
  return list.map(({ id, page, quote, comment, color, rects, created }) => {
    check(/^[\w-]{1,100}$/.test(str(id, 100)) && !ids.has(id));
    ids.add(id);
    check(Number.isSafeInteger(page) && page >= 1 && str(quote, 4000).trim());
    str(comment, 2000);
    check(["gold", "green", "blue", "rose"].includes(color));
    check(Number.isSafeInteger(created) && created >= 0 && created <= 8.64e15);
    check(Array.isArray(rects) && rects.length > 0 && rects.length <= 128);
    for (const rect of rects) {
      check(
        Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite),
      );
      const [x, y, w, h] = rect;
      check(
        x >= 0 &&
          y >= 0 &&
          w > 0 &&
          h > 0 &&
          x + w <= 1.000001 &&
          y + h <= 1.000001,
      );
    }
    return {
      id,
      page,
      quote,
      comment,
      color,
      rects: rects.map((r) => r.slice()),
      created,
    };
  });
}

export function validateFiles(list, restoring = false) {
  check(Array.isArray(list));
  const seen = new Set();
  return list.map(({ hash, name, size, annotations, available }) => {
    check(/^[a-f0-9]{64}$/.test(str(hash, 64)) && !seen.has(hash));
    seen.add(hash);
    check(str(name, 512).trim() && !/[\r\n/\\]/.test(name));
    check(Number.isSafeInteger(size) && size > 0 && size <= MAX_FILE_SIZE);
    return {
      hash,
      name,
      size,
      available: !restoring && available === true,
      annotations: validateMarks(annotations),
    };
  });
}
export function addFile(item, hash, file) {
  check(file instanceof Blob);
  const name =
    (file.name || "reference.pdf")
      .replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069/\\]/gu, " ")
      .trim()
      .slice(0, 512) || "reference.pdf";
  const [meta] = validateFiles([
    { hash, name, size: file.size, annotations: [], available: true },
  ]);
  const files = (item.attachments ??= []);
  const existing = files.find((f) => f.hash === hash);
  if (existing) {
    if (existing.available) throw Error("attached");
    Object.assign(existing, meta, { annotations: existing.annotations });
  } else files.push(meta);
}
export function storedFiles(state) {
  const hashes = new Set();
  for (const project of state?.projects ?? [])
    for (const item of project.items)
      for (const file of item.attachments ?? [])
        if (file.available) hashes.add(file.hash);
  return hashes;
}
export function combineFiles(a = [], b = []) {
  const files = validateFiles(a);
  for (const file of validateFiles(b)) {
    const old = files.find((f) => f.hash === file.hash);
    if (!old) {
      files.push(file);
      continue;
    }
    old.available ||= file.available;
    const byId = new Map(old.annotations.map((m) => [m.id, m]));
    for (const mark of file.annotations) {
      const prev = byId.get(mark.id);
      if (!prev) old.annotations.push(mark);
      else if (JSON.stringify(prev) !== JSON.stringify(mark))
        throw Error("conflict");
    }
  }
  return files;
}
