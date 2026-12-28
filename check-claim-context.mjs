import assert from "node:assert/strict";
import { claimContext } from "./claim-context.js";

const cases = [
  ["لم يُولَد سالم سنة ١٩٢٠.", "سالم سنة 1920", "negated"],
  ["لَيْسَ هٰذا خَوْر المــدفق.", "خور المدفق", "negated"],
  ["يُقَال إنّ آل بُوشَامِس سكنوا هنا.", "ال بوشامس", "uncertain"],
  ["هل وردت القواسم في السجل؟", "القواسم", "uncertain"],
  ["لم يثبت ذلك. وُلِدَ عيسى عام ۱۹۲۰.", "ولد عيسي عام 1920", "literal"],
  ["لا شك أن الشارقة ميناء.", "الشارقة", "literal"],
  ["لم يُذكر سالم، ولكن أحمد ورد في السجل.", "أحمد", "literal"],
  ["لم يُذكر سالم لكن أحمد ورد في السجل.", "أحمد", "literal"],
  ["سافر سالم، فهل لحق به علي؟", "سالم", "literal"],
  ["لم يغادر سالم بينما غادر راشد.", "راشد", "literal"],
  ["Is Muscat mentioned here?", "Muscat", "uncertain"],
  ["وفاته غير مؤكدة في دمشق.", "دمشق", "uncertain"],
  ["لم يسكن هناك.سالم عاش في دبي.", "دبي", "literal"],
  ["The settlement was founded on May 19, 1911.", "settlement", "literal"],
  ["He wasn’t born in Muscat.", "born in Muscat", "negated"],
  ["John may not be listed in 1820.", "John", "uncertain"],
  ["The 1892 survey did not cover Sharjah.", "Sharjah", "negated"],
  ["Only one page. No copy of the chart survived.", "one page", "literal"],
  ["The chart is missing. The chart was not found.", "the chart", "uncertain"],
  ["He was not only a merchant.", "a merchant", "literal"],
  ["Le texte ne cite pas François.", "Francois", "negated"],
  ["Le registre aurait été perdu.", "registre", "uncertain"],
  ["¿Nació en Bogotá?", "nacio en Bogota", "uncertain"],
  ["Quizás visitó Cádiz.", "Cádiz", "uncertain"],
  ["Nunca vivió en México.", "Mexico", "negated"],
  ["据说他出生于北京。", "北京", "uncertain"],
  ["他并非出生在上海。", "上海", "negated"],
  ["没有资料。广东家谱收录了此人。", "广东家谱", "literal"],
  ["北京族谱是否有记载？", "族谱", "uncertain"],
  ["The Gulf–coast archives.", "gulf coast", "literal"],
  ["A biography of Johnston.", "John", "missing"],
  ["أهل المدفقين", "المدفق", "missing"],
  ["Old town. New district.", "town new", "missing"],
  ["A graphic entry.", "(.*)", "missing"],
  ["", "", "missing"],
  [undefined, "test", "missing"],
];
for (const [text, term, expected] of cases) {
  const { kind, sentence } = claimContext(text, term);
  assert.equal(kind, expected, text);
  if (kind === "missing") assert.equal(sentence, "");
  else assert.ok(sentence && text.includes(sentence), text);
}
assert.deepEqual(
  claimContext(
    "لم يُذكر هناك. وُلِدَ سَالِمٌ في ١٩٣١. هل ثبت النسب؟",
    "ولد سالم في 1931",
  ),
  { kind: "literal", sentence: "وُلِدَ سَالِمٌ في ١٩٣١." },
);
const long = "word ".repeat(200) + "born in Jeddah " + "word ".repeat(200);
const hit = claimContext(long, "born in Jeddah");
assert.ok(
  hit.sentence.includes("born in Jeddah") &&
    hit.sentence.length <= 360 &&
    long.includes(hit.sentence),
);
const han = "示例".repeat(200) + "据说他出生在广州" + "示例".repeat(200);
assert.ok(claimContext(han, "广州").sentence.includes("据说他出生在广州"));
console.log(
  "Claim context passed: literal excerpts, multilingual negation, questions, uncertainty and clause boundaries.",
);
