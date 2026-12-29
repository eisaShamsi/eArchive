import records from "./emirati-books.json" with { type: "json" };
import { fold } from "./search-intent.js";

const names = {
  "سلطان بن محمد القاسمي":
    "الشيخ الدكتور حاكم الشارقة HH Sheikh Dr Sultan bin Muhammad Mohammed Mohammad Al Qasimi Qasimi Alqasimi Al-Qassimi Sharjah Sultan ben Mohammed 苏丹·本·穆罕默德·卡西米",
  "محمد بن راشد آل مكتوم":
    "الشيخ حاكم دبي HH Sheikh Mohammed Mohamed Muhammad Mohammad bin Rashid Rashed Al Maktoum AlMaktoum Dubai Mohammed ben Rachid 穆罕默德·本·拉希德·阿勒马克图姆",
};
export const emiratiBooks = records.map(({ offer, coverSource, ...r }) => ({
  ...r,
  category: "إصدارات الإمارات",
  type: "الكتب",
  format: "book",
  summary: r.brief[0],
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
        names[r.author],
        r.keywords,
        r.year,
        r.code,
        r.publisher,
        "إصدارات الإمارات كتب إماراتية مؤلفات الإمارات العربية المتحدة UAE United Arab Emirates Émirats Emiratos 阿联酋",
        ...r.brief,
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
