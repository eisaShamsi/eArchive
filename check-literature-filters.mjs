import assert from "node:assert/strict";
import { literatureRequest } from "./search-intent.js";
import { matches } from "./advanced.js";

const planning = "التخطيط الوطني الإستراتيجي";
const placeholder = "\uE0003\uE001";
for (const [text, subject, expected] of [
  [
    "احصر لي الكتب والمراجع العربية التي تناقش موضوع " +
      planning +
      " من ١٩٦٠ إلى ١٩٧٥",
    planning,
    { language: "ara", from: "1960", to: "1975" },
  ],
  [
    "كتب عن الطاقة الشمسية باللغة الإنجليزية المنشورة بين 2000 و2020",
    "الطاقة الشمسية",
    { language: "eng", from: "2000", to: "2020" },
  ],
  [
    "List English books and references on renewable energy published between 2000 and 2020",
    "renewable energy",
    { language: "eng", from: "2000", to: "2020" },
  ],
  [
    "هل يمكنك اقتراح قائمة بأهم الكتب والدراسات العربية حول الزراعة المنشورة بعد ٢٠٠٠؟",
    "الزراعة",
    { language: "ara", from: "2001" },
  ],
  [
    "أرجو تزويدي بمراجع علمية حول مصادر الطاقة المتجددة",
    "مصادر الطاقة المتجددة",
  ],
  ["ما هي أهم الدراسات الأكاديمية التي تناولت موضوع الهجرة؟", "الهجرة"],
  ["أبحث عن مراجع تتعلق بالتخطيط المحلي", "التخطيط المحلي"],
  ["مراجع تتعلق بـ «بالي»", "«بالي»"],
  ["كتب عن بالي", "بالي"],
  [
    "Could you please recommend academic books and research papers on coastal erosion?",
    "coastal erosion",
  ],
  [
    "Which books and journal articles discuss medical research?",
    "medical research",
  ],
  [
    "What are the key English scholarly articles on water security?",
    "water security",
    { language: "eng" },
  ],
  ["Find research papers about academic writing", "academic writing"],
  ["What papers should I read on renewable energy?", "renewable energy"],
  ["كتب عن تغير المناخ باللغة العربية", "تغير المناخ", { language: "ara" }],
  ["اعرض لي الدراسات المنشورة بعد 2015 عن المياه", "المياه", { from: "2016" }],
  ["كتب عن الأسواق بالفرنسية", "الأسواق", { language: "fre" }],
  ["كتب عن الأسواق، بالفرنسية ؟", "الأسواق", { language: "fre" }],
  ["German books about science", "science", { language: "ger" }],
  ["دراسات عن البورصة باللغة الصينية", "البورصة", { language: "chi" }],
  [
    "كتب عن اللسانيات المنشورة باللغة الأردية",
    "اللسانيات",
    { language: "urd" },
  ],
  ["دراسات عن الواحات قبل 1900", "الواحات قبل 1900"],
  ["كتب عن الطاقة المنشورة قبل عام ٢٠٠٠", "الطاقة", { to: "1999" }],
  [
    "تقارير عن الصحة الصادرة في سنة ۲۰۱۲",
    "الصحة",
    { from: "2012", to: "2012" },
  ],
  [
    "Papers on rice published since 1999 in French",
    "rice",
    { language: "fre", from: "1999" },
  ],
  ["Find books published before 1988 on theatre", "theatre", { to: "1987" }],
  [
    "Books about wheat published in 1900",
    "wheat",
    { from: "1900", to: "1900" },
  ],
  ["Books about rice in English", "rice", { language: "eng" }],
  ["كتب عن اللغة العربية", "اللغة العربية"],
  ["كتب عن حرب ١٩٦٧", "حرب ١٩٦٧"],
  ["كتب عن أزمة النفط في 1973", "أزمة النفط في 1973"],
  ["كتب عن الحرب من 1945 إلى 1939", "الحرب من 1945 إلى 1939"],
  ["كتب عن سوق العمل من ١٣٠٠هـ إلى ١٣٥٠هـ", "سوق العمل من ١٣٠٠هـ إلى ١٣٥٠هـ"],
  ["Books on the English language", "the English language"],
  ["Books on events after 2000", "events after 2000"],
  ["كتب عن «التاريخ من 1914 إلى 1918»", "«التاريخ من 1914 إلى 1918»"],
  [
    "كتب عن «النشر باللغة العربية» بالإنجليزية",
    "«النشر باللغة العربية»",
    { language: "eng" },
  ],
  ['Books on "Lives published after 1919"', '"Lives published after 1919"'],
  [
    "كتب عربية عن " + placeholder + " من ١٩٥٠ إلى ١٩٧٠",
    placeholder,
    { language: "ara", from: "1950", to: "1970" },
  ],
]) {
  const result = literatureRequest(text);
  assert.ok(result?.formats.length, text);
  const { formats, ...actual } = result;
  assert.deepEqual(actual, { subject, ...expected }, text);
}
for (const text of [
  "ما هي أهم مصادر الطاقة؟",
  "What are the main sources of energy?",
  "List scientific sources of energy",
  "What are books made of?",
  "«أهم الدراسات العلمية حول الزراعة»",
  "Which books and paintings discuss nature?",
  "اللغة الإنجليزية",
  "الطاقة الشمسية باللغة الفرنسية",
  "حرب ١٩٦٧",
  "published between 1990 and 1998",
  "List English books",
  "كتب عربية عن",
  "«كتب باللغة العربية عن التاريخ»",
  "English books on water in French",
])
  assert.equal(literatureRequest(text), null, text);

const filters = literatureRequest("كتب عن المياه بالفرنسية من 1990 إلى 2000");
assert.ok(matches({ language: "fre", year: "1990" }, filters));
assert.ok(matches({ language: "fr", year: "2000" }, filters));
assert.ok(!matches({ language: "fre", year: "2001" }, filters));
assert.ok(!matches({ language: "ara", year: "1992" }, filters));
console.log(
  "Bibliographic publication filters and protected literal topics passed.",
);
