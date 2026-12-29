import assert from "node:assert/strict";
import { parseIdentifier, resolveIdentifier } from "./identifier-import.js";
import { cleanRecord, libraryRIS } from "./library-records.js";
import { parseRIS } from "./ris-import.js";
import { toCslItem } from "./citation-data.js";

for (const [kind, value, samples] of [
  [
    "doi",
    "10.1234/abc(5)",
    [
      "doi:10.1234/ABC(5)",
      "DOI: https://doi.org/10.1234%2FABC(5)?tracking=1#ref",
      "https://dx.doi.org/10.1234/abc(5)",
    ],
  ],
  [
    "isbn",
    "9780141187761",
    [
      "ISBN-10: 0-141-18776-x",
      "ISBN 13: ۹۷۸-۰-۱۴۱-۱۸۷۷۶-۱",
      "ردمك: ٩٧٨٠١٤١١٨٧٧٦١",
      "urn:isbn:9780141187761",
      "978‑0‑141‑18776‑1",
    ],
  ],
  [
    "pmid",
    "31452104",
    [
      "PMID: ٣١٤٥٢١٠٤",
      "３１４５２１０４",
      "https://pubmed.ncbi.nlm.nih.gov/31452104/?foo=1",
      "https://www.ncbi.nlm.nih.gov/pubmed/31452104/",
    ],
  ],
]) {
  for (const input of samples) {
    assert.deepEqual(parseIdentifier(input), { kind, value });
    assert.deepEqual(parseIdentifier(input, kind.toUpperCase()), {
      kind,
      value,
    });
  }
}

for (const invalid of [
  -9780141187761,
  null,
  {},
  "",
  "PMCID: PMC1234",
  "0",
  "doi:12345678",
  "PMID: 07891234",
  "ISBN: 12345678",
  "9780141187762",
  "ISBN 10:9780141187761",
  "0141187761",
  "10.123/abc",
  "10.1234/",
  "10.1234/test?x",
  "10.1234/../abc",
  "https://doi.org/10.1234/abc%0ADEF",
  "https://doi.org/10.1234/%XX",
  "https://doi.org.example.com/10.1234/x",
  "https://pubmed.ncbi.nlm.nih.gov.evil.org/1234",
  "10.1234/test\nPMID: 1234",
  "abc".repeat(900),
])
  assert.equal(parseIdentifier(invalid), null, String(invalid).slice(0, 50));
assert.equal(parseIdentifier("31452104", "doi"), null);
assert.equal(parseIdentifier("31452104", "isbn"), null);

const original = globalThis.fetch;
let responses = [],
  calls = [];
const query = (identifier, ...answers) => {
  responses = answers;
  calls = [];
  return resolveIdentifier(parseIdentifier(identifier));
};
try {
  globalThis.fetch = async (url, options) => {
    const u = new URL(url);
    calls.push({ u, options });
    const answer = responses.shift();
    if (!answer) throw Error("Unexpected request");
    if (answer instanceof Error) throw answer;
    return typeof answer === "number"
      ? new Response("", { status: answer })
      : Response.json(answer);
  };
  const curated = await query("978-9948-16-851-5");
  assert.equal(curated.record.title, "سرد الذات");
  assert.equal(curated.provider, "eArchive");
  assert.equal(calls.length, 0);
  await assert.rejects(resolveIdentifier({ kind: "isbn", value: "1234" }), {
    message: "invalid",
  });
  assert.equal(calls.length, 0);

  const doi = "10.1234/example";
  const paper = await query("https://doi.org/10.1234/EXAMPLE?secret=2", {
    message: {
      DOI: doi.toUpperCase(),
      title: ["<i>Archives</i>"],
      subtitle: ["A review"],
      author: [
        { given: "Mary", family: "Smith" },
        { name: "National Archive" },
      ],
      type: "journal-article",
      "container-title": ["History"],
      volume: "6",
      issue: "3",
      page: "25–45",
      published: { "date-parts": [[2018, 2]] },
      ISSN: ["1234-567X"],
      abstract: "<jats:p>Test</jats:p>",
      URL: "javascript:foo",
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].u.href,
    "https://api.crossref.org/works/10.1234%2Fexample",
  );
  assert.equal(calls[0].options.credentials, "omit");
  assert.equal(calls[0].options.referrerPolicy, "no-referrer");
  assert.equal(paper.provider, "Crossref");
  assert.equal(paper.record.url, "https://doi.org/" + doi);
  assert.equal(paper.record.summary, "Test");
  assert.equal(paper.record.title, "Archives — A review");
  const csl = toCslItem(paper.record, "x");
  assert.deepEqual(csl.author, [
    { family: "Smith", given: "Mary" },
    { literal: "National Archive" },
  ]);
  assert.equal(csl["container-title"], "History");
  assert.equal(csl.page, "25–45");
  assert.equal(csl.volume, "6");
  assert.equal(csl.issue, "3");

  const dataset = await query(doi, 404, {
    data: {
      id: doi,
      attributes: {
        doi,
        titles: [{ title: "Survey" }],
        creators: [{ name: "Institute" }],
        types: { resourceTypeGeneral: "Dataset" },
        publicationYear: 2015,
      },
    },
  });
  assert.equal(dataset.provider, "DataCite");
  assert.equal(dataset.record.format, "datasets");
  assert.equal(dataset.record.year, "2015");
  const isbn = "9780141187761";
  const ol = await query(isbn, {
    ["ISBN:" + isbn]: {
      title: "Nineteen Eighty-Four",
      identifiers: { isbn_10: ["014118776X"] },
      publish_date: "January 1, 2004",
      authors: [{ name: "George Orwell" }],
    },
  });
  assert.equal(ol.provider, "Open Library");
  assert.equal(ol.record.author, "George Orwell");
  assert.equal(ol.record.year, "2004");
  const book = await query(
    "014118776X",
    {
      ["ISBN:" + isbn]: {
        title: "Wrong",
        identifiers: { isbn_13: ["9780306406157"] },
      },
    },
    {
      items: [
        {
          volumeInfo: {
            title: "Wrong",
            industryIdentifiers: [
              { type: "ISBN_13", identifier: "9780306406157" },
            ],
          },
        },
        {
          volumeInfo: {
            title: "Right",
            industryIdentifiers: [{ type: "ISBN_13", identifier: isbn }],
          },
        },
      ],
    },
  );
  assert.equal(book.provider, "Google Books");
  assert.equal(book.record.title, "Right");

  const pmid = "31452104";
  const medical = await query(pmid, {
    resultList: {
      result: [
        {
          id: pmid,
          pmid,
          source: "MED",
          doi,
          title: "Archives",
          pubYear: "2018",
          authorList: { author: [{ firstName: "Mary", lastName: "Smith" }] },
          journalInfo: {
            journal: { title: "History" },
            volume: "6",
            issue: "3",
          },
          pageInfo: "25-45",
        },
      ],
    },
  });
  assert.equal(medical.provider, "Europe PMC");
  assert.equal(medical.record.pmid, pmid);
  assert.equal(medical.record.key, paper.record.key);
  assert.equal(
    medical.record.url,
    "https://pubmed.ncbi.nlm.nih.gov/" + pmid + "/",
  );
  assert.deepEqual(cleanRecord(medical.record), medical.record);
  assert.equal(parseRIS(libraryRIS([medical.record])).records[0].pmid, pmid);
  const fallback = await query(pmid, new TypeError("unavailable"), {
    result: {
      [pmid]: {
        uid: pmid,
        title: "Index",
        authors: [{ name: "Smith M" }],
        pubdate: "1996",
      },
    },
  });
  assert.equal(fallback.provider, "PubMed");
  assert.equal(fallback.record.pmid, pmid);
  assert.equal(fallback.record.year, "1996");

  await assert.rejects(
    query(
      doi,
      { message: { title: ["Wrong DOI"], DOI: "10.9999/wrong" } },
      404,
    ),
    { message: "notFound" },
  );
  await assert.rejects(
    query(
      pmid,
      {
        resultList: {
          result: [{ id: pmid, source: "PMC", title: "Wrong source" }],
        },
      },
      { result: { [pmid]: { uid: "9999", title: "Wrong PMID" } } },
    ),
    { message: "notFound" },
  );
  await assert.rejects(query(isbn, {}, { items: [] }), { message: "notFound" });
  await assert.rejects(query(doi, new TypeError("offline"), 503), {
    message: "network",
  });
  const controller = new AbortController();
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    controller.abort();
    return new Response("", { status: 404 });
  };
  await assert.rejects(
    resolveIdentifier(parseIdentifier(doi), { signal: controller.signal }),
    { name: "AbortError" },
  );
  await assert.rejects(
    resolveIdentifier(parseIdentifier(isbn), { signal: controller.signal }),
    { name: "AbortError" },
  );
  assert.equal(requests, 1);
} finally {
  globalThis.fetch = original;
}
console.log(
  "Identifier import passed for DOI, ISBN, PMID, edition matching, metadata, privacy, fallback and cancellation.",
);
