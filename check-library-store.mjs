import assert from "node:assert/strict";
import { readLibrary, mutateLibrary, reduceLibrary } from "./library-store.js";

const record = { title: "الأيام", url: "https://example.org/a" };
const second = { title: "الثاني", url: "https://example.org/b" };
let state;
function perform(type, fields) {
  const action = { type, ...fields };
  const result = reduceLibrary(state, action, { now: 123456 });
  state = result.state;
  return result;
}
const reject = (action, message) =>
  assert.throws(() => reduceLibrary(state, action), { message });
const { projectId } = perform("createProject", {
  name: "  تاريخ   الخليج  ",
  record,
  tags: [" رسالة ", "بيانات", "بحث", "Data", "DATA"],
  priority: "high",
  note: "سطر أول\r\nسطر ثان",
});
const project = () => state.projects.find((p) => p.id === projectId);
assert.equal(project().name, "تاريخ الخليج");
const item = project().items[0];
assert.deepEqual(item.tags, ["رسالة", "بيانات", "بحث", "Data"]);
assert.equal(item.priority, "high");
assert.equal(item.note, "سطر أول\nسطر ثان");
assert.equal(item.added, 123456);
reject({ type: "createProject", name: "تاريخ الخليج" }, "duplicate");
reject({ type: "createProject", name: " ".repeat(9) }, "name");
reject({ type: "createProject", name: "a".repeat(101) }, "name");
reject({ type: "createProject", name: "x", record: null }, "invalid");
const folder = (name, parentId = "") =>
  perform("createFolder", { projectId, name, parentId }).folderId;
const root = folder("Archive"),
  nested = folder("سجلات", root),
  leaf = folder("صور", nested),
  other = folder("سجلات");
reject({ type: "createFolder", projectId, name: "ARCHIVE" }, "duplicate");
reject(
  { type: "renameFolder", projectId, folderId: other, name: "archive" },
  "duplicate",
);
reject(
  { type: "createFolder", projectId, name: "x", parentId: "unknown" },
  "missing",
);
perform("renameFolder", { projectId, folderId: leaf, name: "صور قديمة" });
perform("renameProject", { projectId, name: "The Gulf" });
const before = structuredClone(state);
const previous = state;
const saved = perform("save", {
  projectId,
  record,
  folderIds: [root, nested, leaf, other, root],
  tags: ["علم"],
});
assert.equal(saved.itemId, item.id);
assert.equal(saved.existing, true);
assert.equal(project().items.length, 1);
assert.deepEqual(project().items[0].tags, ["علم"]);
assert.deepEqual(project().items[0].folderIds, [root, nested, leaf, other]);
assert.equal(project().items[0].priority, "high");
assert.equal(project().items[0].note, item.note);
assert.deepEqual(previous, before);
const save = { type: "save", projectId, record: second };
for (const tags of [
  [" "],
  ["a".repeat(41)],
  Array.from({ length: 21 }, (_, i) => String(i)),
  "abc",
  [23],
])
  reject({ ...save, tags }, "tags");
reject({ ...save, priority: "other" }, "invalid");
reject({ ...save, note: "a".repeat(2001) }, "invalid");
reject({ ...save, folderIds: ["missing"] }, "missing");
const extra = perform("save", { projectId, record: second, folderIds: [leaf] });
assert.equal(extra.existing, false);
assert.equal(project().items[1].priority, "normal");
assert.equal(project().items[1].note, "");
const backup = JSON.parse(JSON.stringify(state));
perform("deleteFolder", { projectId, folderId: root });
assert.deepEqual(
  project().folders.map((f) => f.id),
  [other],
);
assert.deepEqual(
  project().items.map((i) => i.folderIds),
  [[other], []],
);
perform("remove", { projectId, itemId: extra.itemId });
reject({ type: "remove", projectId, itemId: extra.itemId }, "missing");

const existing = project();
const copy = perform("restore", { data: backup });
assert.equal(state.projects.length, 2);
assert.notEqual(copy.projectId, projectId);
assert.equal(state.projects[1].name, "The Gulf (2)");
assert.deepEqual(state.projects[1].items, backup.projects[0].items);
assert.deepEqual(project(), existing);
assert.equal(backup.projects[0].name, "The Gulf");
perform("save", {
  projectId: copy.projectId,
  record,
  tags: [],
  note: "",
  priority: "normal",
});
assert.equal(project().items[0].priority, "high");
assert.equal(state.projects[1].items[0].note, "");
perform("deleteProject", { projectId: copy.projectId });
assert.deepEqual(project(), existing);

for (const corrupt of [
  (p) => (p.folders[0].parentId = leaf),
  (p) => (p.folders[0].parentId = "ghost"),
  (p) => (p.folders[0].id = 'a"b'),
  (p) => p.folders.push(p.folders[0]),
  (p) => (p.items[0].record = null),
  (p) => (p.items[0].tags = [0]),
  (p) => (p.items[0].note = {}),
  (p) => (p.items[0].priority = "top"),
  (p) => (p.items[0].folderIds = ["ghost"]),
  (p) => (p.items[0].added = NaN),
  (p) => p.items.push({ ...p.items[0], id: "another" }),
]) {
  const data = structuredClone(backup);
  corrupt(data.projects[0]);
  reject({ type: "restore", data }, "invalid");
}
assert.deepEqual(state.projects, [existing]);
reject({ type: "restore", data: { version: 2, projects: [] } }, "invalid");
assert.throws(
  () => reduceLibrary(null, { type: "createProject", name: "test" }),
  { message: "invalid" },
);
const destination = folder("استيراد المراجع");
const beforeImport = structuredClone(project().items);
const newItem = { title: "مقال", doi: "10.1234/article" };
const batch = {
  projectId,
  folderId: destination,
  records: [newItem, newItem, record],
};
reject({ type: "importRecords", ...batch, folderId: "removed" }, "missing");
reject({ type: "importRecords", ...batch, records: [newItem, {}] }, "invalid");
assert.deepEqual(project().items, beforeImport);
assert.equal(perform("importRecords", batch).imported, 1);
assert.equal(perform("importRecords", batch).imported, 0);
assert.deepEqual(project().items.slice(0, -1), beforeImport);
assert.deepEqual(project().items.at(-1).folderIds, [destination]);
assert.equal(project().items.at(-1).note, "");
// The same work can be returned under a different identifier. Check again
// at commit time even if an import dialog opened in another tab was stale.
const single = (record) =>
  perform("importRecords", {
    projectId,
    records: [{ title: "Reference", ...record }],
  }).imported;
assert.equal(single({ doi: "10.1234/ARTICLE", pmid: "31452104" }), 0);
assert.equal(single({ isbn: "014118776X" }), 1);
assert.equal(single({ isbn: "9780141187761" }), 0);
assert.equal(single({ isbn: "9780141187761", format: "chapter" }), 1);
const fileKey = "f".repeat(64);
assert.equal(single({ fileKey }), 1);
assert.equal(single({ fileKey, doi: "10.5555/changed" }), 0);
assert.deepEqual(project().items.slice(0, beforeImport.length), beforeImport);
perform("deleteProject", { projectId });
assert.deepEqual(state, { version: 1, projects: [] });

// An unavailable database must not pretend to have persisted any changes.
if (!globalThis.indexedDB) {
  await assert.rejects(readLibrary(), { message: "storage" });
  await assert.rejects(mutateLibrary({ type: "createProject", name: "x" }), {
    message: "storage",
  });
}
console.log(
  "Library projects, folders, tags, notes, backup merging and validation passed",
);
