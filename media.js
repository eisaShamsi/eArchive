import {
  specialties,
  topicTypes,
  topicsArabic,
  waybackSearch,
} from "./specialties.js";
// Search source metadata only. Links point to the provider's item page.
export const mediaScopes = {
  plans: "المخططات الهندسية والمعمارية",
  newspaper: "الصحف وأعدادها",
  magazine: "المجلات وأعدادها",
  photograph: "الصور الفوتوغرافية",
  video: "الأفلام والفيديو",
  audio: "التسجيلات الصوتية",
  radio: "أرشيف الإذاعة",
  television: "أرشيف التلفزيون",
};
export const mediaExamples = {
  plans: ["طائرة", "مبنى", "محرك"],
  newspaper: ["الإمارات", "القاهرة", "London"],
  magazine: ["العربي", "العلوم", "National Geographic"],
  photograph: ["دبي", "أبوظبي", "القمر"],
  video: ["الإمارات", "الفضاء", "Apollo"],
  audio: ["زايد بن سلطان", "التاريخ الشفوي", "مقابلة"],
  radio: ["دبي آي", "BBC", "القاهرة"],
  television: ["إشحفان", "زمن طناف", "BBC"],
};
const english = new Map(
  Object.entries({
    ...topicsArabic,
    "قلعة بهلا": "Bahla Fort",
    "قلعة بهلاء": "Bahla Fort",
    طائرة: "aircraft",
    طائرات: "aircraft",
    الطائرات: "aircraft",
    المباني: "buildings",
    مبانٍ: "buildings",
    الأجهزة: "devices",
    الأدوات: "tools",
    الآليات: "machinery",
    آليات: "machinery",
    سيارة: "car",
    سفينة: "ship",
    راديو: "radio",
    دائرة: "circuit",
    قطار: "train",
    مبنى: "building",
    محرك: "engine",
    أجهزة: "devices",
    آلات: "machines",
    أدوات: "tools",
    جسر: "bridge",
    دبي: "Dubai",
    أبوظبي: "Abu Dhabi",
    "أبو ظبي": "Abu Dhabi",
    الإمارات: "United Arab Emirates",
    القاهرة: "Cairo",
    القمر: "Moon",
    الفضاء: "space",
    "التاريخ الشفوي": "oral history",
    مقابلة: "interview",
    "زايد بن سلطان": "Zayed bin Sultan",
  }),
);
export const translation = (text) => english.get(text);
const types = {
  photograph: "image",
  audio: "audio",
  video: "movies",
  radio: "audio",
  television: "movies",
};
export function archiveType(scope) {
  if (Object.hasOwn(specialties, scope)) return topicTypes(scope);
  if (scope === "all")
    return "(mediatype:texts OR mediatype:image OR mediatype:movies OR mediatype:audio)";
  if (scope === "plans") return "(mediatype:texts OR mediatype:image)";
  return "mediatype:" + (types[scope] || "texts");
}
export const mediaFilters = {
  plans:
    '(title:blueprint* OR title:schematic* OR subject:blueprints OR subject:schematics OR subject:"engineering drawings" OR subject:"technical drawings" OR subject:"architectural drawings" OR title:"floor plan" OR title:drawings OR title:مخطط* OR subject:مخططات)',
  newspaper:
    "(collection:newspapers OR subject:newspapers OR title:newspaper OR subject:صحف OR title:جريدة OR title:صحيفة)",
  magazine:
    "(collection:magazine_rack OR collection:magazines OR subject:magazines OR title:magazine OR title:مجلة OR subject:مجلات)",
  photograph:
    "(collection:photography OR subject:photograph* OR title:photo* OR subject:صور OR title:صورة OR collection:nasa)",
  video: "",
  audio: "",
  radio:
    "(collection:radio OR collection:radio-archive OR collection:oldtimeradio OR subject:radio OR title:radio OR title:إذاعة)",
  television:
    "(collection:tvarchive OR collection:television OR subject:television OR title:television OR title:تلفزيون)",
};
export function archiveFormat(d, scope) {
  if (scope !== "all") return scope;
  const groups = new Set([d.collection].flat());
  if (groups.has("tvarchive") || groups.has("television")) return "television";
  if (groups.has("radio") || groups.has("oldtimeradio")) return "radio";
  if (groups.has("newspapers")) return "newspaper";
  if (groups.has("magazine_rack") || groups.has("magazines")) return "magazine";
  if (groups.has("periodicals")) return "journal";
  if (groups.has("manuscripts")) return "manuscript";
  if (groups.has("photography")) return "photograph";
  return (
    { audio: "audio", movies: "video", image: "image" }[d.mediatype] ||
    "research"
  );
}
export const mediaEngines = {
  wayback: "أرشيف الويب · Wayback Machine",
  nasa: "ناسا · الصور والفيديو والصوت",
  commons: "ويكيميديا كومنز",
};
const nasaTypes = {
  aerial: "image",
  all: "image,video,audio",
  photograph: "image",
  video: "video",
  audio: "audio",
};
const commonsTerms = {
  maps: "(map OR atlas OR خريطة)",
  aerial: '("aerial view" OR "satellite image" OR "aerial photograph")',
  patents: '("patent drawing" OR "patent illustration")',
  museum: "(museum OR artifact OR antiquities)",
  maritime: '("ship log" OR "nautical chart" OR maritime)',
  models: "filetype:3d",
  all: "",
  plans:
    '(blueprint OR schematic OR "technical drawing" OR "floor plan" OR "architectural drawing" OR مخطط)',
  photograph: "filetype:bitmap (photograph OR photo OR صورة)",
  video: "filetype:video",
  audio: "filetype:audio",
};
export function mediaSupports(kind, scope) {
  return Object.hasOwn(kind === "nasa" ? nasaTypes : commonsTerms, scope);
}
export async function mediaSearch(
  kind,
  text,
  signal,
  { page, scope, from, to },
) {
  if (kind === "wayback") return waybackSearch(text, signal, { from, to });
  const nasa = kind === "nasa";
  const params = nasa
    ? {
        q:
          scope === "aerial"
            ? (translation(text) || text) + " Earth"
            : translation(text) || text,
        media_type: nasaTypes[scope],
        page,
        page_size: 20,
        ...(from ? { year_start: from } : {}),
        ...(to ? { year_end: to } : {}),
      }
    : {
        action: "query",
        format: "json",
        formatversion: 2,
        origin: "*",
        list: "search",
        srnamespace: 6,
        srsearch: [translation(text) || text, commonsTerms[scope]]
          .join(" ")
          .trim(),
        srlimit: 20,
        sroffset: (page - 1) * 20,
        srprop: "snippet",
      };
  const r = await fetch(
    (nasa
      ? "https://images-api.nasa.gov/search?"
      : "https://commons.wikimedia.org/w/api.php?") +
      new URLSearchParams(params),
    { signal, credentials: "omit" },
  );
  if (!r.ok) throw Error(String(r.status));
  const data = await r.json();
  if (data.error) throw Error(data.error.code);
  if (nasa) {
    const rows = data.collection.items.flatMap((item) => {
      const d = item.data?.[0];
      if (!d?.nasa_id) return [];
      return [
        {
          title: d.title,
          author: d.photographer || d.secondary_creator || d.center,
          publisher: "NASA",
          year: d.date_created?.slice(0, 4),
          summary: d.description || d.description_508,
          subjects: d.keywords,
          format:
            scope === "aerial"
              ? "aerial"
              : d.media_type === "image"
                ? "photograph"
                : d.media_type,
          url:
            "https://images.nasa.gov/details/" + encodeURIComponent(d.nasa_id),
          cover: item.links?.find(
            (x) => x.rel === "preview" && x.render === "image",
          )?.href,
        },
      ];
    });
    return {
      rows,
      more: rows.length > 0 && page * 20 < data.collection.metadata.total_hits,
    };
  }
  const rows = data.query.search.map((d) => ({
    title: d.title.replace(/^File:/, "").replaceAll("_", " "),
    excerpt: d.snippet,
    format: scope === "all" ? "records" : scope,
    category: specialties[scope] || mediaScopes[scope] || "ملف وسائط",
    url:
      "https://commons.wikimedia.org/wiki/" +
      encodeURIComponent(d.title.replaceAll(" ", "_")),
  }));
  return { rows, more: !!data.continue };
}
