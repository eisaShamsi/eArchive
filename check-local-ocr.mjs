import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expanded } from "./catalogues.js";
import { localPart } from "./local-ocr.js";
let remote = [];
const binary = await readFile("public/indices/ocr-20261225.bin");
global.fetch = async (url) => {
  if (url.endsWith("/text.json")) return Response.json({ parts: remote });
  assert.equal(url, "./indices/ocr-20261225.bin");
  return new Response(binary);
};
const query = async () =>
  expanded(
    { kind: "fulltext" },
    "toronto",
    undefined,
    { allowed: new Set(["canadianpamphlets"]) },
    (s) => s,
    new Map(),
  );
const hits = (await query()).rows;
assert.ok(hits.length > 0);
assert.ok(
  hits.every(
    (row) =>
      row.url.includes("archive.org/details/100glimpsesoftor") &&
      row.url.includes("/page/n"),
  ),
);
remote = [{ name: "part-1", volumes: [["other", localPart.volumes[0][1]]] }];
const filtered = (await query()).rows;
assert.ok(filtered.length > 0 && filtered.length < hits.length);
assert.ok(filtered.every((row) => row.url.includes("_0/page/")));
console.log(hits[0].url);
// Exercise packaged, sharded OCR while the remote manifest is unavailable.
global.fetch = async (url) => {
  if (url.endsWith("/text.json")) throw new Error("network");
  assert.match(url, /^\.\/indices\/part-local-\d+\/\d+\.bin$/);
  return new Response(await readFile("public/" + url.slice(2)));
};
for (const [source, word] of [
  ["nationallibraryofscotland", "gordon"],
  ["bombay", "bombay"],
]) {
  const result = await expanded(
    { kind: "fulltext" },
    word,
    new AbortController().signal,
    { allowed: new Set([source]) },
    (s) => s,
    new Map(),
  );
  assert.match(result.note, /المرفقة/);
  assert.ok(result.rows.length > 0, source);
  assert.ok(result.rows.every((row) => row.url.includes("/page/n")));
  console.log(source, result.rows[0].url);
}
for (const [source, word, key] of [
  ["al-jazirah-user-uploads", "دمشق", "AlJazirah1935SyriaArabic/page/n0/"],
  [
    "al-gomhuria-user-uploads",
    "الامارات",
    "AlGomhuria1983EgyptArabic/page/n3/",
  ],
  [
    "diarioelsiglomontevideo",
    "montevideo",
    "ElSiglo_1867-09-29_00908/page/n0/",
  ],
  ["kjnp-archive", "中國", "kjnp-1910-01-07/page/n1/"],
  ["lat-pau-archive", "二十", "lat-pau-1887.12.17/page/n0/"],
  [
    "shishi-xinbao-archive",
    "十月五",
    "shishi-xinbao-chongqing-1942.05.13/page/n3/",
  ],
  ["jcbphilippines", "tagala", "artedelalenguata00tota/page/n4/"],
  ["thomasfisherarabic", "الله", "adabalmuridinfia00unse/page/n22/"],
  ["fbis-reports-middle-east-africa", "egypt", "micro_IA1176908_0001/page/n6/"],
]) {
  const result = await expanded(
    { kind: "fulltext" },
    word,
    new AbortController().signal,
    { allowed: new Set([source]) },
    (s) => s,
    new Map(),
  );
  assert.ok(result.rows.some((row) => row.url.includes(key)));
}
for (const [source, word, link] of [
  [
    "jprs-reports-near-east-north-africa",
    "dubai abu dhabi",
    "details/jprs-report_jprs-81769/page/n37/mode/1up",
  ],
  ["bombay", "karachi badin", "download/dli.ministry.08910/SR241.pdf#page=2"],
  ["bombay", "gokak dharwar", "download/dli.ministry.21467/SR138.pdf#page=2"],
  [
    "bombay",
    "historical summary protection",
    "download/ReportOnTheAdministrationOfTheBombayPresidencyForTheYear191920/TXT/00000005.txt",
  ],
  [
    "bombay",
    "gazette impetus objects",
    "download/BombayGovernmentGazettePartV/TXT/OOOO0005.txt",
  ],
]) {
  const result = await expanded(
    { kind: "fulltext" },
    word,
    new AbortController().signal,
    { allowed: new Set([source]) },
    (s) => s,
    new Map(),
  );
  assert.ok(
    result.rows.some((r) => r.url === "https://archive.org/" + link),
    word,
  );
}
for (const [source, word, page] of [
  ["saiab", "salinity", "biologyecologyof2199whit/page/n14/"],
  ["westbengalsecretariat", "cultivation", "wbsl.1/page/n3/"],
  ["govph", "manila", "1911ExecutiveOrders/page/n6/"],
  ["library_of_congress", "trucial oman", "arabiacradleofis01zwem/page/n24/"],
  ["toronto", "bahrain gulf oman", "31761115524191/page/n12/"],
]) {
  const result = await expanded(
    { kind: "fulltext" },
    word,
    new AbortController().signal,
    { allowed: new Set([source]) },
    (s) => s,
    new Map(),
  );
  assert.ok(
    result.rows.some((row) => row.url.includes(page)),
    source,
  );
}
for (const [word, path] of [
  ["dindori nasik", "dli.ministry.21451/SR264.pdf#page=3"],
  ["aqueducts", "india.history.resource.92411/92411.pdf#page=9"],
  [
    "muscat bushire gulf",
    "tdl.tdl_0ac866-bombay-presidency-_-poastal-lines/TVA_TNA_MAP_00964_679.jpg",
  ],
  ["persian gulf gujarat", "historyofgujartg54652gut/54652-8.txt"],
  ["1926 kelly police", "india.history.resource.41761/41761.pdf#page=5"],
]) {
  const { rows } = await expanded(
    { kind: "fulltext" },
    word,
    new AbortController().signal,
    { allowed: new Set(["bombay"]) },
    (s) => s,
    new Map(),
  );
  assert.ok(
    rows.some((r) => r.url === "https://archive.org/download/" + path),
    word,
  );
}

// Historical Gulf editions use multiple spellings of the same place.
for (const [source, query, page] of [
  ["booksbylanguage_arabic", "البحرين العرب", "1319-1900/page/n98/"],
  ["booksbylanguage_arabic", "مسقط الخليج", "20240628_20240628_0643/page/n50/"],
  [
    "booksbylanguage_arabic",
    "جزيرة العرب",
    "20211113_20211113_1126/page/n752/",
  ],
  [
    "oman-air-inflight",
    "muscat festival",
    "oman-air-wings-of-oman-2006-vol1-en/page/n24/",
  ],
  [
    "loc-congressional-research-service",
    "abu dhabi",
    "crs-rs21852.160/page/n6/",
  ],
  [
    "loc-congressional-research-service",
    "persian gulf",
    "crs-rs21534.128/page/n1/",
  ],
  [
    "palestine-bulletin",
    "jerusalem",
    "plo-information-bulletin.1975-07/page/n4/",
  ],
  [
    "oeuvresecritesducheickmisbahouwaguebaraouelimali",
    "العلماء",
    "bayaorpledgeofal00chei/page/n11/",
  ],
  ["diario-de-lisboa", "porto", "cc_dl_05739.003.00364/page/n3/"],
  ["DiarioDeValencia", "barcelona", "DiarioDeValencia_19110318_0001/page/n2/"],
  [
    "booksbylanguage_arabic",
    "الشارقة هرمز",
    "20201119_20201119_0752/page/n43/",
  ],
  [
    "booksbylanguage_arabic",
    "هرمز البرتغاليين",
    "20201119_20201119_0746/page/n139/",
  ],
  [
    "digitallibraryindia",
    "بحر فارس جزيرة العرب",
    "in.ernet.dli.2015.488534/page/n45/",
  ],
  ["corriere-della-somalia", "mogadiscio", "1950.04.1/page/n0/"],
  ["diariooficialuruguay", "aduana", "DiarioOficialUruguay_19050913/page/n10/"],
  ["hongkongdaily", "persian gulf", "NPCM19260913/page/n4/"],
  ["japan-times", "yokohama london", "japan-times-1865-09-08/page/n0/"],
  ["digitallibraryindia", "عمان ظفار", "in.ernet.dli.2015.488620/page/n168/"],
  [
    "digitallibraryindia",
    "sharjah abu musa",
    "in.ernet.dli.2015.207824/page/n49/",
  ],
  [
    "newspaperarchive-egyptian-gazette",
    "persian gulf",
    "egyptian-gazette-1882-08-18/page/n3/",
  ],
  [
    "jerusalem-dawn",
    "arab gulf states",
    "jerusalem-dawn.1982-09-10x16/page/n12/",
  ],
  ["haitiliberte", "seisme", "haiti_liberte_2010.04.07/page/n3/"],
  [
    "parlamento-uruguay",
    "montevideo",
    "ute_discusion_parlamentaria_1912/page/n2/",
  ],
  ["b30871827", "sharjah khaimah", "s4id11857570/page/n43/"],
  [
    "digitallibraryindia",
    "sharjah ajman abuthabi",
    "in.ernet.dli.2015.206816/page/n170/",
  ],
  [
    "digitallibraryindia",
    "sharga town pearl industry",
    "in.ernet.dli.2015.206964/page/n1849/",
  ],
  ["library-of-nepal", "kathmandu", "10331.-e-17616-history-of-nepal/page/n5/"],
  ["curacao-caribbean", "venezuela", "AMIGOE-1884-01-05/page/n1/"],
  ["vietnam-courier", "hanoi", "1974-02-vietnam-courier/page/n4/"],
]) {
  const result = await expanded(
    { kind: "fulltext" },
    query,
    new AbortController().signal,
    { allowed: new Set([source]) },
    (s) => s,
    new Map(),
  );
  assert.ok(
    result.rows.some((r) => r.url.includes(page)),
    query,
  );
}

// Packaged matches should arrive without waiting for the network. The next
// request must still search the first remote shard and return its exact page.
const packaged = global.fetch;
let downloads = 0;
global.fetch = async (url) => {
  if (url.endsWith("/text.json"))
    return Response.json({
      parts: [
        {
          name: "part-90",
          volumes: [["bombay", "remote-test", "Survey", "1900", 4]],
          shards: 1,
        },
      ],
    });
  if (url.endsWith("/part-90/0.bin")) {
    downloads++;
    const data = { muscat: [[0, [1]]], bushire: [[0, [1]]], gulf: [[0, [1]]] };
    const body = Response.json(data).body.pipeThrough(
      new CompressionStream("gzip"),
    );
    return new Response(body);
  }
  return packaged(url);
};
const searchMap = (cursor) =>
  expanded(
    { kind: "fulltext", cursor },
    "muscat bushire gulf",
    new AbortController().signal,
    { allowed: new Set(["bombay"]) },
    (s) => s,
    new Map(),
  );
const local = await searchMap();
assert.ok(local.rows.some((r) => r.url.endsWith("TVA_TNA_MAP_00964_679.jpg")));
assert.ok(local.more);
assert.equal(downloads, 0);
const more = await searchMap(local.cursor);
assert.equal(downloads, 1);
assert.equal(
  more.rows[0].url,
  "https://archive.org/details/remote-test/page/n1/mode/1up",
);
assert.equal(more.more, false);

// Confirm a late alternative, supplied to a body search, reaches real OCR
// pages and survives evidence filtering even if the index host is offline.
const { search } = await import("./sources.js");
const { readingPlan, readingEngines, qualify } = await import("./reading.js");
global.fetch = packaged;
for (const [source, q, synonyms, path] of [
  [
    "library_of_congress",
    "عُمان المتصالحة",
    "ساحل عمان | ساحل الصلح | Trucial Oman",
    "arabiacradleofis01zwem/page/n24/",
  ],
  [
    "vietnam-courier",
    "هانوي",
    "河內 | ハノイ | Ханой | Hanoi",
    "1974-02-vietnam-courier/page/n4/",
  ],
  [
    "library-of-nepal",
    "كاتماندو",
    "काठमाडौँ | Катманду | 加德滿都 | Kathmandu",
    "10331.-e-17616-history-of-nepal/page/n5/",
  ],
]) {
  const plan = readingPlan(q, { within: "body", synonyms });
  const [engine] = readingEngines(
    [{ kind: "fulltext" }],
    plan,
    "all",
    () => false,
  );
  const response = await search(engine, q, new AbortController().signal, "", {
    scope: "all",
    page: 1,
    allowed: new Set([source]),
  });
  const proof = response.items
    .map((row) => qualify(row, plan, engine.kind))
    .find((row) => row?.refs[0][1].includes(path));
  assert.equal(proof?.fullTextQuery, plan.names.at(-1), source);
}
