import { createStore, get, update } from "idb-keyval";
import { cleanRecord, referenceIndex } from "./library-records.js";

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

// Parse the entire backup before merging anything. Rebuild the object from
// allowed fields only. Folder and item identifiers are local to their project.
function parseLibrary(value) {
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
      };
    });
    return { id: p.id, name: title, folders, items };
  });
  return { version: 1, projects };
}
function validated(value) {
  try {
    return parseLibrary(value);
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
    const incoming = validated(action.data);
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
export async function mutateLibrary(action) {
  let result;
  try {
    const seed = crypto.getRandomValues(new Uint32Array(4)).join("-");
    await update(
      key,
      (previous) => {
        result = reduceLibrary(previous, action, { seed, now: Date.now() });
        return result.state;
      },
      db,
    );
    return result;
  } catch (error) {
    if (error instanceof LibraryError) throw error;
    throw new LibraryError("storage");
  }
}
