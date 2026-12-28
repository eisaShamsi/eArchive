// Scope, Arabic label, suggested searches, Internet Archive formats and metadata filter.
const fields = {
  maps: [
    "الخرائط الجغرافية والتاريخية",
    ["الخليج العربي", "عُمان", "كولورادو"],
    "texts image",
    "subject:maps OR subject:cartography OR title:map OR title:خريطة OR title:خرائط OR collection:usgs_co",
  ],
  aerial: [
    "الصور الجوية والفضائية",
    ["دبي", "إدمونتون", "Meteor"],
    "image texts",
    'subject:"aerial photography" OR subject:"satellite imagery" OR title:"aerial view" OR title:"satellite image" OR collection:satellite_images OR collection:wcw_ap',
  ],
  patents: [
    "براءات الاختراع",
    ["إديسون", "محرك", "هاتف"],
    "texts",
    'collection:edison-patent OR collection:britishpatents OR collection:uspatentdocs OR title:patent OR subject:patents OR title:"براءة اختراع"',
  ],
  government: [
    "السجلات الحكومية",
    ["الجريدة الرسمية", "فانكوفر", "الهند"],
    "texts",
    'collection:government-documents OR collection:bcgazette OR collection:gazetteofindia OR title:gazette OR title:"الجريدة الرسمية" OR subject:legislation',
  ],
  genealogy: [
    "الأنساب والسجلات السكانية",
    ["مشجرة القواسم", "آل بو فلاح", "بني ياس", "مشجرات الأنساب", "أونتاريو"],
    "texts image",
    `collection:us_census OR subject:genealogy OR subject:census OR title:أنساب OR title:تعداد OR title:الأنساب OR title:مشجر OR title:"شجرة العائلة" OR title:"سجلات المواليد" OR title:"family tree" OR title:"family history" OR title:"genealogical chart" OR title:"pedigree chart" OR title:"parish registers" OR title:"arbre généalogique" OR title:"árbol genealógico" OR title:族谱 OR title:家譜 OR collection:bpllfhc OR collection:familyhistorylibrary`,
  ],
  diplomacy: [
    "الأرشيف الدبلوماسي",
    ["الخليج العربي", "العلاقات الخارجية", "معاهدة"],
    "texts",
    'collection:pub_foreign-relations-of-the-united-states OR subject:diplomacy OR subject:"foreign relations" OR title:treaties OR title:معاهدة OR subject:دبلوماسية',
  ],
  war: [
    "الأرشيف العسكري التاريخي",
    ["الحرب العالمية الأولى", "أروبا", "البحرية"],
    "texts image movies",
    'collection:wwi-pamphlets OR collection:aruba-guera OR subject:"military history" OR subject:"world war" OR title:"war diary" OR title:"الحرب العالمية"',
  ],
  oral: [
    "التاريخ الشفوي",
    ["آيوا", "نيفادا", "مقابلة"],
    "audio movies texts",
    'collection:unroralhistory OR collection:iowaoralhistoryproject OR subject:"oral history" OR title:"oral history" OR title:"تاريخ شفوي"',
  ],
  museum: [
    "المقتنيات المتحفية",
    ["مصر", "عملة", "خزف"],
    "image",
    "collection:clevelandart OR collection:metropolitanmuseumofart-gallery OR subject:antiquities OR subject:numismatics",
  ],
  maritime: [
    "الأرشيف البحري",
    ["سفينة", "مسقط", "الحوت"],
    "texts image",
    'collection:pemlogbooks OR collection:newbedfordfreemaritimelogbooksandjournals OR subject:logbooks OR subject:"maritime history" OR title:"ship log" OR title:سفن',
  ],
  industry: [
    "الأرشيف التجاري والصناعي",
    ["الصلب", "أثاث", "كتالوج"],
    "texts image",
    'collection:averylibrarytradecatalogs OR collection:slmtradecatalogues OR subject:"trade catalogs" OR subject:advertising OR title:كتالوج',
  ],
  webhistory: [
    "أرشيف الإنترنت التاريخي",
    ["uae.gov.ae", "bbc.com", "COVID19WebArchive"],
    "data web",
    'collection:webarchivedatasets OR collection:covid19webarchive OR subject:"web archive" OR mediatype:web',
  ],
  datasets: [
    "البيانات والإحصاءات",
    ["كندا", "الزراعة", "الإمارات"],
    "data texts",
    "subject:statistics OR subject:datasets OR title:statistics OR title:statistical OR title:إحصاءات OR title:بيانات",
  ],
  models: [
    "النماذج ثلاثية الأبعاد",
    ["مكوك", "أروبا", "القمر"],
    "software data",
    'collection:nasa-3d-resources OR collection:aruba3d OR collection:3dmodels OR collection:thingiverse OR subject:"3d model"',
  ],
  personal: [
    "الوثائق الشخصية",
    ["رسالة", "يوميات", "هاروود"],
    "texts image",
    "collection:harwooddiaries OR collection:Ila-thiell-letters OR subject:diaries OR subject:correspondence OR title:مذكرات OR title:رسائل",
  ],
};
const column = (i) =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v[i]]));
export const specialties = column(0),
  suggestions = column(1);
export const topicFilters = Object.fromEntries(
  Object.entries(fields).map(([k, v]) => [k, "(" + v[3] + ")"]),
);
export function topicTypes(scope) {
  return (
    "(" +
    fields[scope][2]
      .split(" ")
      .map((t) => "mediatype:" + t)
      .join(" OR ") +
    ")"
  );
}
export const topicsArabic = {
  "الخليج العربي": "Persian Gulf",
  عُمان: "Oman",
  عمان: "Oman",
  مسقط: "Muscat",
  كولورادو: "Colorado",
  إدمونتون: "Edmonton",
  إديسون: "Edison",
  هاتف: "telephone",
  "الجريدة الرسمية": "Gazette",
  فانكوفر: "Vancouver",
  الهند: "India",
  أونتاريو: "Ontario",
  "شجرة العائلة": "family tree",
  "مشجرات الأنساب": "genealogical chart",
  تعداد: "census",
  أسرة: "family",
  "العلاقات الخارجية": "foreign relations",
  معاهدة: "treaty",
  "الحرب العالمية الأولى": "World War",
  أروبا: "Aruba",
  البحرية: "naval",
  آيوا: "Iowa",
  نيفادا: "Nevada",
  مصر: "Egypt",
  عملة: "coin",
  خزف: "porcelain",
  سفينة: "ship",
  الحوت: "whale",
  الصلب: "steel",
  أثاث: "furniture",
  كتالوج: "catalog",
  كندا: "Canada",
  الزراعة: "agricultural",
  مكوك: "shuttle",
  رسالة: "letter",
  يوميات: "diaries",
  هاروود: "Harwood",
};
export async function waybackSearch(text, signal, { from, to }) {
  const empty = { rows: [], more: false };
  let site;
  try {
    site = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text);
  } catch {
    return empty;
  }
  if (
    !site.hostname.includes(".") ||
    site.username ||
    site.password ||
    site.port ||
    !/^https?:$/.test(site.protocol)
  )
    return empty;
  const params = new URLSearchParams({ url: site.href });
  if (from || to) params.set("timestamp", to ? to + "1231" : from + "0101");
  const r = await fetch("https://archive.org/wayback/available?" + params, {
    signal,
    credentials: "omit",
  });
  if (!r.ok) throw Error(String(r.status));
  const snap = (await r.json()).archived_snapshots?.closest;
  if (
    !snap?.available ||
    !/^\d{14}$/.test(snap.timestamp) ||
    !/^https?:\/\/web\.archive\.org\/web\/\d+\//.test(snap.url)
  )
    return empty;
  const year = snap.timestamp.slice(0, 4);
  if ((from && +year < +from) || (to && +year > +to)) return empty;
  return {
    more: false,
    rows: [
      {
        title:
          site.hostname +
          " · " +
          year +
          "-" +
          snap.timestamp.slice(4, 6) +
          "-" +
          snap.timestamp.slice(6, 8),
        author: "Internet Archive",
        summary: site.href,
        category: "لقطة مؤرشفة للموقع",
        format: "webhistory",
        year,
        url: snap.url.replace(/^http:/, "https:"),
      },
    ],
  };
}
