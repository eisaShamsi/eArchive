import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { archivalHeadings } from "./archival-headings.js";
import { searchPages } from "./gulf-pages.js";
import { fold } from "./search-intent.js";

function index(name) {
  return JSON.parse(
    gunzipSync(
      readFileSync(new URL(`./public/indices/${name}.bin`, import.meta.url)),
    ),
  );
}
const catalogue = new Map(
  index("agda").map(([, ref, ar, en]) => [ref, [ar, en]]),
);
const pairs = [
  ["FO 371/185570", "الملك فيصل", "King Faisal"],
  ["FCO 8/1821", "الشيخ زايد", "Sheikh Zaid"],
  ["NA.0042.00000403", "الشيخ زايد", "Sheikh Zayed"],
  [
    "NA.0042.00000403",
    "الشيخ زايد بن سلطان آل نهيان",
    "Sheikh Zayed Bin Sultan Al Nahyan",
  ],
  ["NA.0042.00000818", "الشيخ زايد بن خليفة", "Sheikh Zayed Bin Khalifa"],
  [
    "NA.0042.00000204",
    "الشيخ شخبوط بن سلطان آل نهيان",
    "Sheikh Shakhbut Bin Sultan Al Nahyan",
  ],
  [
    "NA.0042.00001233",
    "الشيخ راشد بن سعيد آل مكتوم",
    "Sheikh Rashid Bin Saeed Al Maktoum",
  ],
  ["FCO 8/1760", "الأمير فهد", "Prince Fahd"],
  ["FCO 8/1884", "ريتشارد نيكسون", "Richard Nixon"],
  ["FCO 8/1208", "شاه إيران", "Shah of Iran"],
  ["FCO 8/574", "سلطان مسقط", "Sultan of Muscat"],
  ["FO 371/179946", "حاكم عجمان", "Ruler of Ajman"],
  ["FCO 8/880", "حاكم دبي", "Ruler of Dubai"],
  ["FO 371/163076", "حاكم أبوظبي", "Ruler of Abu Dhabi"],
  ["FO 371/39919", "شيخ الشارقة", "Sheikh of Sharjah"],
  ["NA.0042.00000372", "رأس الخيمة", "Ras al Khaimah"],
  ["FCO 8/524", "أبوظبي", "Abu Dhabi"],
  ["FO 371/185570", "دبي", "Dubai"],
  ["NA.0042.00000325", "الشارقة", "Sharjah"],
  ["NA.0042.00000159", "خور دبي", "Dubai Creek"],
  ["NA.0042.00000194", "خور العديد", "Khor al Odaid"],
  ["FO 371/187678", "الإمارات المتصالحة", "Trucial States"],
  ["FCO 8/1821", "الإمارات العربية المتحدة", "United Arab Emirates"],
  ["FCO 8/357", "المملكة العربية السعودية", "Saudi Arabia"],
  ["FCO 8/632", "إيران", "Iran"],
];
for (const [ref, ar, en] of pairs) {
  const titles = catalogue.get(ref);
  assert.ok(titles, ref);
  for (const [i, phrase] of [ar, en].entries()) {
    assert.ok(
      ` ${fold(titles[i])} `.includes(` ${fold(phrase)} `),
      `${ref} ${phrase} ${titles[i]}`,
    );
    const forms = archivalHeadings(phrase);
    assert.ok(forms.includes(i ? ar : en));
    assert.ok(!forms.map(fold).includes(fold(phrase)));
  }
}

const arabic = searchPages(
  ["agda"],
  ["سلطان بن سالم"],
  {},
  index("gulf-positions"),
  true,
);
assert.ok(
  arabic.items
    .flatMap((i) => i.passages)
    .some(
      (p) =>
        p.page === 288 && p.url.includes("FO/464/36") && p.wordMatches.length,
    ),
);
const english = searchPages(["qdl"], archivalHeadings("سلطان بن سالم"), {});
assert.ok(
  english.items
    .flatMap((i) => i.passages)
    .some(
      (p) =>
        p.page === 77 &&
        p.excerpt.includes(
          "Shaikh Sultan bin Salim, Ruler of Ras al Khaimah, in 1937",
        ),
    ),
);

assert.deepEqual(archivalHeadings("رَأْسُ الخيمَة"), ["Ras al Khaimah"]);
assert.deepEqual(archivalHeadings("RAS-AL-KHAIMAH"), ["رأس الخيمة"]);
assert.deepEqual(archivalHeadings("الشيخ زايد بن خليفة"), [
  "Sheikh Zayed Bin Khalifa",
]);
assert.deepEqual(archivalHeadings("Sultan bin Salim"), ["سلطان بن سالم"]);
for (const term of [
  "",
  null,
  {},
  "سالم",
  "سلطان",
  "فيصل",
  "زايد",
  "عمان",
  "Zayed",
  "Faisal",
  "الشيخ زايد بن",
  "زيارة الملك فيصل إلى دبي",
  "«الملك فيصل»",
  "دبي | Dubai",
])
  assert.deepEqual(archivalHeadings(term), []);
console.log(
  `Verified ${pairs.length} bilingual archival headings and Sultan bin Salim page evidence.`,
);
