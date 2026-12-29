import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { extractPdfReference, MAX_PDF_BYTES } from "./pdf-import.js";

// Supply the current browser primitives used by PDF.js on Node 24 as well.
await import("pdfjs-dist/legacy/build/pdf.mjs");

// Produce small, real, in-memory PDFs so tests need no sample files or uploads.
function pdf(pages, { info = "", xmp = "" } = {}) {
  const objects = [];
  const stream = (value, type = "") =>
    "<< " +
    type +
    " /Length " +
    Buffer.byteLength(value) +
    " >>\nstream\n" +
    value +
    "\nendstream";
  objects.push("<< /Type /Catalog /Pages 2 0 R /Metadata 4 0 R >>");
  const refs = pages.map((_, n) => 6 + n * 2 + " 0 R");
  objects.push(
    "<< /Type /Pages /Count " +
      pages.length +
      " /Kids [" +
      refs.join(" ") +
      "] >>",
  );
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push(
    stream(
      "<x:xmpmeta><rdf:RDF><rdf:Description>" +
        xmp +
        "</rdf:Description></rdf:RDF></x:xmpmeta>",
      "/Type /Metadata /Subtype /XML",
    ),
  );
  objects.push("<< " + info + " >>");
  for (const lines of pages) {
    objects.push(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents " +
        (objects.length + 2) +
        " 0 R >>",
    );
    const body = lines
      .map((line) => "(" + line.replace(/[()\\]/g, "\\$&") + ") Tj T*")
      .join("\n");
    objects.push(stream("BT /F1 11 Tf 13 TL 20 770 Td\n" + body + "\nET"));
  }
  let data = "%PDF-1.7\n";
  const positions = [];
  for (const [i, body] of objects.entries()) {
    positions.push(String(Buffer.byteLength(data)).padStart(10, "0"));
    data += i + 1 + " 0 obj\n" + body + "\nendobj\n";
  }
  const xref = Buffer.byteLength(data);
  data += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (const p of positions) data += p + " 00000 n \n";
  data +=
    "trailer\n<< /Size " +
    (objects.length + 1) +
    " /Root 1 0 R /Info 5 0 R >>\nstartxref\n" +
    xref +
    "\n%%EOF\n";
  return new File([data], "local.pdf", { type: "application/pdf" });
}

const source = pdf(
  [
    [
      "A Study",
      "DOI: 10.1023/Example(77).",
      "PMID: 1234567",
      "Abstract",
      "10.1000/not-own",
    ],
    [
      "Body text",
      "10.1000/not-cited",
      "References",
      "https://doi.org/10.1234/TEST.",
      "DOI: 10.1023/Example(77)",
    ],
    [
      "PMID 1234567",
      "PMID: 234567",
      "ISBN 0-306-40615-2",
      "10.1234/test",
      "Appendix",
      "DOI: 10.1000/appendix",
    ],
  ],
  {
    info: "/Title (Old title) /Author (Old author) /CreationDate (D:20250201)",
    xmp: "<dc:title><rdf:Alt><rdf:li>دراسة في التاريخ</rdf:li></rdf:Alt></dc:title><dc:creator><rdf:Seq><rdf:li>عيسى</rdf:li><rdf:li>Doe, Jane</rdf:li></rdf:Seq></dc:creator><dc:publisher>دار النشر</dc:publisher><prism:publicationDate>1999-02-28</prism:publicationDate><prism:doi>10.1023/Example(77)</prism:doi>",
  },
);
const result = await extractPdfReference(source);
assert.equal(result.title, "دراسة في التاريخ");
assert.equal(result.author, "عيسى | Doe, Jane");
assert.equal(result.year, "1999");
assert.equal(result.publisher, "دار النشر");
assert.equal(result.pageCount, 3);
assert.equal(result.hasText, true);
assert.equal(
  result.fileKey,
  createHash("sha256")
    .update(Buffer.from(await source.arrayBuffer()))
    .digest("hex"),
);
assert.deepEqual(result.identifiers, [
  { kind: "doi", value: "10.1023/example(77)" },
  { kind: "pmid", value: "1234567" },
]);
assert.deepEqual(result.citedIdentifiers, [
  { kind: "doi", value: "10.1234/test", page: 2 },
  { kind: "pmid", value: "234567", page: 3 },
  { kind: "isbn", value: "9780306406157", page: 3 },
]);

const text = await extractPdfReference(
  pdf([
    [
      "Front page",
      "By Jin Chen",
      "Publisher: Example Press",
      "Published in 1985",
      "ISBN-13: 978-0-306-40615-7",
      "ISBN: 9780306406158",
      "Bibliography",
      "DOI: 10.1234/example",
    ],
  ]),
);
assert.equal(text.title, "Front page");
assert.equal(text.author, "Jin Chen");
assert.equal(text.publisher, "Example Press");
assert.equal(text.year, "1985");
assert.deepEqual(text.identifiers, [{ kind: "isbn", value: "9780306406157" }]);
assert.deepEqual(text.citedIdentifiers, [
  { kind: "doi", value: "10.1234/example", page: 1 },
]);
const privateTitle = await extractPdfReference(
  pdf(
    [
      ["Research history", "Year: 2017"],
      ["Reference list", "DOI: 10.1234/quoted"],
    ],
    { info: "/Title (/Users/private/Desktop/archive)" },
  ),
);
assert.equal(privateTitle.title, "Research history");
assert.equal(privateTitle.year, "2017");
assert.deepEqual(privateTitle.identifiers, []);
assert.equal(privateTitle.citedIdentifiers[0].value, "10.1234/quoted");
const scanned = await extractPdfReference(
  pdf([[]], {
    info: "/CreationDate (D:20260101) /Title (Untitled) /Author (Anonymous) /Publisher (Example Press) /DOI (10.1000/ABC)",
  }),
);
assert.equal(scanned.hasText, false);
assert.equal(scanned.title, "");
assert.equal(scanned.year, "");
assert.equal(scanned.publisher, "Example Press");
assert.deepEqual(scanned.identifiers, [{ kind: "doi", value: "10.1000/abc" }]);
const limited = await extractPdfReference(
  pdf([
    ["Sample"],
    ["Introduction"],
    ["References", "PMID 9999"],
    [],
    [
      "Works Cited",
      ...Array.from({ length: 45 }, (_, i) => "DOI: 10.1000/ref" + i),
    ],
    [],
    [],
    [],
    [],
    [],
    [],
  ]),
);
assert.equal(limited.citedIdentifiers.length, 40);
assert.deepEqual(limited.citedIdentifiers[0], {
  kind: "doi",
  value: "10.1000/ref0",
  page: 5,
});
for (const invalid of ["", "test", "%PDF-1.7\ncorrupt"])
  await assert.rejects(extractPdfReference(new Blob([invalid])), {
    message: "pdfInvalid",
  });
await assert.rejects(
  extractPdfReference({
    size: MAX_PDF_BYTES + 1,
    arrayBuffer() {
      throw Error("not read");
    },
  }),
  { message: "pdfLimit" },
);
const controller = new AbortController();
const job = extractPdfReference(source, { signal: controller.signal });
controller.abort();
await assert.rejects(job, { name: "AbortError" });
console.log(
  "PDF metadata, identifiers, cited page positions, local file identity, limits and cancellation passed.",
);
