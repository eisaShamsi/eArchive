const key = (s) =>
  String(s || "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[ى]/g, "ي")
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
const author = (b) => key(b.author?.replace(/^\s*(?:دكتور|د|dr)\s*\.\s*/i, ""));
function sameAuthor(a, b) {
  if (!author(a) || !author(b)) return false;
  if (author(a) === author(b)) return true;
  const tokens = (x) => x.author.toLowerCase().match(/[a-z]+/g) || [];
  const left = tokens(a),
    right = tokens(b);
  // Require the same surname and at least two corresponding given names.
  return (
    left.length >= 3 &&
    left.length === right.length &&
    left.at(-1) === right.at(-1) &&
    left.at(-1).length > 2 &&
    left.every(
      (x, i) =>
        x === right[i] ||
        ((x.length === 1 || right[i].length === 1) && x[0] === right[i][0]),
    )
  );
}
function titleParts(b) {
  let title = b.title.trim();
  const by = title.match(/^(.+) by (.+)$/i);
  if (by && key(by[2]) === author(b)) title = by[1];
  // Publishers may prefix the series and issue or append the issue and series.
  const prefix = title.match(/^سلسلة\s+(.+?)\s+(\d+)\s*[:–-]\s*(.+)$/);
  const suffix = title.match(/^(.+?)\s+(\d+)\s+[-–]\s+(.+)$/);
  if (prefix) return [prefix[3], prefix[1] + prefix[2]];
  if (suffix) return [suffix[1], suffix[3] + suffix[2]];
  return [title, ""];
}
export function sameBook(a, b) {
  if (a.id === b.id || (a.code && a.code === b.code)) return true;
  if (!sameAuthor(a, b)) return false;
  const [x, i] = titleParts(a),
    [y, j] = titleParts(b);
  return !!key(x) && key(x) === key(y) && (!i || !j || key(i) === key(j));
}
export const lookupTitle = (b) => titleParts(b)[0];
export function groupOffers(book, rows) {
  const groups = { new: [], used: [], ebook: [] };
  const seen = new Map();
  for (const item of [book, ...rows]) {
    if (!item.offers.length || !sameBook(book, item)) continue;
    const type =
      item.condition === "used"
        ? "used"
        : item.format === "ebook"
          ? "ebook"
          : "new";
    for (const offer of item.offers) {
      const prior = seen.get(offer[2]);
      if (prior) {
        if (Date.parse(offer[4]) > Date.parse(prior.offer[4]))
          Object.assign(prior, { offer, item });
        continue;
      }
      const row = { offer, item };
      seen.set(offer[2], row);
      groups[type].push(row);
    }
  }
  return groups;
}
