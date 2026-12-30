import { specialties, topicFilters } from "./specialties.js";
import {
  archiveType,
  mediaScopes,
  mediaFilters,
  mediaSupports,
  mediaEngines,
} from "./media.js";
import { language2 } from "./advanced.js";
export const scopes = {
  all: "جميع المواد",
  book: "الكتب والطبعات",
  ebook: "الكتب الإلكترونية",
  records: "الوثائق الأرشيفية",
  manuscript: "المخطوطات",
  journal: "الدوريات والمجلات والمقالات",
  ...mediaScopes,
  community: "أخبار المجتمع",
  ...specialties,
  reference: "المراجع التخصصية",
  military: "المراجع العسكرية",
  manual: "الأدلة وكتيبات المستخدم",
  report: "التقارير",
  thesis: "الرسائل العلمية",
  center: "المراكز والمؤسسات البحثية",
  translations: "الترجمات والطبعات",
};
const filters = {
  ...mediaFilters,
  ...topicFilters,
  records:
    "(collection:archives OR subject:archives OR subject:records OR subject:وثائق)",
  manuscript:
    "(subject:manuscripts OR collection:manuscripts OR subject:مخطوطات)",
  journal:
    "(collection:periodicals OR collection:magazine_rack OR title:مجلة OR subject:magazines OR subject:periodicals OR subject:دوريات)",
  reference:
    "(subject:reference OR subject:encyclopedias OR subject:dictionary OR subject:مراجع)",
  military:
    "(collection:military-manuals OR collection:dticarchive OR subject:military OR subject:عسكري)",
  manual:
    "(collection:manuals OR subject:manuals OR title:manual OR title:دليل)",
  report: "(subject:reports OR title:report OR title:تقرير)",
  thesis: "(subject:dissertations OR subject:thesis OR title:أطروحة)",
  ebook: '(format:"EPUB" OR format:"Text PDF")',
};
const cross = {
  book: "book",
  journal: "journal-article",
  reference: "reference-entry",
  report: "report",
  thesis: "dissertation",
};
const cite = {
  datasets: "Dataset",
  models: "Model",
  book: "Book",
  journal: "JournalArticle",
  report: "Report",
  thesis: "Dissertation",
};
export function supports(kind, scope, work) {
  if (work || scope === "translations") return kind === "library";
  if (scope === "genealogy" && ["agda", "british", "qdl"].includes(kind))
    return true;
  if (kind === "community")
    return ["all", "community", "newspaper", "magazine", "journal"].includes(
      scope,
    );
  if (scope === "community") return kind === "fulltext";
  if (
    kind === "fulltext" &&
    ["book", "newspaper", "magazine", "report"].includes(scope)
  )
    return true;
  if (kind === "wayback") return scope === "webhistory";
  if (
    kind === "international" &&
    (["report", "newspaper", "magazine", "ebook", "book"].includes(scope) ||
      Object.hasOwn(specialties, scope))
  )
    return true;
  if (scope === "all" || kind === "json") return true;
  if (Object.hasOwn(mediaEngines, kind)) return mediaSupports(kind, scope);
  if (kind === "broadcast")
    return ["records", "television", "radio", "video", "audio"].includes(scope);
  if (kind === "agda")
    return ["records", "photograph", "video", "audio"].includes(scope);
  if (kind === "libraryIndex")
    return ["book", "records", "manuscript", "newspaper", "magazine"].includes(
      scope,
    );
  if (kind === "europePMC") return scope === "journal";
  if (kind === "fulltext" || kind === "lawText") return scope === "records";
  if (kind === "globalDocs") return ["records", "report"].includes(scope);
  if (kind === "openalex")
    return ["thesis", "report", "journal", "book"].includes(scope);
  if (
    ["gulfText", "bombay", "guides", "nara", "finna", "partners"].includes(kind)
  )
    return scope === "records";
  if (
    [
      "international",
      "holdings",
      "british",
      "blIndex",
      "oxford",
      "cambridge",
    ].includes(kind)
  )
    return scope === "records" || scope === "manuscript";
  if (kind === "qdl") return scope === "records" || scope === "manuscript";
  if (kind === "archive") return Object.hasOwn(filters, scope);
  if (kind === "crossref") return !!cross[scope];
  if (kind === "datacite") return !!cite[scope];
  if (kind === "ror") return scope === "center";
  if (kind === "apple") return scope === "ebook";
  return scope === "book" || (kind === "google" && scope === "ebook");
}
export function endpoint(
  kind,
  text,
  term,
  { scope, page, work, language, country, from, to },
  key,
) {
  const offset = (page - 1) * 20;
  const build = (base, params) => base + "?" + new URLSearchParams(params);
  switch (kind) {
    case "archive":
      return build("https://archive.org/advancedsearch.php", {
        output: "json",
        rows: 20,
        page,
        fl: "identifier,title,creator,year,publisher,language,subject,mediatype,collection,description",
        q:
          archiveType(scope) +
          " AND " +
          term +
          (filters[scope] ? " AND " + filters[scope] : "") +
          (from || to
            ? " AND year:[" + (from || "*") + " TO " + (to || "*") + "]"
            : "") +
          (language ? " AND language:" + language : ""),
      });
    case "library":
      if (work && /^\/works\/OL\d+W$/.test(work))
        return build("https://openlibrary.org" + work + "/editions.json", {
          limit: 20,
          offset,
        });
      return build("https://openlibrary.org/search.json", {
        limit: 20,
        page,
        fields:
          "key,title,author_name,cover_i,first_publish_year,language,subject,first_sentence" +
          (language
            ? ",editions,editions.key,editions.title,editions.language,editions.cover_i"
            : ""),
        q:
          text +
          (language ? " language:" + language : "") +
          (from || to
            ? " first_publish_year:[" +
              (from || "*") +
              " TO " +
              (to || "*") +
              "]"
            : ""),
      });
    case "google":
      return build("https://www.googleapis.com/books/v1/volumes", {
        maxResults: 20,
        ...(language2(language) ? { langRestrict: language2(language) } : {}),
        startIndex: offset,
        q: text,
        ...(scope === "ebook" ? { filter: "ebooks" } : {}),
        ...(key ? { key } : {}),
      });
    case "apple":
      return build("https://itunes.apple.com/search", {
        entity: "ebook",
        country,
        limit: 200,
        term: text,
      });
    case "ror":
      return build("https://api.ror.org/v2/organizations", {
        query: text,
        page,
      });
    case "crossref":
      return build("https://api.crossref.org/works", {
        "query.bibliographic": text,
        rows: 20,
        offset,
        ...(cross[scope] || from || to
          ? {
              filter: [
                cross[scope] && "type:" + cross[scope],
                from && "from-pub-date:" + from.padStart(4, "0"),
                to && "until-pub-date:" + to.padStart(4, "0"),
              ]
                .filter(Boolean)
                .join(","),
            }
          : {}),
      });
    case "datacite":
      return build("https://api.datacite.org/dois", {
        query:
          scope === "models"
            ? '(3D OR "three-dimensional") AND (' + text + ")"
            : text,
        // DataCite interprets published as inclusive, comma-separated years.
        // Keep dates out of the user's query and filter before pagination.
        ...(from || to
          ? {
              published: [from || 1, to || 9999]
                .map((year) => String(year).padStart(4, "0"))
                .join(","),
            }
          : {}),
        "disable-facets": true,
        "fields[dois]":
          "titles,creators,types,publisher,publicationYear,language,descriptions,subjects",
        "page[size]": 20,
        "page[number]": page,
        ...(cite[scope]
          ? {
              "resource-type-id": cite[scope]
                .replace("JournalArticle", "journal-article")
                .toLowerCase(),
            }
          : {}),
      });
  }
}
// DataCite permits several descriptions, including methods, funding and
// contents. Prefer an explicitly identified abstract, wherever it occurs.
function dataCiteDescription(items) {
  if (!Array.isArray(items)) return {};
  let fallback;
  for (const item of items.slice(0, 32)) {
    const summary = item?.description;
    if (typeof summary !== "string" || !summary.trim()) continue;
    if (
      typeof item.descriptionType === "string" &&
      item.descriptionType.toLowerCase() === "abstract"
    )
      return { summary, summaryKind: "abstract" };
    fallback ||= summary;
  }
  return fallback ? { summary: fallback, summaryKind: "description" } : {};
}
export function researchRows(kind, data) {
  if (kind === "ror")
    return data.items.map((x) => ({
      title:
        x.names.find((n) => n.types.includes("ror_display"))?.value ||
        x.names[0]?.value,
      author: x.locations
        .map((l) => l.geonames_details?.country_name)
        .join("، "),
      year: x.established,
      url:
        x.links?.find(
          (l) => l.type === "website" && l.value.startsWith("https://"),
        )?.value || x.id,
      format: "center",
      category: x.types.join("، "),
    }));
  if (kind === "crossref")
    return data.message.items
      .filter((x) => x.DOI || x.URL)
      .map((x) => ({
        title: [
          x.title?.[0],
          x.subtitle?.[0] && !x.title?.[0]?.includes(x.subtitle[0])
            ? x.subtitle[0]
            : "",
        ]
          .filter(Boolean)
          .join(" — "),
        author: x.author
          ?.map((a) => a.name || [a.given, a.family].filter(Boolean).join(" "))
          .join("، "),
        publisher: x.publisher,
        summary: x.abstract,
        summaryKind: "abstract",
        subjects: x.subject,
        year: x.issued?.["date-parts"]?.[0]?.[0],
        language: x.language,
        url: x.DOI ? "https://doi.org/" + x.DOI : x.URL,
        format:
          Object.keys(cross).find((k) => cross[k] === x.type) || "research",
        category: x["container-title"]?.[0] || x.type,
      }));
  if (kind === "datacite")
    return data.data.map(({ attributes: x, id }) => ({
      title: x.titles?.[0]?.title,
      author: x.creators?.map((a) => a.name).join("، "),
      publisher: x.publisher,
      ...dataCiteDescription(x.descriptions),
      subjects: Array.isArray(x.subjects)
        ? x.subjects.slice(0, 24).map((s) => s?.subject)
        : [],
      year: x.publicationYear,
      language: x.language,
      url: "https://doi.org/" + id,
      format:
        Object.keys(cite).find(
          (k) => cite[k] === x.types?.resourceTypeGeneral,
        ) || "research",
      category: x.types?.resourceType || x.types?.resourceTypeGeneral,
    }));
}
