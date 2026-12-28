import { fold } from "./search-intent.js";

// Retrieval phrases only. A title such as "Sheikh Zayed" can refer to
// different people. Never infer identity or expand a full name to a title.
// Bilingual AGDA title references are checked in check-archival-headings.mjs.
const headings = [
  // Arabic phrase in FO 464/36 p.288 (positions only), English in
  // QDL IOR/R/15/1/731(2) p.77. This is a transliteration for retrieval.
  ["سلطان بن سالم", "Sultan bin Salim"],
  ["الملك فيصل", "King Faisal"],
  ["الشيخ زايد", "Sheikh Zaid", "Sheikh Zayed"],
  ["الشيخ زايد بن سلطان آل نهيان", "Sheikh Zayed Bin Sultan Al Nahyan"],
  ["الشيخ زايد بن خليفة", "Sheikh Zayed Bin Khalifa"],
  ["الشيخ شخبوط بن سلطان آل نهيان", "Sheikh Shakhbut Bin Sultan Al Nahyan"],
  ["الشيخ راشد بن سعيد آل مكتوم", "Sheikh Rashid Bin Saeed Al Maktoum"],
  ["الأمير فهد", "Prince Fahd"],
  ["ريتشارد نيكسون", "Richard Nixon"],
  ["شاه إيران", "Shah of Iran"],
  ["سلطان مسقط", "Sultan of Muscat"],
  ["حاكم عجمان", "Ruler of Ajman"],
  ["حاكم دبي", "Ruler of Dubai"],
  ["حاكم أبوظبي", "Ruler of Abu Dhabi"],
  ["شيخ الشارقة", "Sheikh of Sharjah"],
  ["رأس الخيمة", "Ras al Khaimah"],
  ["أبوظبي", "Abu Dhabi"],
  ["دبي", "Dubai"],
  ["الشارقة", "Sharjah"],
  ["خور دبي", "Dubai Creek"],
  ["خور العديد", "Khor al Odaid"],
  ["الإمارات المتصالحة", "Trucial States"],
  ["الإمارات العربية المتحدة", "United Arab Emirates"],
  ["المملكة العربية السعودية", "Saudi Arabia"],
  ["إيران", "Iran"],
];

const index = new Map();
for (const group of headings) {
  for (const form of group) {
    const key = fold(form);
    index.set(key, index.has(key) && index.get(key) !== group ? null : group);
  }
}

export function archivalHeadings(term) {
  if (typeof term !== "string" || term.length > 160 || /[«»“”"|｜]/u.test(term))
    return [];
  const key = fold(term);
  const group = index.get(key);
  return group
    ? group.filter(
        (form) => fold(form) !== key && index.get(fold(form)) === group,
      )
    : [];
}
