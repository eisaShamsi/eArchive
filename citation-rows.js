import { toCslItem } from "./citation-data.js";
import { cleanRecord } from "./library-records.js";

function documentKey(r, item) {
  // Distinguish versions and other works that share a catalogue address.
  // A file with several digitized leaves only needs one bibliography entry.
  const common = [
    item.type,
    item.edition,
    item.volume,
    item.issue,
    item.language,
    item.translator,
  ];
  if (item.archive_location && item.archive)
    return JSON.stringify([
      item.archive,
      item.archive_location,
      item.title,
      item.issued,
      ...common,
    ]);
  if (item.type === "chapter" && !item.DOI)
    return cleanRecord({ ...r, page: "", folio: "" }).key;
  if (item.DOI || item.ISBN)
    return JSON.stringify([item.DOI?.toLowerCase() || item.ISBN, ...common]);
  // When a single viewer URL represents several scans, retain its work
  // identity but omit image positions from the bibliography key.
  if (r.page || r.folio) return cleanRecord({ ...r, page: "", folio: "" }).key;
  return r.key;
}
export function citationRows(raw) {
  const seen = new Set(),
    rows = [];
  for (const value of raw) {
    const record = cleanRecord(value);
    if (!record || seen.has(record.key)) continue;
    let item;
    try {
      item = toCslItem(record, "ref-" + (rows.length + 1));
    } catch (error) {
      // A title containing only markup can become empty after sanitizing.
      if (error instanceof TypeError) continue;
      throw error;
    }
    seen.add(record.key);
    rows.push({ item, work: documentKey(record, item) });
  }
  return rows;
}
