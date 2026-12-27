import { fold } from "./search-intent.js";

// GeoNames identifiers, not free-floating synonyms. Arabic names are editorial
// additions. Historical English forms are attested on the indexed archive pages.
const local = {
  290430: ["خور الزوراء"],
  290824: ["خور الشارقة"],
  291587: [
    "خور المدفق",
    "Khaur al Madfaq",
    "Khaur el Madfaq",
    "Khor al Madfaq",
    "Khor Madfaq",
    "Khor Midfaq",
    "خور مدفق",
  ],
  291653: ["خور خوير"],
  291694: ["خور كلباء"],
  291733: ["خور الخان"],
  291878: ["خور حليلة"],
  292113: ["خور غناضة"],
};
let authority;
const feature =
  /^(?:خور|وادي|جزيره|جبل|بحيره|خليج|راس|ميناء|حصن|قلعه|ساحل|سهل|مضيق|محميه|سد|شاطي|مطار|حديقه|متحف|مسجد|جامعه|مدرسه|قصر|برج|سوق|مناره) /;
function compile(records) {
  const index = new Map();
  for (const [id, forms] of Object.entries(records)) {
    const names = [...new Set([...(local[id] || []), ...forms])];
    for (const name of names) {
      const key = fold(name);
      if (!key.includes(" ")) continue;
      const previous = index.get(key);
      if (!previous) index.set(key, { id, names });
      else if (previous.id !== id) index.set(key, { ambiguous: true });
    }
  }
  return index;
}

// Never split a verified feature name into two unrelated topics. Restrict
// automatic expansion to named features, not homonyms such as a person's name.
export async function placeFor(text) {
  const key = fold(text);
  if (!key.includes(" ") || key.length > 100) return;
  if (!authority) {
    authority = import("./places-ae.json", { with: { type: "json" } })
      .then(({ default: records }) => compile(records))
      .catch(() => {
        authority = undefined;
        return null;
      });
  }
  const records = await authority;
  const place = records?.get(key);
  if (!place?.names?.some((name) => feature.test(fold(name)))) return;
  const aliases = new Map();
  for (const name of place.names) {
    const k = fold(name);
    if (k !== key && records.get(k)?.id === place.id && !aliases.has(k))
      aliases.set(k, name);
  }
  return { place: place.id, aliases: [...aliases.values()].slice(0, 8) };
}
