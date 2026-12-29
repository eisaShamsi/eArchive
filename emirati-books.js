import records from "./emirati-books.json" with { type: "json" };
import { fold } from "./search-intent.js";

const names = {
  "سلطان بن محمد القاسمي": [
    "الشيخ الدكتور سلطان بن محمد القاسمي",
    "حاكم الشارقة",
    "HH Sheikh Dr Sultan bin Muhammad Al Qasimi",
    "Sultan bin Mohammed Al Qasimi",
    "Sultan bin Mohammad Al Qasimi",
    "Sultan Alqasimi",
    "Sultan Al-Qassimi",
    "Sharjah",
    "Sultan ben Mohammed",
    "苏丹·本·穆罕默德·卡西米",
  ],
  "محمد بن راشد آل مكتوم": [
    "الشيخ محمد بن راشد آل مكتوم",
    "حاكم دبي",
    "HH Sheikh Mohammed bin Rashid Al Maktoum",
    "Mohamed bin Rashid Al Maktoum",
    "Muhammad bin Rashid Al Maktoum",
    "Mohammad bin Rashed Al Maktoum",
    "AlMaktoum",
    "Dubai",
    "Mohammed ben Rachid",
    "穆罕默德·本·拉希德·阿勒马克图姆",
  ],
};
export const emiratiBooks = records.map(({ offer, coverSource, ...r }) => ({
  ...r,
  category: "إصدارات الإمارات",
  type: "الكتب",
  format: "book",
  summary: r.brief[0],
  // Candidate retrieval and final intent scoring need the same translations.
  catalogueAliases: [
    ...names[r.author],
    ...r.keywords.split(" · "),
    "إصدارات الإمارات",
    "كتب إماراتية",
    "مؤلفات الإمارات العربية المتحدة",
    "UAE",
    "United Arab Emirates",
    "Émirats",
    "Emiratos",
    "阿联酋",
    ...r.brief,
  ],
  offers: offer
    ? [[r.refs[0][0], offer, r.refs[0][1], "AED", "2026-12-29T08:17:00Z"]]
    : [],
}));
const terms = new Map(
  emiratiBooks.map((r) => [
    r.id,
    fold(
      [
        r.title,
        r.author,
        ...r.catalogueAliases,
        r.year,
        r.code,
        r.publisher,
      ].join(" "),
    ),
  ]),
);
export function matchesEmiratiBook(id, query) {
  const text = terms.get(id);
  if (!text) return false;
  const parts = fold(query)
    .split(" ")
    .filter((w) => !["للكاتب", "للمؤلف", "للشيخ"].includes(w));
  return parts.length > 0 && parts.every((w) => w && text.includes(w));
}
