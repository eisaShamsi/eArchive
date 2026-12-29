import specialist from "./academic-specialist.json" with { type: "json" };
import diverse from "./academic-diverse.json" with { type: "json" };
import originalCourses from "./academic-readings.json" with { type: "json" };
import originalPublications from "./academic-publications.json" with { type: "json" };
import terms from "./academic-aliases.json" with { type: "json" };
import { sectors } from "./ui-locales/academic.js";
import { fold } from "./search-intent.js";

import globalCourses from "./academic-global-readings.json" with { type: "json" };
import globalSchools from "./academic-global-schools.json" with { type: "json" };
import extraPublications from "./academic-world-publications.json" with { type: "json" };
import worldPublishers from "./academic-world-publishers.json" with { type: "json" };
export const courses = [...originalCourses, ...globalCourses];
export const publications = [...originalPublications, ...extraPublications];
export const selected = [
  ...specialist,
  ...diverse,
  ...globalSchools,
  ...worldPublishers,
];
const sectorTerms = {
  military:
    "العسكرية عسكري عسكرية حربية الحربية جيش الجيش armed forces militar naval army",
  defense: "دفاع دفاعية الدفاعية defense استراتيجي استراتيجية",
  security: "الشرطة شرطة أمن أمنية الأمني الأمنية الشرطية police seguridad",
  economics:
    "اقتصاد اقتصادي اقتصادية الاقتصادية المال الأعمال مال أعمال تمويل مصارف economics management banking",
  government: "حوكمة حكومية government سياسة عامة",
};
const regions = ["ar", "en", "fr", "es", "zh"].map(
  (code) => new Intl.DisplayNames([code], { type: "region" }),
);
const countrySearch = new Map();
function countryNames(code) {
  if (!countrySearch.has(code))
    countrySearch.set(code, fold(regions.map((r) => r.of(code)).join(" ")));
  return countrySearch.get(code);
}
const sectorNames = new Map(
  Object.keys(sectors).map((key) => [
    key,
    fold([...sectors[key], sectorTerms[key] || ""].join(" ")),
  ]),
);
function searchable(inst) {
  const aliases = [
    ...new Set([inst.ar, inst.en, ...inst.aliases].filter(Boolean)),
  ];
  return {
    ...inst,
    words: fold([...aliases, inst.ror].join(" ")),
    aliases: aliases.filter((a) => a !== inst.ar && a !== inst.en),
  };
}

// Fold curated entries into ROR only by explicitly reviewed identity. Distinct
// campuses or schools must not inherit a parent's research or assigned texts.
function* organizationRecords(rows) {
  const byId = new Map(rows.map((row) => [row[0], row]));
  for (const inst of selected) {
    const row = byId.get(inst.ror);
    if (!row) {
      yield searchable(inst);
      continue;
    }
    byId.delete(inst.ror);
    const [, , display, ar, variants, , year, inactive] = row;
    yield searchable({
      ...inst,
      aliases: [...inst.aliases, display, ar, ...variants],
      year,
      inactive,
    });
  }
  for (const [
    ror,
    country,
    en,
    ar,
    aliases,
    hints,
    year,
    inactive,
  ] of byId.values()) {
    yield searchable({
      id: ror,
      ror,
      country,
      en,
      ar,
      aliases,
      year,
      inactive,
      sectors: hints.length ? hints : ["other"],
      inferred: hints.length > 0,
      type: "registry",
    });
  }
}
export function institutions(rows) {
  return [...organizationRecords(rows)];
}

// Leave time for input and the other search providers on slower devices.
async function prepare(rows) {
  const result = [];
  let start = performance.now();
  for (const inst of organizationRecords(rows)) {
    result.push(inst);
    if (result.length % 128 === 0 && performance.now() - start > 15) {
      if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
      else await new Promise((resolve) => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
  return result;
}

const sourceById = new Map(selected.map((inst) => [inst.id, searchable(inst)]));
function entry(record, course) {
  const org = sourceById.get(record.institution);
  const { work, author, isbn, locator, year } = record;
  return {
    ...record,
    org,
    course,
    country: org.country,
    sectors: course?.sectors ?? org.sectors,
    words:
      org.words +
      " " +
      fold(
        [
          work,
          author,
          isbn,
          locator,
          year,
          course?.ar,
          course?.title,
          course?.course,
          course?.term,
          // The same reference remains discoverable after switching UI language.
          ...(record.brief || []),
          ...(record.aliases || []),
          ...(terms[work] || []),
        ].join(" "),
      ),
  };
}
export const entries = [
  ...publications.map((r) => entry({ ...r, status: "published" })),
  ...courses.flatMap((course) =>
    course.readings.map((r) =>
      entry(
        {
          ...r,
          institution: course.institution,
          year: course.year,
          url: course.url,
        },
        course,
      ),
    ),
  ),
];
const collate = new Intl.Collator("en");
function testQuery(q, serials) {
  if (serials) {
    // A generic plural describes the type sought. Keep literal singular titles.
    const focus = q
      .replace(
        /^(?:ال)?(?:مجلات|دوريات)\s+|^(?:journals|revues|revistas) (?:of |de )?|\s+journals$/iu,
        "",
      )
      .trim();
    if (focus) q = focus;
  }
  const query = fold(
    q
      .replace(/^\s*ISSN\s*:?\s*(?=[0-9٠-٩]{4}[- ]?[0-9٠-٩]{3}[0-9٠-٩X])/i, "")
      .replace(/(?:\d[ -]?){9,12}[\dXx]\b/g, (v) => v.replace(/[ -]/g, "")),
  );
  if (!query) return () => !q.trim();
  // A whole acronym is more useful here than a substring (MIT ≠ committee).
  const parts = query
    .replace(
      /^(?:الموسسات|موسسات|الاكاديميات|الجامعات|الكليات) (?:الاكاديميه )?(?=العسكريه|الدفاعيه|الامنيه|الاقتصاديه)/u,
      "",
    )
    .split(" ");
  const predicates = parts.map((word) => {
    let term = (text) => text.includes(word);
    if (word.length < 4 && /^[a-z]+$/.test(word))
      term = (text) => (" " + text + " ").includes(" " + word + " ");
    // Arabic conjunctions and prepositions often attach to the article.
    // Match التزييف in والتزييف, without matching الهند in الهندسة.
    const noun = /^(?:[وف]?(?:[بك]?ال|لل))([ء-ي]{3,})$/u.exec(word);
    if (noun) {
      const token = new RegExp(
        "(?:^| )(?:[وف]?(?:[بك]?ال|لل))?" + noun[1] + "(?: |$)",
        "u",
      );
      term = (text) => token.test(text);
    }
    const matchingSectors = new Set(
      [...sectorNames].filter(([, names]) => term(names)).map(([id]) => id),
    );
    return (r) =>
      term(r.words) ||
      term(countryNames(r.country)) ||
      (!serials && r.sectors.some((id) => matchingSectors.has(id)));
  });
  return (row) => predicates.every((fn) => fn(row));
}

export function findAcademic(
  rows,
  { q = "", sector, country, kind, year, org, access, publisher, lang } = {},
) {
  const matches = testQuery(q.trim(), Boolean(rows[0]?.uid));
  return rows.filter(
    (r) =>
      (!sector || r.sectors.includes(sector)) &&
      (!country || r.country === country) &&
      (!org || r.institution === org) &&
      (!publisher || r.ror === publisher) &&
      (!lang || r.languages?.includes(lang)) &&
      (access !== "brief" || Boolean(r.brief)) &&
      (access !== "pdf" || Boolean(r.pdf)) &&
      (!year || r.year === Number(year)) &&
      (!kind ||
        (kind === "verified"
          ? r.type && r.type !== "registry"
          : kind === "inactive"
            ? r.inactive
            : r.type === kind || r.status === kind)) &&
      matches(r),
  );
}

// Group evidence for comparison only after filtering. Preserve each edition,
// status and locator, and avoid counting multiple copies of one syllabus.
export function groupWorks(rows) {
  const works = new Map();
  for (const r of rows) {
    const identity =
      r.author && r.status !== "published"
        ? [r.work, r.author]
        : [r.work, r.author, r.institution, r.year, r.url, r.locator];
    const key = JSON.stringify(identity);
    if (!works.has(key)) works.set(key, new Map());
    const occurrence = [
      r.institution,
      r.course?.course,
      r.course?.term,
      r.year,
      r.status,
      r.locator,
      r.isbn,
    ];
    works.get(key).set(JSON.stringify(occurrence), r);
  }
  return [...works.values()]
    .map((entries) => {
      const items = [...entries.values()].sort((a, b) => a.year - b.year);
      return {
        items,
        organizations: new Set(items.map((r) => r.institution)).size,
      };
    })
    .sort(
      (a, b) =>
        b.organizations - a.organizations ||
        b.items.length - a.items.length ||
        b.items.at(-1).year - a.items.at(-1).year ||
        collate.compare(a.items[0].work, b.items[0].work),
    );
}

let cache;
export function loadDirectory() {
  if (!cache)
    cache = fetch("./indices/academic.bin")
      .then((resp) => {
        if (!resp.ok) throw Error("Academic directory unavailable");
        return new Response(
          resp.body.pipeThrough(new DecompressionStream("gzip")),
        ).json();
      })
      .then(async ({ release, rows }) => {
        if (!rows?.length) throw Error("Missing education records");
        return { release, rows: await prepare(rows) };
      })
      .catch(() => {
        cache = null;
        return { rows: institutions([]), failed: true };
      });
  return cache;
}

export function affiliationURL(ror, query = "", page = 1) {
  if (!/^0[a-z\d]{6}\d{2}$/.test(ror)) throw Error("Invalid ROR identifier");
  const params = new URLSearchParams({
    filter: "authorships.institutions.ror:https://ror.org/" + ror,
    select: "id,title,publication_year,doi,open_access,abstract_inverted_index",
    per_page: "8",
    page: String(page),
  });
  if (query.trim()) params.set("search", query.trim());
  return "https://api.openalex.org/works?" + params;
}

// These are collection links, not extra institutions or course evidence.
export async function loadUniversityArchives() {
  const { default: world } = await import("./world.json");
  return world
    .filter((row) => row[1] === "Q27032435" && row[3])
    .map(([country, , en, url, id]) =>
      searchable({
        country,
        en,
        url,
        id,
        type: "archive",
        aliases: [],
        sectors: [],
        wikidata: id,
      }),
    );
}
