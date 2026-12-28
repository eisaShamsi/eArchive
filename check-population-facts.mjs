import assert from "node:assert/strict";
import { populationFacts } from "./population-facts.js";

// Synthetic sentence fixtures exercise grammar and attribution, not rankings.
for (const [sentence, term, year, value, polarity = "stated"] of [
  ["بلغ عدد سُكّان دبي ٣٬١٢٣٬٤٥٦ نسمة عام ٢٠٢٠م.", "دبي", 2020, 3123456],
  ["في عام ۱۹۵۰، كان عدد سكان الشارقة ۱۲٬۳۴۵ نسمة.", "الشارقة", 1950, 12345],
  ["عدد سكان أبوظبي في سنة ١٩٩٠ هو ٤٠٠٬٠٠٠ نسمة.", "أبوظبي", 1990, 400000],
  ["لم يبلغ عدد سكان مسقط عام 1980 1000 نسمة.", "مسقط", 1980, 1000, "negated"],
  ["هل بلغ عدد سكان الخور ٨٤٢ نسمة عام ١٩٢٠؟", "الخور", 1920, 842, "uncertain"],
  ["The population of York was 15,400 in 1850.", "York", 1850, 15400],
  ["In 1850, York had a population of 15,400.", "York", 1850, 15400],
  ["York’s population in 1850 was 15400 people.", "York", 1850, 15400],
  ["As of 1990, St Albans had 102,400 inhabitants.", "St Albans", 1990, 102400],
  ["York did not have 3,200 residents in 1850.", "York", 1850, 3200, "negated"],
  [
    "Was the population of York 1,234 in 1900?",
    "York",
    1900,
    1234,
    "uncertain",
  ],
  [
    "York may have had 45,678 inhabitants in 1764.",
    "York",
    1764,
    45678,
    "uncertain",
  ],
  ["En 1870, Lyon comptait 345 678 habitants.", "Lyon", 1870, 345678],
  [
    "La population d’Orléans était de 99 456 habitants en 1954.",
    "Orléans",
    1954,
    99456,
  ],
  [
    "La population de Lyon n'était pas de 250 000 en 1850.",
    "Lyon",
    1850,
    250000,
    "negated",
  ],
  ["En 2000, Cádiz tenía 123.456 habitantes.", "Cádiz", 2000, 123456],
  [
    "La población de Madrid en 2020 era de 3.334.730 habitantes.",
    "Madrid",
    2020,
    3334730,
  ],
  [
    "¿En 2000, Madrid tenía 123456 habitantes?",
    "Madrid",
    2000,
    123456,
    "uncertain",
  ],
  ["2020年，北京人口为123456人。", "北京", 2020, 123456],
  ["北京在2020年的人口为12,345人。", "北京", 2020, 12345],
  ["北京在2020年没有12345名居民。", "北京", 2020, 12345, "negated"],
  ["臺北在2020年的人口是12345人嗎？", "臺北", 2020, 12345, "uncertain"],
  ["Berlin hatte 1870 345.678 Einwohner.", "Berlin", 1870, 345678],
  ["Im Jahr 1870 hatte Berlin 345.678 Einwohner.", "Berlin", 1870, 345678],
  ["Berlin hatte im Jahr 1870 345.678 Einwohner.", "Berlin", 1870, 345678],
  ["Em 1990, Lisboa tinha 580.000 habitantes.", "Lisboa", 1990, 580000],
]) {
  assert.deepEqual(
    populationFacts(sentence, term),
    [{ event: "population", year, calendar: "CE", value, polarity, sentence }],
    sentence,
  );
}

for (const [text, term] of [
  ["York had 15,400 inhabitants."],
  ["In 1850. York had 15,400 inhabitants."],
  ["York had 15,400 inhabitants. London had 30,000 in 1850."],
  ["New York had 15,400 inhabitants in 1850."],
  ["Yorkshire had 15,400 inhabitants in 1850."],
  ["York and Leeds had 15,400 inhabitants in 1850."],
  ["The population of metropolitan York was 15,400 in 1850."],
  ["The population of York County was 15,400 in 1850."],
  ["The rural population of York was 15,400 in 1850."],
  ["The population of York was 15,400 in 1850, including Leeds."],
  ["The population of York was 15,400 per square mile in 1850."],
  ["The population density of York was 230 in 1850."],
  ["York had a population of 15,400 households in 1850."],
  ["The population of York was 0.75% in 1850."],
  ["The population of York increased by 400 in 1850."],
  ["In 1850, York had an estimated population of 15,400."],
  ["The population of York was about 15,400 in 1850."],
  ["In 1850, York had a population of 2 million."],
  ["In 1850, York had a population of 2…"],
  ["The population of York was 15,400–16,400 in 1850."],
  ["York had 15,400 inhabitants in 1850–1851."],
  ["York had 15,400 inhabitants in 1410 AH."],
  ["York had 15,400 inhabitants in 1800 BC."],
  ["York had 15,400 inhabitants in 1850 and 800 in 1851."],
  ["York had 1,23,456 inhabitants in 1850."],
  ["York had 1,234 567 inhabitants in 1850."],
  ["York had 2.345 inhabitants in 1850."],
  ["York had 0001 inhabitants in 1850."],
  ["York had 100000000000 inhabitants in 1850."],
  ["York had 123 inhabitants in 1850.", "(.*)"],
  ["York had 123 inhabitants in 1850.", ""],
  ["York had 123 inhabitants in 1850.", null],
  ["@ had 123 inhabitants in 1850."],
  [null, "York"],
  ["بلغ عدد سكان دبي الكبرى ٩٩٩ نسمة عام ٢٠٢٠.", "دبي"],
  ["بلغ عدد سكان دبي ٤٬٥٦٧ نسمة عام ١٤٤٢هـ.", "دبي"],
  ["بلغ عدد سكان دبي نحو ٤٬٥٦٧ نسمة عام ١٩٠٠.", "دبي"],
  ["زاد عدد سكان دبي ١٥٠ نسمة في عام ١٩٥٠.", "دبي"],
  ["بلغ عدد سكان دبي ٣٫٥ مليون نسمة عام ٢٠٢٠.", "دبي"],
  ["La population de Lyon était de 12,345 en 1950.", "Lyon"],
  ["Madrid tenía 16,200 habitantes en 1950.", "Madrid"],
  ["En 1950, Madrid tenía unos 230.000 habitantes.", "Madrid"],
  ["北京在2020年的人口约为123456人。", "北京"],
  ["北京市区在2020年的人口为123456人。", "北京"],
  ["北京在2020年的人口为23万人。", "北京"],
])
  assert.deepEqual(
    populationFacts(text, term === undefined ? "York" : term),
    [],
    String(text),
  );

const cases = populationFacts(
  "York had 123 inhabitants in 1600. Leeds had 888 inhabitants in 1600. York had 456 inhabitants in 1620.",
  "York",
);
assert.deepEqual(
  cases.map(({ year, value }) => [year, value]),
  [
    [1600, 123],
    [1620, 456],
  ],
);
console.log("Population counts, exact subjects, dates and qualifiers passed.");
