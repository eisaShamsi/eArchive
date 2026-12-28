// Retrieval terms may be broader than a single entity. Link only the
// names attached to the selected authority, or a researcher's explicit list.
const unique = (values) => [
  ...new Set(
    values
      .filter((v) => typeof v === "string")
      .map((v) => v.trim())
      .filter(Boolean),
  ),
];

// The same unvocalized Arabic spelling can denote two different places.
// Retrieval remains broad, but a numerical claim needs a clear referent.
function placeKey(term) {
  const raw = term.normalize("NFC").replace(/ـ/g, "").trim();
  if (raw.replace(/[\u064b-\u0652]/g, "") !== "عمان") return "";
  if (/م[\u064b-\u0652]*ّ/u.test(raw)) return "amman";
  if (raw.startsWith("عُ")) return "oman";
  return "ambiguous";
}

export function preciseMention(term, sentence) {
  const place = placeKey(term);
  if (!place) return true;
  if (place === "ambiguous") return false;
  const matches = (sentence.match(/[\p{L}\p{M}]+/gu) || [])
    .map(placeKey)
    .filter(Boolean);
  return matches.length > 0 && matches.every((k) => k === place);
}

export function comparisonSubject(group, claim = "", separate = false) {
  const override = claim.trim();
  const terms = unique(
    override
      ? override.split(/[|｜]/u)
      : [group.term, ...(group.aliases || [])],
  );
  const authority = group.entity || group.place || group.links?.length;
  const manual = !!override || group.manual;
  const ambiguous =
    (!manual && !!group.ambiguous) || placeKey(terms[0] || "") === "ambiguous";
  const allowed = override
    ? terms
    : group.authorityAliases || group.aliases || [];
  const names =
    !ambiguous && (manual || (authority && !group.exact))
      ? terms.filter(
          (t) =>
            (t === terms[0] || allowed.includes(t)) &&
            placeKey(t) !== "ambiguous",
        )
      : [];
  const eligible = names.length > 1;
  const linkedTerms = !separate && eligible ? names : [];
  return {
    terms,
    linkedTerms,
    eligible,
    basis: !linkedTerms.length ? "" : manual ? "manual" : "authority",
    ambiguous,
  };
}

export function searchSubjects({
  lookup,
  meaning,
  intent,
  reading,
  context,
  spellings = [],
}) {
  const aliases = meaning?.aliases || reading?.names || intent?.names || [];
  const data = meaning || intent || {};
  const primary = {
    term: lookup,
    aliases: [...aliases, ...spellings],
    authorityAliases: data.authorityAliases || aliases,
    entity: data.entity,
    place: data.place,
    links: data.links,
    manual: data.manual,
    exact: data.exact,
    ambiguous: data.ambiguous,
  };
  return [primary, ...(context?.groups || []).slice(1).filter((g) => g.paired)];
}
