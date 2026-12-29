import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import {
  affiliationURL,
  entries,
  courses,
  publications,
  findAcademic,
  groupWorks,
  institutions,
  loadDirectory,
  selected,
} from "./academic-data.js";

import terms from "./academic-aliases.json" with { type: "json" };
import { sectors } from "./ui-locales/academic.js";

const asset = readFileSync(
  new URL("./public/indices/academic.bin", import.meta.url),
);
const { rows, release } = JSON.parse(gunzipSync(asset));
const ror = /^0[a-z\d]{6}\d{2}$/;
const nonempty = (s) => typeof s === "string" && s.trim().length > 0;
const unique = (values) => assert.equal(new Set(values).size, values.length);
function checkSectors(list) {
  unique(list);
  for (const code of list) assert.ok(Object.hasOwn(sectors, code), code);
}
function official(url) {
  const u = new URL(url);
  assert.equal(u.protocol, "https:", url);
  assert.ok(!u.username && !u.password && u.hostname.includes("."), url);
  return u.hostname.replace(/^www\./, "");
}

// Test the shipped snapshot and schema, allowing future ROR releases.
assert.match(release, /^v\d+\.\d+-\d{4}-\d\d-\d\d-ror-data$/);
assert.ok(rows.length >= 30000 && new Set(rows.map((r) => r[1])).size >= 200);
const registry = new Map(rows.map((r) => [r[0], r]));
assert.equal(registry.size, rows.length);
for (const [id, country, name, ar, aliases, hints, year, inactive] of rows) {
  assert.match(id, ror);
  assert.match(country, /^[A-Z]{2}$/);
  assert.ok(nonempty(name) && typeof ar === "string", id);
  assert.ok(aliases.every(nonempty), id);
  unique(aliases);
  checkSectors(hints);
  assert.ok(Number.isInteger(year) && year >= 0, id);
  assert.equal(typeof inactive, "boolean", id);
}
for (const labels of Object.values(sectors))
  assert.ok(labels.length === 5 && labels.every(nonempty));

const linked = selected.filter((s) => s.ror);
unique(selected.map((s) => s.id));
unique(selected.map((s) => s.url));
unique(linked.map((s) => s.ror));
for (const s of selected) {
  assert.match(s.id, /^[a-z][a-z0-9-]*$/);
  assert.ok(
    nonempty(s.ar) && nonempty(s.en) && s.aliases.every(nonempty),
    s.id,
  );
  assert.match(s.country, /^[A-Z]{2}$/);
  official(s.url);
  assert.match(
    s.type,
    /^(repository|library|archive|courses|publications|institution)$/,
  );
  assert.ok(s.sectors.length, s.id);
  checkSectors(s.sectors);
  if (s.ror) assert.equal(registry.get(s.ror)?.[1], s.country, s.id);
}

// No live network calls. A missing asset or empty release must not poison retries.
const originalFetch = globalThis.fetch;
let directory;
try {
  globalThis.fetch = async () => new Response("", { status: 404 });
  const fallback = await loadDirectory();
  assert.equal(fallback.failed, true);
  assert.equal(fallback.rows.length, selected.length);
  globalThis.fetch = async () => new Response(gzipSync('{"rows":[]}'));
  assert.equal((await loadDirectory()).failed, true);
  let requests = 0;
  globalThis.fetch = async (url) => {
    assert.equal(url, "./indices/academic.bin");
    requests++;
    return new Response(asset);
  };
  const [first, second] = await Promise.all([loadDirectory(), loadDirectory()]);
  assert.equal(requests, 1);
  assert.equal(first, second);
  assert.equal(first.release, release);
  directory = first.rows;
} finally {
  globalThis.fetch = originalFetch;
}
assert.equal(directory.length, rows.length + selected.length - linked.length);
unique(directory.map((r) => r.id));
unique(directory.filter((r) => r.ror).map((r) => r.ror));
const verified = findAcademic(directory, { kind: "verified" });
assert.equal(verified.length, selected.length);
assert.equal(
  findAcademic(directory, { kind: "inactive" }).length,
  rows.filter((r) => r[7]).length,
);
assert.ok(directory.some((r) => r.type === "registry" && r.inferred && !r.url));
assert.ok(directory.some((r) => r.sectors.includes("other") && !r.inferred));
const mit = verified.find((s) => s.id === "mit");
assert.equal(mit.ror, "042nb2s44");
assert.equal(mit.year, registry.get(mit.ror)[6]);
assert.equal(mit.type, "courses");
assert.notEqual(verified.find((s) => s.id === "harvard-law").ror, "03vek6s52");
const offline = institutions([]);
for (const [sector, id, q] of [
  ["defense", "ndc-ae", "المؤسسات الدفاعية"],
  ["military", "usma", "المؤسسات الأكاديمية العسكرية"],
  ["security", "dubai-police", "المؤسسات الأمنية"],
  ["security", "dubai-police", "الشرطة"],
  ["military", "usma", "الجيش"],
  ["economics", "eif", "المؤسسات الاقتصادية"],
  ["defense", "ndc-ae", "国防"],
  ["military", "usma", "militares"],
  ["economics", "lse", "économie"],
  ["security", "dubai-police", "Dubai Police College"],
  ["general", "qu", "جَامِعَة قَطَر"],
])
  assert.ok(
    findAcademic(offline, { q, sector }).some((r) => r.id === id),
    q,
  );
assert.deepEqual(findAcademic(verified, { q: " MIT " }), [mit]);
assert.deepEqual(findAcademic([mit], { q: "MIT", country: "GB" }), []);
assert.deepEqual(
  findAcademic([{ ...mit, words: "committee" }], { q: "MIT" }),
  [],
);
assert.deepEqual(findAcademic(offline, { q: "..." }), []);
assert.equal(findAcademic(offline, { q: " " }).length, offline.length);

// Each reading has course-level provenance. Publications do not imply adoption.
unique(courses.map((r) => JSON.stringify([r.institution, r.course, r.term])));
for (const c of courses) {
  assert.ok([c.course, c.title, c.ar, c.term].every(nonempty));
  assert.ok(c.readings.length && c.sectors.length);
  checkSectors(c.sectors);
}
assert.equal(
  entries.length,
  publications.length + courses.flatMap((c) => c.readings).length,
);
assert.equal(
  findAcademic(entries, { kind: "published" }).length,
  publications.length,
);
for (const r of entries) {
  assert.equal(r.org.id, r.institution);
  assert.equal(r.country, r.org.country);
  assert.ok(
    nonempty(r.work) &&
      nonempty(r.locator) &&
      (Number.isInteger(r.year) || (r.course && r.year === null)),
  );
  const host = official(r.url);
  assert.ok(
    ("." + host).endsWith("." + official(r.org.url)) ||
      (r.institution === "anu" &&
        r.course &&
        host === "programsandcourses.anu.edu.au") ||
      {
        "usp-br": "uspdigital.usp.br",
        delft: "ocw.tudelft.nl",
        uct: "cs.uct.ac.za",
        unlp: "libros.fahce.unlp.edu.ar",
        agrosavia: "editorial.agrosavia.co",
        nus: "nuspress.nus.edu.sg",
        unam: "libros.iiec.unam.mx",
      }[r.institution] === host,
    r.url,
  );
  assert.ok(Array.isArray(r.brief), r.work);
  {
    assert.equal(r.brief.length, 5);
    assert.ok(r.brief.every(nonempty));
    for (const [i, script] of [
      /\p{Script=Arabic}/u,
      /\p{Script=Latin}/u,
      /\p{Script=Latin}/u,
      /\p{Script=Latin}/u,
      /\p{Script=Han}/u,
    ].entries())
      assert.match(r.brief[i], script);
    if (r.course) assert.ok(r.briefSource || r.briefKind === "scope", r.work);
    if (r.briefSource)
      assert.ok(
        [
          "mitpress.mit.edu",
          "ucpress.edu",
          "nber.org",
          "cms.ndc.ac.ae",
          "kaiptc.org",
          "doi.org",
          "openlibrary.org",
          "gutenberg.org",
          "orwellfoundation.com",
          "yalelawjournal.org",
          "greenteapress.com",
          "microsoft.com",
          "hastie.su.domains",
          "inference.org.uk",
          "neuralnetworksanddeeplearning.com",
          "aima.cs.berkeley.edu",
          "deeplearningbook.org",
          "cs.nju.edu.cn",
          "themlbook.com",
          "pearson.com",
          "cs.auckland.ac.nz",
          "uni-tuebingen.de",
          "introcs.cs.princeton.edu",
          "algs4.cs.princeton.edu",
          "opendatastructures.org",
          "timharford.com",
          "freakonomics.com",
          "acp.copernicus.org",
          "cs.uct.ac.za",
        ].includes(official(r.briefSource)),
      );
  }
  if (r.pdf) {
    for (const [lang, href] of Object.entries(r.pdf)) {
      assert.ok(["ar", "en"].includes(lang));
      assert.ok(
        ("." + official(href)).endsWith("." + official(r.org.url)),
        href,
      );
    }
    assert.ok(r.briefSource.startsWith(r.pdf.en + "#page="));
  }
  if (r.course) {
    assert.match(r.status, /^(required|recommended|additional|listed)$/);
    assert.ok(
      nonempty(r.author) && (terms[r.work] || r.aliases)?.every(nonempty),
      r.work,
    );
    assert.equal(r.year, r.course.year);
    assert.equal(r.url, r.course.url);
    assert.deepEqual(r.sectors, r.course.sectors);
  } else assert.equal(r.status, "published");
  if (r.isbn) {
    assert.match(r.isbn, /^\d{13}$/);
    const sum = [...r.isbn].reduce(
      (n, digit, i) => n + Number(digit) * (i % 2 ? 3 : 1),
      0,
    );
    assert.equal(sum % 10, 0, r.isbn);
  }
}
const city = findAcademic(entries, {
  q: "المدينة العادلة",
  country: "US",
  org: "mit",
  sector: "economics",
  year: "2015",
  kind: "required",
});
assert.equal(city.length, 1);
assert.equal(city[0].work, "The Just City");
for (const q of ["978-0-8014-4655-9", "978 0 8014 4655 9", "سوزان فاينستين"])
  assert.deepEqual(findAcademic(entries, { q }), city);
for (const filter of [
  { year: "2016" },
  { kind: "listed" },
  { org: "yale" },
  { sector: "technology" },
])
  assert.deepEqual(findAcademic(city, filter), []);
const issues = findAcademic(entries, {
  country: "AE",
  sector: "defense",
  org: "ndc-ae",
});
assert.ok(issues.length > 1 && issues.every((r) => r.status === "published"));
assert.equal(groupWorks(issues).length, issues.length);

assert.equal(issues.length, 13);
assert.ok(issues.every((r) => r.pdf && r.brief));
unique(issues.flatMap((r) => Object.values(r.pdf)));
assert.deepEqual(
  findAcademic(entries, { access: "pdf", org: "ndc-ae" }),
  issues,
);
assert.equal(findAcademic(entries, { access: "pdf", org: "kaiptc" }).length, 1);
assert.equal(
  findAcademic(entries, { org: "qu", q: "فايز شاهين" })[0].status,
  "published",
);
const summaries = findAcademic(entries, { access: "brief" });
assert.equal(summaries.length, entries.length);
assert.ok(groupWorks(summaries).length >= 390);
assert.ok(summaries.every((r) => r.brief));
for (const q of [
  "التزييف العميق",
  "والتزييف العميق",
  "deepfakes",
  "hypertrucages",
  "falsificaciones digitales",
  "深度伪造",
]) {
  const found = findAcademic(entries, { q, org: "ndc-ae" });
  assert.deepEqual(
    found.map((r) => r.year),
    [2025],
    q,
  );
}
assert.equal(
  findAcademic([{ ...mit, words: "الهندسة" }], { q: "الهند" }).length,
  0,
);
assert.equal(
  findAcademic(entries, { org: "anu", q: "POLS2094", kind: "required" }).length,
  1,
);
assert.equal(
  findAcademic(entries, { org: "lse", q: "IR315", kind: "recommended" }).length,
  5,
);
// A duplicate syllabus is not a second institution. Preserve editions and roles.
const hobbes = entries.filter((r) => r.work === "Leviathan");
const [comparison] = groupWorks([...hobbes, ...hobbes].reverse());
assert.equal(comparison.organizations, 2);
assert.deepEqual(
  comparison.items.map((r) => r.year),
  [2006, 2026],
);
assert.equal(
  groupWorks(findAcademic(hobbes, { country: "GB" }))[0].organizations,
  1,
);
const item = city[0];
const variants = [
  item,
  { ...item, isbn: "9780801476902" },
  { ...item, status: "recommended" },
  { ...item, year: item.year + 1 },
];
const groups = groupWorks([
  ...variants,
  item,
  { ...item, author: "Different author" },
]);
assert.deepEqual(
  groups.map((g) => [g.organizations, g.items.length]),
  [
    [1, 4],
    [1, 1],
  ],
);
assert.deepEqual(groupWorks([]), []);
assert.equal(
  groupWorks(entries).flatMap((g) => g.items).length,
  entries.length,
);

const url = new URL(affiliationURL(mit.ror, " أمن & law ", 2));
assert.equal(url.origin, "https://api.openalex.org");
assert.equal(
  url.searchParams.get("filter"),
  "authorships.institutions.ror:https://ror.org/042nb2s44",
);
assert.equal(url.searchParams.get("search"), "أمن & law");
assert.equal(url.searchParams.get("page"), "2");
assert.ok(!new URL(affiliationURL(mit.ror)).searchParams.has("search"));
for (const id of ["", "mit", "123456789", mit.ror + "&filter=all"])
  assert.throws(() => affiliationURL(id), /Invalid ROR/);
console.log(
  "Academic directory, evidence and filters passed",
  directory.length,
  selected.length,
  entries.length,
);
