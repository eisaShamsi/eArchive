import assert from "node:assert/strict";
import { summaryIdentifier } from "./lookup-summary.js";
import { resolveIdentifier, parseIdentifier } from "./identifier-import.js";
import { canonicalISBN } from "./library-records.js";
import books from "./catalog.json" with { type: "json" };
const doi = "10.1123/port0",
  pmid = "31452104",
  isbn = "9780141187761";
const summary = "A study of historical sources.",
  title = "Harbour plans";
assert.deepEqual(
  summaryIdentifier({
    refs: [["source", "https://doi.org/" + doi + "?ref=private"]],
  }),
  parseIdentifier(doi),
);
assert.deepEqual(
  summaryIdentifier({ url: "https://pubmed.ncbi.nlm.nih.gov/" + pmid + "/" }),
  parseIdentifier(pmid),
);
assert.deepEqual(
  summaryIdentifier({ format: "book", code: "014118776X" }),
  parseIdentifier(isbn),
);
assert.equal(summaryIdentifier({ format: "chapter", code: isbn }), null);
assert.equal(
  summaryIdentifier({
    title: pmid,
    url: "https://untrusted.example/" + pmid,
    code: "9780141187762",
  }),
  null,
);
const original = globalThis.fetch;
try {
  const queue = [];
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(options.credentials, "omit");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert(!url.includes(title));
    const next = queue.shift();
    if (next instanceof Error) throw next;
    assert(next);
    return Response.json(next);
  };
  const get = (id, ...responses) => {
    calls = 0;
    queue.length = 0;
    queue.push(...responses);
    return resolveIdentifier(parseIdentifier(id), { requireSummary: true });
  };
  const empty = {
    message: { DOI: doi, title: [title], abstract: "No abstract available." },
  };
  const other = {
    data: {
      id: doi,
      attributes: {
        doi: "10.1123/wrong",
        titles: [{ title }],
        descriptions: [{ descriptionType: "Abstract", description: summary }],
      },
    },
  };
  const good = {
    doi: "https://doi.org/" + doi,
    title,
    abstract_inverted_index: { History: [1], Port: [0] },
  };
  const r = await get(doi, empty, other, good);
  assert.equal(calls, 3);
  assert.equal(r.provider, "OpenAlex");
  assert.equal(r.record.summary, "Port History");
  await assert.rejects(
    get(doi, empty, other, { ...good, doi: "10.1123/wrong" }),
    { message: "notFound" },
  );
  await assert.rejects(
    get(pmid, {
      resultList: {
        result: [
          { source: "MED", id: pmid, pmid: "12", title, abstractText: summary },
        ],
      },
    }),
    { message: "notFound" },
  );
  assert.equal(
    (
      await get(pmid, {
        resultList: {
          result: [
            { source: "MED", pmid, id: pmid, title, abstractText: summary },
          ],
        },
      })
    ).record.summary,
    summary,
  );
  await assert.rejects(
    get(pmid, new DOMException("Timed out", "TimeoutError")),
    { message: "timeout" },
  );
  const book = (key) => ({
    volumeInfo: {
      title,
      description: summary,
      industryIdentifiers: [{ type: "ISBN_13", identifier: key }],
    },
  });
  const work = await get(
    isbn,
    { ["ISBN:" + isbn]: { title, identifiers: { isbn_10: ["014118776X"] } } },
    { items: [book(isbn)] },
  );
  assert.equal(work.provider, "Google Books");
  assert.equal(work.record.summary, summary);
  await assert.rejects(
    get(
      isbn,
      {
        ["ISBN:" + isbn]: {
          title,
          identifiers: { isbn_13: ["9780306406157"] },
          description: summary,
        },
      },
      { items: [book("9780306406157")] },
    ),
    { message: "notFound" },
  );
  const local = books.find(
    (b) => canonicalISBN(b.isbn || b.code) && !b.summary && !b.brief,
  );
  assert(local);
  const key = canonicalISBN(local.isbn || local.code);
  const found = await get(key, {
    ["ISBN:" + key]: {
      title: local.title,
      identifiers: { isbn_13: [key] },
      description: { value: summary },
    },
  });
  assert.equal(found.provider, "Open Library");
  assert.equal(found.record.summary, summary);
} finally {
  globalThis.fetch = original;
}
console.log(
  "Identifier-based summaries passed for verified DOI, PMID, ISBN, unavailable abstracts, timeouts and mismatched editions.",
);
