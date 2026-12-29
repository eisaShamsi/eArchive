import { createStore, get, promisifyRequest } from "idb-keyval";
import { cleanRecord, referenceIndex } from "./library-records.js";
import {
  validateFiles,
  validateMarks,
  storedFiles,
  addFile,
  fileKey,
} from "./library-files.js";
import { mergedItem } from "./library-duplicates.js";

// One document in a separate database keeps every change atomic, including
// removing a folder and its memberships. Existing bookmarks are independent.
const db = createStore("eArchive-research-library", "library");
const key = "projects";
class LibraryError extends Error {}
function check(condition, code = "invalid") {
  if (!condition) throw new LibraryError(code);
}
const empty = () => ({ version: 1, projects: [] });
const canonical = (s) => s.normalize("NFKC").toLowerCase();
function name(value, max = 100, code = "name") {
  check(typeof value === "string", code);
  const text = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  check(
    text.length &&
      text.length <= max &&
      !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text) &&
      text.replace(/\p{Cf}/gu, "").trim(),
    code,
  );
  return text;
}
function tags(values) {
  check(Array.isArray(values), "tags");
  const result = new Map();
  for (const value of values) {
    const tag = name(value, 40, "tags");
    if (!result.has(canonical(tag))) result.set(canonical(tag), tag);
    check(result.size <= 20, "tags");
  }
  return [...result.values()];
}
function note(value = "") {
  check(
    typeof value === "string" &&
      value.length <= 2000 &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value),
  );
  return value.replace(/\r\n?/g, "\n");
}
function priority(value = "normal") {
  check(["high", "normal", "low"].includes(value));
  return value;
}
function id(value) {
  check(typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value));
  return value;
}
function memberships(values, folders) {
  check(Array.isArray(values));
  const result = [...new Set(values)];
  for (const value of result) check(folders.has(id(value)), "missing");
  return result;
}
function recordOf(value) {
  const record = cleanRecord(value);
  check(record && typeof record.key === "string" && record.key);
  return record;
}
function unique(seen, value) {
  check(!seen.has(value));
  seen.add(value);
  return value;
}
// Property insertion order can change during backup validation.
function snapshot(value) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}

// Parse the entire backup before merging anything. Rebuild the object from
// allowed fields only. Folder and item identifiers are local to their project.
function parseLibrary(value, restoring) {
  check(value?.version === 1 && Array.isArray(value.projects));
  const projectIds = new Set(),
    names = new Set();
  const projects = value.projects.map((p) => {
    check(Array.isArray(p?.folders) && Array.isArray(p.items));
    unique(projectIds, id(p.id));
    const title = name(p.name);
    unique(names, canonical(title));
    const parents = new Map(),
      siblings = new Set();
    const folders = p.folders.map((f) => {
      check(f && !parents.has(id(f.id)));
      const parentId = f.parentId === "" ? "" : id(f.parentId);
      const label = name(f.name);
      unique(siblings, parentId + ":" + canonical(label));
      parents.set(f.id, parentId);
      return { id: f.id, name: label, parentId };
    });
    // Parent order in a backup is arbitrary. Reject cycles and missing parents
    // iteratively so a long chain cannot overflow the call stack.
    const rooted = new Set([""]);
    for (let current of parents.keys()) {
      const path = new Set();
      while (!rooted.has(current)) {
        check(parents.has(current));
        unique(path, current);
        current = parents.get(current);
      }
      for (const folder of path) rooted.add(folder);
    }
    const itemIds = new Set(),
      keys = new Set();
    const items = p.items.map((item) => {
      check(
        Number.isSafeInteger(item?.added) &&
          item.added >= 0 &&
          item.added <= 8.64e15,
      );
      const record = recordOf(item.record);
      unique(keys, record.key);
      return {
        id: unique(itemIds, id(item.id)),
        record,
        tags: tags(item.tags),
        note: note(item.note),
        priority: priority(item.priority),
        folderIds: memberships(item.folderIds, parents),
        added: item.added,
        ...(item.attachments === undefined
          ? {}
          : { attachments: validateFiles(item.attachments, restoring) }),
      };
    });
    return { id: p.id, name: title, folders, items };
  });
  return { version: 1, projects };
}
function validated(value, restoring = false) {
  try {
    return parseLibrary(value, restoring);
  } catch {
    throw new LibraryError("invalid");
  }
}
function rename(rows, row, value) {
  const title = name(value);
  check(
    !rows.some(
      (other) =>
        other !== row &&
        other.parentId === row.parentId &&
        canonical(other.name) === canonical(title),
    ),
    "duplicate",
  );
  row.name = title;
}
function removeFolder(project, folder) {
  const children = new Map();
  for (const f of project.folders) {
    if (!children.has(f.parentId)) children.set(f.parentId, []);
    children.get(f.parentId).push(f.id);
  }
  const removed = new Set([folder.id]);
  for (const value of removed) {
    for (const child of children.get(value) || []) removed.add(child);
  }
  project.folders = project.folders.filter((f) => !removed.has(f.id));
  for (const item of project.items)
    item.folderIds = item.folderIds.filter((value) => !removed.has(value));
}

// Inject the clock and ID seed to make the reducer deterministic in tests.
export function reduceLibrary(previous, action, { seed = "0", now = 0 } = {}) {
  const state = previous === undefined ? empty() : validated(previous);
  const { projects } = state;
  check(action && typeof action.type === "string");
  let counter = 0;
  const projectIds = new Set(projects.map((p) => p.id));
  function fresh(prefix, ids) {
    let value;
    do value = id(prefix + seed + "-" + counter++);
    while (ids.has(value));
    ids.add(value);
    return value;
  }
  if (action.type === "restore") {
    const incoming = validated(action.data, true);
    const names = new Set(projects.map((p) => canonical(p.name)));
    for (const p of incoming.projects) {
      p.id = fresh("p", projectIds);
      const base = p.name;
      for (let n = 2; names.has(canonical(p.name)); n++) {
        const suffix = " (" + n + ")";
        // Keep a suffix even when the original name filled its input.
        p.name =
          base
            .slice(0, 100 - suffix.length)
            .replace(/[\ud800-\udbff]$/, "")
            .trimEnd() + suffix;
      }
      names.add(canonical(p.name));
      projects.push(p);
    }
    return { state, projectId: incoming.projects[0]?.id };
  }
  let project = projects.find((p) => p.id === action.projectId);
  if (action.type === "createProject") {
    project = { id: fresh("p", projectIds), folders: [], items: [] };
    rename(projects, project, action.name);
    projects.push(project);
    if (action.record === undefined) return { state, projectId: project.id };
  }
  check(project, "missing");
  const { id: projectId, folders, items } = project;
  const result = { state, projectId };
  switch (action.type) {
    case "renameProject":
      rename(projects, project, action.name);
      break;
    case "deleteProject":
      projects.splice(projects.indexOf(project), 1);
      result.projectId = projects[0]?.id;
      break;
    case "createFolder": {
      const parentId = action.parentId ?? "";
      check(
        parentId === "" || folders.some((f) => f.id === parentId),
        "missing",
      );
      const folder = {
        id: fresh("f", new Set(folders.map((f) => f.id))),
        parentId,
      };
      rename(folders, folder, action.name);
      folders.push(folder);
      result.folderId = folder.id;
      break;
    }
    case "renameFolder":
    case "deleteFolder": {
      const folder = folders.find((f) => f.id === action.folderId);
      check(folder, "missing");
      if (action.type === "renameFolder") {
        rename(folders, folder, action.name);
        result.folderId = folder.id;
      } else {
        removeFolder(project, folder);
        result.folderId = folder.parentId;
      }
      break;
    }
    case "importRecords": {
      check(Array.isArray(action.records) && action.records.length > 0);
      if (action.file) check(action.records.length === 1);
      const folderIds = memberships(
        action.folderId ? [action.folderId] : [],
        new Set(folders.map((f) => f.id)),
      );
      // Recheck inside the same IndexedDB transaction. Another tab may
      // have saved a record while the import preview was open.
      const ids = new Set(items.map((i) => i.id));
      const keys = referenceIndex(items.map((i) => i.record));
      result.imported = 0;
      for (const raw of action.records) {
        const record = recordOf(raw);
        if (keys.has(record)) continue;
        keys.add(record);
        items.push({
          id: fresh("i", ids),
          record,
          added: now,
          tags: [],
          note: "",
          priority: "normal",
          folderIds: [...folderIds],
        });
        if (action.file) addFile(items.at(-1), record.fileKey, action.file);
        result.imported++;
      }
      break;
    }
    case "createProject":
    case "save": {
      const record = recordOf(action.record);
      const existing = items.find((i) => i.record.key === record.key);
      const item = existing || {
        id: fresh("i", new Set(items.map((i) => i.id))),
        record,
        added: now,
        tags: [],
        note: "",
        priority: "normal",
        folderIds: [],
      };
      if (action.tags !== undefined) item.tags = tags(action.tags);
      if (action.note !== undefined) item.note = note(action.note);
      if (action.priority !== undefined)
        item.priority = priority(action.priority);
      if (action.folderIds !== undefined)
        item.folderIds = memberships(
          action.folderIds,
          new Set(folders.map((f) => f.id)),
        );
      if (!existing) items.push(item);
      result.itemId = item.id;
      result.existing = !!existing;
      break;
    }
    case "attach":
    case "detach":
    case "annotate": {
      const item = items.find((i) => i.id === action.itemId);
      check(item, "missing");
      if (action.type === "attach") {
        addFile(item, action.hash, action.file);
        break;
      }
      const file = item.attachments?.find((f) => f.hash === action.hash);
      check(file, "missing");
      check(
        snapshot(file.annotations) === snapshot(action.expected),
        "conflict",
      );
      if (action.type === "detach") {
        item.attachments.splice(item.attachments.indexOf(file), 1);
        if (!item.attachments.length) delete item.attachments;
      } else {
        check(file.available, "missing");
        file.annotations = validateMarks(action.annotations);
      }
      break;
    }
    case "merge": {
      const [first, second] = [action.primary, action.secondary].map(
        (prior) => {
          const current = items.find((i) => i.id === prior?.id);
          check(current && snapshot(current) === snapshot(prior), "conflict");
          return current;
        },
      );
      check(first !== second);
      const merged = mergedItem(first, second);
      check(
        !items.some(
          (i) =>
            i !== first && i !== second && i.record.key === merged.record.key,
        ),
        "conflict",
      );
      items[items.indexOf(first)] = merged;
      items.splice(items.indexOf(second), 1);
      result.itemId = merged.id;
      break;
    }
    case "remove": {
      const index = items.findIndex((i) => i.id === action.itemId);
      check(index >= 0, "missing");
      items.splice(index, 1);
      break;
    }
    default:
      throw new LibraryError("invalid");
  }
  return result;
}

export async function readLibrary() {
  let value;
  try {
    value = await get(key, db);
  } catch {
    throw new LibraryError("storage");
  }
  return value === undefined ? empty() : validated(value);
}
export async function readAttachment(hash) {
  const file = await get(fileKey(hash), db);
  check(file instanceof Blob, "missing");
  return file;
}
export async function mutateLibrary(action) {
  try {
    const seed = crypto.getRandomValues(new Uint32Array(4)).join("-");
    // Keep binary data out of the project document. Reclaim bytes only
    // after the last live reference is removed, in the same transaction.
    return await db(
      "readwrite",
      (store) =>
        new Promise((resolve, reject) => {
          const request = store.get(key);
          const done = promisifyRequest(store.transaction);
          let result;
          done.then(() => resolve(result), reject);
          request.onsuccess = () => {
            try {
              const previous = request.result;
              result = reduceLibrary(previous, action, {
                seed,
                now: Date.now(),
              });
              if (
                action.type === "attach" ||
                (action.file && result.imported)
              ) {
                const hash = action.hash ?? action.records[0].fileKey;
                store.put(
                  action.file.slice(0, action.file.size, "application/pdf"),
                  fileKey(hash),
                );
              }
              if (["remove", "detach", "deleteProject"].includes(action.type)) {
                const keep = storedFiles(result.state);
                for (const hash of storedFiles(previous))
                  if (!keep.has(hash)) store.delete(fileKey(hash));
              }
              store.put(result.state, key);
            } catch (err) {
              reject(err);
              store.transaction.abort();
            }
          };
        }),
    );
  } catch (error) {
    if (
      error instanceof LibraryError ||
      ["attached", "conflict", "mergeLimit", "invalid"].includes(error.message)
    )
      throw error;
    throw new LibraryError("storage");
  }
}
