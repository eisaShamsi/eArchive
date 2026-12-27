import collections from "./collections.json" with { type: "json" };
export const fold = (s) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (n) => "٠١٢٣٤٥٦٧٨٩".indexOf(n))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function libraryWords(row) {
  let words = fold(row.slice(1).join(" ") + " " + collections[row[0]]?.[0]);
  if (row[0] !== "ebooks" && /\b(qur[ʾʿʼ ]?an|koran)\b/.test(words))
    words += " القران الكريم";
  return words;
}

// A block vocabulary can rule out a match but cannot confirm one. The caller
// checks the original record again, including term order for alternate phrases.
export async function preparedRows(
  { blocks, kind, collection },
  tokens,
  alternate,
  allowed,
  signal,
) {
  const groups = [
    tokens,
    ...[...new Set(Array.isArray(alternate) ? alternate : [alternate])]
      .filter(Boolean)
      .map((name) => name.split(" ").filter(Boolean)),
  ].filter((group) => group.length);
  const matches = [];
  for (const [i, block] of blocks.entries()) {
    if (
      (collection && collection !== block.id) ||
      (allowed && !allowed.has(block.id))
    )
      continue;
    if (groups.some((terms) => terms.every((t) => block.words.includes(t))))
      matches.push(i);
  }
  const result = [];
  for (let offset = 0; offset < matches.length; offset += 5) {
    signal.throwIfAborted();
    const found = await Promise.all(
      matches.slice(offset, offset + 5).map(async (i) => {
        const file = await fetch("./indices/" + kind + "-rows-" + i + ".bin", {
          credentials: "omit",
          signal,
        });
        if (!file.ok) throw Error("index block");
        const rows = await new Response(
          file.body.pipeThrough(new DecompressionStream("gzip")),
        ).json();
        if (
          rows.length !== blocks[i].count ||
          rows.some((row) => row[0] !== blocks[i].id)
        )
          throw Error("index mismatch");
        return rows.map((row) => ({ row, words: libraryWords(row) }));
      }),
    );
    for (const batch of found) result.push(...batch);
  }
  return result;
}
