// Only apply the fallback snapshot when a historical edition lacks a
// language vector. A source's country or title never supplies a language.
import snapshot from "./scan-languages.json" with { type: "json" };
import { matches } from "./advanced.js";
import collections from "./collections.json" with { type: "json" };
import libraries from "./library_sources.json" with { type: "json" };

const languages = new Map();
for (const group of [snapshot.catalogueAndPilot, snapshot.supplement]) {
  for (const [language, keys] of Object.entries(group)) {
    for (const key of keys.split(" ")) languages.set(key, language);
  }
}

function bookSource(id, archives, countries) {
  // Follow the pilot's book classification for generic text collections.
  // Never relabel an archive document, issue, map or manuscript as a book.
  const source = collections[id] || libraries[id];
  return (
    source &&
    !source[2] &&
    (!source[3] || source[3] === "texts") &&
    (!archives?.length || archives.includes(id)) &&
    (!countries?.length || countries.includes(source[1]))
  );
}

export function selectPublications(
  parts,
  { language, from, to, scope, archives, countries },
  allowed,
  laws,
) {
  const selected = [];
  for (const part of parts) {
    const declared =
      Array.isArray(part.languages) &&
      part.languages.length === part.volumes.length
        ? part.languages
        : null;
    // A posting points to an index in the original array. Null out filtered
    // rows instead of shifting the offsets of later pages and issues.
    const volumes = part.volumes.map((row, index) => {
      if (!row || (allowed && !allowed.has(row[0]))) return null;
      const [source, key, , year, , , , label, dateRange] = row;
      const scan = !laws && row.length === 5 && source !== "frUS";
      if (
        scope === "book" &&
        (!scan || !bookSource(source, archives, countries))
      )
        return null;
      let lang = label;
      if (laws || source === "frUS") lang = "en";
      if (scan) lang = declared ? declared[index] : languages.get(key);
      if (
        (language || from || to) &&
        !matches({ language: lang, year, dateRange }, { language, from, to })
      )
        return null;
      return scan && lang ? [...row, null, null, lang] : row;
    });
    if (volumes.some(Boolean)) selected.push({ ...part, volumes });
  }
  return selected;
}
