import assert from "node:assert/strict";
import { archiveDownloads } from "./archive-downloads.js";

const id = "NPCM19320226";
const pdf = {
  name: id + ".pdf",
  source: "original",
  size: "4546444",
  format: "Image Container PDF",
};
const searchable = {
  name: id + "_text.pdf",
  source: "derivative",
  size: "10851366",
  format: "Additional Text PDF",
};
const sample = {
  metadata: { identifier: id, collection: ["newspapers", "newsstand"] },
  files: [
    { name: "__ia_thumb.jpg", source: "original", format: "Item Tile" },
    { name: id + "_djvu.txt" },
    { name: id + "_djvu.xml" },
    { name: id + "_jp2.zip" },
    searchable,
    pdf,
    pdf,
  ],
};
const root = "https://archive.org/download/" + id + "/";
const signal = new AbortController().signal;
const previous = globalThis.fetch;
let data = sample;
let requests = 0;
try {
  globalThis.fetch = async (url, options) => {
    requests++;
    assert.equal(url, "https://archive.org/metadata/" + id);
    assert.equal(options.credentials, "omit");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.equal(options.redirect, "error");
    assert.equal(options.signal, signal);
    return { ok: true, json: async () => data };
  };
  for (const invalid of [
    "",
    ".",
    "..",
    "a/b",
    "a%2fb",
    "a?b",
    "a#b",
    "a".repeat(101),
    null,
    [id],
  ]) {
    assert.deepEqual(await archiveDownloads(invalid, signal), []);
  }
  assert.equal(requests, 0);

  const links = await archiveDownloads(id, signal);
  assert.equal(requests, 1);
  assert.deepEqual(
    links.map(({ url, size }) => [url, size]),
    [
      [root + pdf.name, 4546444],
      [root + searchable.name, 10851366],
    ],
  );
  assert.match(links[0].label, /الأصلي.*PDF/);
  assert.match(links[1].label, /للبحث.*PDF/);

  for (data of [
    null,
    {},
    { ...sample, files: {} },
    { ...sample, is_dark: true },
    { ...sample, private: "1" },
    ...[
      { identifier: "another" },
      { private: true },
      { "access-restricted-item": "True" },
      { collection: "inlibrary" },
      { collection: ["books", "printdisabled"] },
    ].map((entry) => ({ ...sample, metadata: { identifier: id, ...entry } })),
  ])
    assert.deepEqual(await archiveDownloads(id, signal), []);

  data = {
    ...sample,
    files: [
      null,
      pdf,
      { ...pdf, private: "true" },
      { ...pdf, restricted: 1 },
      { name: "secret.pdf", format: "Encrypted Adobe PDF" },
      { name: "pdf" },
      { name: "__ia_thumb.jpg", source: "original" },
      { name: "preview.png", source: "derivative" },
      ...[
        "a/../outside.pdf",
        "/file.pdf",
        "https://example.org/x.pdf",
        "file.pdf.exe",
        "file.pdf?x.pdf",
        "a\\..\\b.pdf",
        "%2e%2e/other.pdf",
        "path//b.pdf",
        "p\n.pdf",
        "\ud800.pdf",
        "file#x.pdf",
      ].map((name) => ({ name })),
    ],
  };
  assert.deepEqual(await archiveDownloads(id, signal), []);

  const filename = "نسخة ١.PDF";
  const image = { name: "scan.tiff", source: "original", size: "-3" };
  data = {
    ...sample,
    files: [
      image,
      { name: "scan.djvu", size: "bad" },
      { name: "book.epub", size: 15 },
      { name: "vol 1/" + filename, private: "false", source: "original" },
      { name: "extra.png", source: "original" },
    ],
  };
  const more = await archiveDownloads(id, signal);
  assert.equal(more.length, 4);
  assert.equal(more[0].url, root + "vol%201/" + encodeURIComponent(filename));
  assert.match(more[1].label, /EPUB/);
  assert.match(more[2].label, /DjVu/);
  assert.match(more[3].label, /TIFF/);
  assert.deepEqual(
    more.map((row) => row.size),
    [0, 15, 0, 0],
  );

  globalThis.fetch = async () => ({ ok: false });
  await assert.rejects(archiveDownloads(id, signal), /unavailable/);
  globalThis.fetch = async (_, options) => options.signal.throwIfAborted();
  await assert.rejects(archiveDownloads(id, AbortSignal.abort()), {
    name: "AbortError",
  });
} finally {
  globalThis.fetch = previous;
}
console.log("Archive download checks passed");
