import assert from "node:assert/strict";
import { catalogueText } from "./catalogue-summary.js";
import {
  normalize,
  merge,
  mergeSummary,
  crossCheckRows,
  search,
} from "./sources.js";
import { cleanRecord } from "./library-records.js";

const base = { title: "Heritage", url: "https://example.org/work" };
const custom = normalize(
  {
    ...base,
    publicSummary: true,
    summary: " ",
    abstract: {
      value: "<p>Place &amp; history.</p><script>doNotUse()</script>",
    },
    subject: ["earth", "earth", null, {}],
  },
  "json",
);
assert.equal(custom.summary, "Place & history.");
assert.equal(custom.summaryKind, "abstract");
assert.deepEqual(custom.subjects, ["earth"]);
assert(!custom.publicSummary);
assert.equal(catalogueText("x".repeat(5999) + "🗺️").length, 5999);
assert.equal(catalogueText("a".repeat(9000)).length, 6000);
assert.equal(
  catalogueText("&#x1f30d; &#1575; &amp; &#xD800;"),
  "🌍 ا & &#xD800;",
);
assert.equal(
  normalize({
    ...base,
    summary: "",
    description: "<p>Catalogue description</p>",
  }).summary,
  "Catalogue description",
);
assert.equal(
  normalize({ ...base, summary: "", description: { foo: "no" } }).summary,
  "",
);
assert.deepEqual(
  normalize({ ...base, subjects: ["a", "b", "c", "d", "e", "f", "g"] })
    .subjects,
  ["a", "b", "c", "d", "e", "f"],
);

const notice = normalize(
  {
    ...base,
    summaryKind: "notice",
    summary: "Match in a scan.",
    matchedPage: 3,
  },
  "europePMC",
);
const abstract = normalize(
  {
    ...base,
    summaryKind: "abstract",
    summary: "An abstract supplied by the journal.",
    subjects: ["history"],
  },
  "crossref",
);
assert(!notice.publicSummary);
for (const cards of [
  [abstract, notice],
  [notice, abstract],
]) {
  const [combined] = merge(cards);
  assert.equal(combined.summary, abstract.summary);
  assert.equal(combined.summaryKind, "abstract");
  assert.deepEqual(combined.subjects, ["history"]);
  assert(combined.publicSummary);
  assert.equal(crossCheckRows([combined]).length, 2);
}
const fused = normalize(
  { ...base, summary: "Description", subjects: ["history"] },
  "google",
);
mergeSummary(fused, custom);
assert.equal(fused.summary, custom.summary);
assert(!fused.publicSummary);
assert.deepEqual(fused.subjects, ["history", "earth"]);
const clean = cleanRecord({ ...abstract, excerpt: "Private text" });
assert(!clean.publicSummary && !clean.excerpt);
assert.equal(clean.summaryKind, "abstract");
assert.deepEqual(clean.subjects, ["history"]);

const fetchBefore = globalThis.fetch;
async function provider(kind, payload, params = () => {}, options = {}) {
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    params(new URL(url).searchParams, init);
    return Response.json(payload);
  };
  const page = await search(
    { name: kind, kind },
    "heritage",
    new AbortController().signal,
    "",
    { page: 1, scope: "all", country: "ae", ...options },
  );
  assert.equal(calls, 1, kind);
  return page.items;
}
try {
  const [work] = await provider(
    "library",
    {
      docs: [
        {
          title: "History",
          key: "/works/OL1W",
          subject: ["Cities"],
          first_sentence: ["The settlement grew."],
        },
      ],
    },
    (p) => {
      assert.match(p.get("fields"), /subject,first_sentence/);
    },
  );
  assert.equal(work.excerpt, "The settlement grew.");
  assert.deepEqual(work.subjects, ["Cities"]);
  assert(!work.summary && !work.publicSummary);
  const [edition] = await provider(
    "library",
    {
      entries: [
        {
          title: "History",
          key: "/books/OL1M",
          description: { value: "Description of this edition." },
          subjects: ["Ports"],
        },
      ],
    },
    undefined,
    { work: "/works/OL1W" },
  );
  assert.equal(edition.summary, "Description of this edition.");
  const [apple] = await provider("apple", {
    results: [
      {
        trackName: "Test",
        trackViewUrl: base.url,
        description: "<b>History</b> &amp; archaeology.",
      },
    ],
  });
  assert.equal(apple.summary, "History & archaeology.");
  const [entry] = await provider(
    "datacite",
    {
      data: [
        {
          id: "10.1234/xyz",
          attributes: {
            titles: [{ title: "Geography" }],
            descriptions: [
              { descriptionType: "Methods", description: "How." },
              { descriptionType: "Abstract", description: "Why." },
            ],
            subjects: [{ subject: "History" }],
          },
        },
      ],
    },
    (p) => assert.match(p.get("fields[dois]"), /subjects/),
  );
  assert.equal(entry.summary, "Why.");
  assert.equal(entry.summaryKind, "abstract");
  assert.deepEqual(entry.subjects, ["History"]);
  const [publication, other] = await provider(
    "europePMC",
    {
      resultList: {
        result: [
          {
            title: "Medicine",
            pmcid: "PMC109",
            abstractText: "<p>Public evidence.</p>",
            keywordList: { keyword: ["Origins"] },
            journalInfo: { journal: { title: "Research" } },
          },
          { title: "Water", pmcid: "PMC110" },
        ],
      },
    },
    (p) => assert.equal(p.get("resultType"), "core"),
  );
  assert.equal(publication.summary, "Public evidence.");
  assert.equal(publication.summaryKind, "abstract");
  assert(publication.publicSummary);
  assert.equal(publication.publisher, "Research");
  assert.deepEqual(publication.subjects, ["Origins"]);
  assert.equal(other.summaryKind, "notice");
  assert(!other.publicSummary);
  const [finna] = await provider(
    "finna",
    {
      records: [
        {
          id: "1",
          title: "Source",
          summary: ["", "First catalogue description."],
          subjects: [["Gulf", "Archives"]],
        },
      ],
    },
    (p) => assert([...p.values()].includes("summary")),
  );
  assert.equal(finna.summary, "First catalogue description.");
  assert.deepEqual(finna.subjects, ["Gulf — Archives"]);
  const [partner] = await provider(
    "partners",
    {
      response: {
        docs: [
          {
            title: "Collection",
            identifier: "item1",
            subject: ["Maps"],
            description: ["Source details."],
          },
        ],
      },
    },
    (p) => assert.match(p.get("fl"), /description,subject/),
  );
  assert.equal(partner.summary, "Source details.");
  const [commons] = await provider(
    "commons",
    {
      query: {
        search: [
          { title: "File:Map.jpg", snippet: "An <span>old map</span>." },
        ],
      },
    },
    (p) => assert.equal(p.get("srprop"), "snippet"),
  );
  assert.match(commons.excerpt, /old map/);
  assert(!commons.publicSummary);
} finally {
  globalThis.fetch = fetchBefore;
}
console.log(
  "Source descriptions, excerpts, subjects, merger provenance and privacy passed.",
);
