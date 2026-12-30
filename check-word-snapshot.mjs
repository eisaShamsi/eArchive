import assert from "node:assert/strict";
import { citationDocx } from "./citation-docx.js";
import { maxPacked } from "./refresh-zip.js";
import {
  canReadDocument,
  canOpenCopy,
  readDocument,
  openCopy,
} from "./word-snapshot.js";

const chunk = 65536;
const bytes = citationDocx({
  lang: "ar",
  title: "الفهارس",
  headings: { citations: "استشهادات", bibliography: "المراجع" },
  entries: [],
  bibliography: ["سرد الذات"],
});
const ok = (value) => ({ status: "succeeded", value });
const failure = {
  status: "failed",
  error: { message: "private provider error" },
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
const failRead = async (host, code = "readFailed", signal) => {
  await assert.rejects(readDocument(host, signal), { message: code });
};
const sets = { WordApi: "1.3", File: "1.1", CompressedFile: "1.1" };
function mock(data = bytes) {
  const events = [];
  const file = {
    size: data.length,
    sliceCount: Math.ceil(data.length / chunk),
    getSliceAsync(index, done) {
      events.push(["slice", index]);
      const raw = data.subarray(index * chunk, (index + 1) * chunk);
      const value = [
        () => Array.from(raw),
        () => raw,
        () => raw.slice().buffer,
        () => new DataView(raw.buffer, raw.byteOffset, raw.length),
      ][index % 4]();
      queueMicrotask(() => done(ok({ data: value, index, size: raw.length })));
    },
    closeAsync(done) {
      events.push("close");
      queueMicrotask(() => done(ok()));
    },
  };
  const document = {
    getFileAsync(type, options, done) {
      events.push(["get", type, options]);
      queueMicrotask(() => done(ok(file)));
    },
  };
  const office = {
    FileType: { Compressed: "compressed" },
    AsyncResultStatus: { Succeeded: "succeeded", Failed: "failed" },
    context: {
      document,
      requirements: {
        isSetSupported: (name, version) => sets[name] === version,
      },
    },
  };
  const context = {
    get document() {
      events.push("Accessed original document");
      throw Error("original");
    },
    application: {
      createDocument(base64) {
        events.push(["create", base64]);
        return {
          open() {
            events.push("open");
          },
        };
      },
    },
    async sync() {
      events.push("sync");
    },
  };
  return {
    host: { office, word: { run: async (fn) => fn(context) } },
    document,
    file,
    events,
    context,
  };
}
const closed = (m) =>
  assert.equal(m.events.filter((e) => e === "close").length, 1);
for (const host of [
  null,
  {},
  {
    office: {
      context: {
        requirements: {
          isSetSupported() {
            throw Error("not ready");
          },
        },
      },
    },
    word: { run() {} },
  },
]) {
  assert.equal(canReadDocument(host), false);
  assert.equal(canOpenCopy(host), false);
  await failRead(host, "unavailable");
  await assert.rejects(openCopy(host, bytes), /unavailable/);
}
for (const disabled of Object.keys(sets)) {
  const { host } = mock();
  host.office.context.requirements.isSetSupported = (s, v) =>
    s !== disabled && sets[s] === v;
  assert.equal(canReadDocument(host), disabled === "WordApi");
  assert.equal(canOpenCopy(host), disabled !== "WordApi");
}
{
  const { host, events } = mock();
  const file = await readDocument(host);
  assert.ok(file instanceof File);
  assert.equal(
    file.type,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.equal(file.name, "eArchive.docx");
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);
  assert.deepEqual(events, [
    ["get", "compressed", { sliceSize: chunk }],
    ["slice", 0],
    "close",
  ]);
}
for (const n of [chunk * 4, chunk * 4 + 1, chunk * 4 + 2]) {
  const input = Uint8Array.from(
    { length: n + 11 },
    (_, i) => (i * 13) % 256,
  ).subarray(9, n + 9);
  input.set(bytes);
  const m = mock(input);
  const result = await readDocument(m.host);
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), input);
  closed(m);
  m.events.length = 0;
  await openCopy(m.host, input);
  assert.deepEqual(m.events, [
    ["create", Buffer.from(input).toString("base64")],
    "sync",
    "open",
    "sync",
  ]);
}
for (const data of [
  { index: 0, size: 4, data: [80, 75, 3, 4, 0] },
  { index: 1, size: 4, data: [80, 75, 3, 4] },
  { index: 0, size: 4, data: [80, 75, 3, 4.1] },
  { index: 0, size: 4, data: [80, 75, 3, -252] },
  { index: 0, size: 4, data: [80, 75, 3, 260] },
  { index: 0, size: 4, data: [80, 75, 3, "4"] },
  { index: 0, size: 4, data: new Uint16Array([0x4b50, 0x0403]) },
  { index: 0, size: 4, data: [0, 1, 2, 3] },
  { index: 0, size: 3, data: [80, 75, 3] },
  { index: 0, size: 5, data: [80, 75, 3, 4, 0] },
  { index: 0, size: 0, data: [] },
  { index: 0, size: 4, data: "PK34" },
  { index: 0, size: 4, data: null },
]) {
  const m = mock(bytes.slice(0, 4));
  m.file.getSliceAsync = (_, done) => done(ok(data));
  await failRead(m.host);
  closed(m);
}
for (const patch of [
  { size: 0 },
  { size: Infinity },
  { size: 1.5 },
  { size: maxPacked + 1 },
  { sliceCount: 0 },
  { sliceCount: 0.5 },
  { sliceCount: 321 },
  { size: chunk + 1, sliceCount: 1 },
  {
    getSliceAsync() {
      throw Error("internal");
    },
  },
  {
    getSliceAsync(i, done) {
      done(failure);
    },
  },
]) {
  const m = mock();
  Object.assign(m.file, patch);
  await failRead(
    m.host,
    patch.size === maxPacked + 1 ? "tooLarge" : "readFailed",
  );
  closed(m);
}
for (const start of [
  () => {
    throw Error("sensitive");
  },
  (type, options, cb) => cb(failure),
]) {
  const m = mock();
  m.document.getFileAsync = start;
  await failRead(m.host);
  assert.deepEqual(m.events, []);
}
{
  const m = mock();
  m.file.closeAsync = (done) => done(failure);
  await failRead(m.host);
}
{
  const m = mock();
  const c = new AbortController();
  c.abort();
  await failRead(m.host, "readFailed", c.signal);
  assert.deepEqual(m.events, []);
}
{
  const m = mock();
  let late;
  const c = new AbortController();
  m.document.getFileAsync = (_, __, cb) => (late = cb);
  const promise = failRead(m.host, "readFailed", c.signal);
  c.abort();
  await promise;
  late(ok(m.file));
  late(ok(m.file));
  await tick();
  assert.deepEqual(m.events, ["close"]);
}
{
  const m = mock();
  let later;
  const c = new AbortController();
  m.file.getSliceAsync = (_, cb) => (later = cb);
  const promise = failRead(m.host, "readFailed", c.signal);
  await tick();
  c.abort();
  await promise;
  closed(m);
  later(ok({ index: 0, size: bytes.length, data: bytes }));
  await tick();
  closed(m);
}
{
  const m = mock();
  for (const value of [
    null,
    "data:",
    new Uint8Array(),
    new Uint8Array([1, 2, 3, 4]),
  ]) {
    await assert.rejects(openCopy(m.host, value), /openFailed/);
  }
  await assert.rejects(
    openCopy(m.host, new Uint8Array(maxPacked + 1)),
    /tooLarge/,
  );
  assert.deepEqual(m.events, []);
  m.context.sync = async () => {
    throw Error("private provider detail");
  };
  await assert.rejects(openCopy(m.host, bytes), { message: "openFailed" });
  assert.equal(m.events.length, 1);
}
{
  const m = mock();
  m.context.sync = async () => {
    if (m.events.includes("open")) throw Error("permission denied");
  };
  await assert.rejects(openCopy(m.host, bytes), { message: "openFailed" });
  assert.equal(m.events.filter((e) => e === "open").length, 1);
}
// A cancelled review may be waiting on Word.run or on creation of the copy.
for (const stage of ["before", "run", "sync"]) {
  const m = mock();
  const c = new AbortController();
  if (stage === "before") c.abort();
  if (stage === "run") {
    m.host.word.run = async (fn) => {
      c.abort();
      await fn(m.context);
    };
  }
  if (stage === "sync") {
    m.context.sync = async () => {
      m.events.push("sync");
      c.abort();
    };
  }
  await assert.rejects(openCopy(m.host, bytes, c.signal), /openFailed/);
  assert.deepEqual(
    m.events.map((e) => (Array.isArray(e) ? e[0] : e)),
    stage === "sync" ? ["create", "sync"] : [],
  );
}
// Timeouts must release late handles and never open a copy afterwards.
{
  const m = mock();
  let deferred;
  m.host.word.run = async (fn) => {
    deferred = fn;
  };
  await assert.rejects(openCopy(m.host, bytes), /openFailed/);
  await deferred(m.context);
  assert.deepEqual(m.events, []);
}
{
  const previous = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => previous(fn, 5);
  try {
    const m = mock();
    let late;
    m.document.getFileAsync = (_, __, cb) => (late = cb);
    await failRead(m.host);
    late(ok(m.file));
    await tick();
    closed(m);
    let release;
    m.context.sync = () => new Promise((resolve) => (release = resolve));
    await assert.rejects(openCopy(m.host, bytes), /openFailed/);
    release();
    await tick();
    assert.ok(!m.events.includes("open"));
  } finally {
    globalThis.setTimeout = previous;
  }
}
console.log(
  "Word snapshots, size and slice integrity, cancellation, late callbacks, cleanup and new-document isolation passed.",
);
