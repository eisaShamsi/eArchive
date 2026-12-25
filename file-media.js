// Classify the original item only. A thumbnail can belong to a book or a record.
const types = {
  image: [
    "صورة",
    /\.(?:jpe?g|jpe|jfif|png|webp|avif|heic|heif|gif|bmp|tiff?|svg|jp2)$/i,
  ],
  video: ["فيديو", /\.(?:mp4|webm|mov|ogv|mkv|avi|m4v)$/i],
  audio: ["تسجيل صوتي", /\.(?:mp3|m4a|oga|wav|flac|opus|aac)$/i],
};
export function fileKind(b) {
  if (b.format && b.format !== "records") return;
  const path = (b.url || b.refs?.[0]?.[1] || "").split(/[?#]/)[0];
  for (const [kind, [, pattern]] of Object.entries(types)) {
    if (
      pattern.test((b.title || "").trim()) ||
      pattern.test(path) ||
      b.mime?.startsWith(kind + "/")
    )
      return kind;
  }
  if (
    /^(صورة|صورة فوتوغرافية|image|photograph|still image)$/i.test(
      b.category || "",
    )
  )
    return "image";
}
export function classifyFile(b) {
  const kind = fileKind(b);
  if (!kind) return b;
  const label = types[kind][0];
  return {
    ...b,
    format: kind,
    type: label,
    category:
      !b.category ||
      ["ملف وسائط", "سجل أرشيفي", "وثيقة أرشيفية"].includes(b.category)
        ? label
        : b.category,
  };
}
