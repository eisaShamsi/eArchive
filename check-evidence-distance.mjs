import assert from "node:assert/strict";
import { distanceFacts } from "./evidence-distance.js";
import { evidenceFor } from "./cross-evidence.js";
import { placeFor } from "./places.js";
import { searchPages } from "./gulf-pages.js";

function single(text, term) {
  const facts = distanceFacts(text, term);
  assert.equal(facts.length, 1, text);
  const { sentence, ...rest } = facts[0];
  assert.ok(sentence.includes(term) || term === "خور المدفق");
  assert.ok(text.includes(sentence));
  return rest;
}
const english = {
  unit: "mi",
  value: 14,
  landmark: "Ras al Khaimah",
  direction: "WSW",
  polarity: "stated",
  approximate: true,
};
assert.deepEqual(
  single(
    "Khaur al Madfaq about 14 miles west-south-west of Ras al Khaimah",
    "Khaur al Madfaq",
  ),
  english,
);
assert.deepEqual(
  single(
    "يقع خَوْر المَدْفَق على بعد نحو ١٤ ميلاً غرب جنوب غرب رأس الخيمة.",
    "خور المدفق",
  ),
  { ...english, landmark: "رأس الخيمة" },
);
assert.deepEqual(single("تبعد دبي ٢٫٥ كم عن الشارقة.", "دبي"), {
  unit: "km",
  value: 2.5,
  landmark: "الشارقة",
  direction: "",
  approximate: false,
  polarity: "stated",
});
assert.deepEqual(
  single("Dubai is not 19 kilometers east of Sharjah.", "Dubai"),
  {
    unit: "km",
    value: 19,
    landmark: "Sharjah",
    direction: "E",
    approximate: false,
    polarity: "negated",
  },
);
assert.equal(
  single("Dubai is perhaps 100 metres from Sharjah.", "Dubai").polarity,
  "uncertain",
);
assert.equal(
  single("هل يقع خور المدفق على بعد ميلين جنوب جزيرة الحمراء؟", "خور المدفق")
    .polarity,
  "uncertain",
);
assert.equal(
  single("لم يكن خور المدفق على بعد ١٤ ميلاً من رأس الخيمة.", "خور المدفق")
    .polarity,
  "negated",
);
assert.equal(
  single("Site lies 2.5 km north-east of Abu Dhabi.", "Site").direction,
  "NE",
);
for (const invalid of [
  "Umm al Quwain, 12 miles from Dubai.",
  "The road near Dubai is 5 km west of Sharjah.",
  "Dubai is 30 miles away.",
  "Dubai. 12 km south of Abu Dhabi.",
  "Dubai in 1970 was 12 km south of Abu Dhabi.",
  "Dubai is 12 to 18 miles north of Sharjah.",
  "Dubai is -10 miles west of Sharjah.",
  "Dubai is 2–3 miles from Sharjah.",
  "Dubai is 15 miles west of the city.",
  "Dubai is 15 miles west of",
  "Dubai is 0 miles from Sharjah.",
  "Dubai is at least 5 miles south of Sharjah.",
  "New Dubai is 55 km from Sharjah.",
  "Dubai is 10 km from 1234.",
  "Dubai is 10 miles east of it.",
  "Dubai 14 mi ESE",
  "Dubai and Muscat lie 20 km from Sharjah.",
  "Dubai 1,530 km west of Sharjah",
  "Dubai is 12 km NW of Sharjah".replace("Dubai", "Dubailand"),
])
  assert.deepEqual(distanceFacts(invalid, "Dubai"), [], invalid);

assert.deepEqual(
  single(
    "يبعد خور المدفق نحو ١٤ ميلاً إلى الغرب الجنوبي الغربي من رأس الخيمة.",
    "خور المدفق",
  ),
  { ...english, landmark: "رأس الخيمة" },
);
assert.equal(
  single("تقع سنحار على بعد 14 ميلاً إلى الجنوب من صحار", "سنحار").direction,
  "S",
);
const term = "خور المدفق";
const names = [term, ...(await placeFor(term)).aliases];
const rows = searchPages(["agda", "qdl"], names, {}).items;
const { items } = evidenceFor(rows, names);
const claims = items.flatMap((item) =>
  [item, ...(item.otherExcerpts || [])].flatMap((part) =>
    distanceFacts(part.text, part.term).map(({ sentence, ...f }) => ({
      f,
      url: part.url,
      id: item.id,
    })),
  ),
);
assert.equal(claims.length, 6);
const same = claims.filter((c) => c.f.landmark === "Ras al Khaimah");
assert.equal(new Set(same.map((c) => c.id)).size, 4);
assert.ok(same.some((c) => c.url.includes("page=369")));
for (const c of same) assert.deepEqual(c.f, english);
assert.equal(claims.filter((c) => c.f.landmark === "Has al Khaimah").length, 1);
const other = claims.find((c) => c.f.landmark === "Jazirat al Hamrah");
assert.ok(other.url.endsWith("0x00008b"));
assert.deepEqual(other.f, {
  value: 2,
  unit: "mi",
  direction: "S",
  landmark: "Jazirat al Hamrah",
  approximate: true,
  polarity: "stated",
});
console.log(
  "Distance evidence passed on Arabic, English, ambiguous contexts and six measurements in Gulf records.",
);
