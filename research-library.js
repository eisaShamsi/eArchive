import { resultSummary } from "./result-summary.js";
import { attachSummary, clearSummaries } from "./summary-language.js";
import {
  createElement,
  LibraryBig,
  Folder,
  FolderPlus,
  BookOpen,
  Plus,
  BookmarkPlus,
  Bookmark,
  Download,
  Upload,
  Trash2,
  Pencil,
  Check,
  X,
  ExternalLink,
  NotebookPen,
  FileSearch,
  FileUp,
  HardDrive,
  Paperclip,
  Files,
  CopyCheck,
  FileText,
} from "lucide";
import { citationButton } from "./citations.js";
import { messages } from "./ui-locales/library.js";
import { readLibrary, mutateLibrary } from "./library-store.js";
import { cleanRecord, libraryRIS } from "./library-records.js";
import { MAX_RIS_BYTES, parseRIS } from "./ris-import.js";
import { referenceForm } from "./reference-form.js";
import { labels as importLabels } from "./ui-locales/import.js";
import { labels as batchLabels } from "./ui-locales/batch.js";
import { projectLabels } from "./ui-locales/projects.js";
import { attachmentForm, duplicatesForm } from "./project-tools.js";
import { batchForm } from "./batch-form.js";
const tool = (k) => projectLabels[k][locale()];

const locale = () =>
  Math.max(
    0,
    ["ar", "en", "fr", "es", "zh"].indexOf(
      document.documentElement.lang.split("-")[0],
    ),
  );
const t = (key) => messages[key][locale()];
const errorMessage = (err) =>
  (Object.hasOwn(messages.errors, err.message)
    ? messages.errors[err.message]
    : messages.errors.invalid)[locale()];
const activeKey = "eArchive.activeProject";
let api = {},
  panel,
  state,
  active = "",
  folder = "",
  tag = "",
  query = "",
  sort = "recent",
  limit = 25,
  epoch = 0;
function el(tag, cls = "", text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function group(cls, ...children) {
  const n = el("div", cls);
  n.append(...children);
  return n;
}
function auto(tag, cls, text) {
  const n = el(tag, cls, text);
  n.dir = "auto";
  return n;
}
function icon(name) {
  const svg = createElement(name);
  svg.setAttribute("aria-hidden", "true");
  return svg;
}
function button(label, fn, cls = "", symbol) {
  const b = el("button", "libBtn " + cls);
  b.type = "button";
  if (symbol) b.append(icon(symbol));
  b.append(el("span", "", label));
  if (fn)
    b.onclick = (e) => {
      e.stopPropagation();
      fn(e);
    };
  return b;
}
function field(key, control) {
  const label = el("label", "libField");
  label.append(el("span", "", t(key)), control);
  return label;
}
function input(name, text = "") {
  const i = auto("input", "");
  i.name = name;
  i.value = text;
  i.maxLength = 100;
  i.required = true;
  i.autocomplete = "off";
  return i;
}
function select(name, options, value) {
  const s = el("select");
  s.name = name;
  for (const [id, label] of options) s.add(new Option(label, id));
  if (value !== undefined) s.value = value;
  return s;
}
function project() {
  return state?.projects.find((p) => p.id === active);
}
function choose(id, folderId = "") {
  active = id || "";
  folder = folderId;
  query = tag = "";
  limit = 25;
  try {
    sessionStorage.setItem(activeKey, active);
  } catch {}
}
function folderOptions(p) {
  const children = new Map();
  for (const f of p.folders) {
    if (!children.has(f.parentId)) children.set(f.parentId, []);
    children.get(f.parentId).push(f);
  }
  const list = [],
    stack = [...(children.get("") || [])].reverse();
  const paths = new Map();
  while (stack.length) {
    const f = stack.pop(),
      parent = paths.get(f.parentId),
      path = parent ? parent + " / " + f.name : f.name;
    paths.set(f.id, path);
    list.push([f.id, path]);
    stack.push(...[...(children.get(f.id) || [])].reverse());
  }
  return list;
}
function modal(title) {
  const d = el("dialog", "libDialog");
  d.translate = false;
  const heading = el("h2", "", title);
  heading.id = "libHeading";
  d.setAttribute("aria-labelledby", heading.id);
  const close = () => d.close();
  const body = el("div", "libBody"),
    warning = el("p", "libError");
  warning.role = "alert";
  d.append(
    group("libRow", heading, button(t("close"), close, "libIcon", X)),
    body,
    warning,
  );
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
  const error = (err) => {
    warning.textContent = errorMessage(err);
    warning.scrollIntoView({ block: "nearest" });
  };
  function form(label, handle, danger = false) {
    const f = el("form", "libForm");
    const submit = button(t(label), null, danger ? "libDanger" : "libPrimary");
    submit.type = "submit";
    f.onsubmit = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (submit.disabled) return;
      warning.textContent = "";
      submit.disabled = true;
      try {
        await handle();
      } catch (err) {
        error(err);
      } finally {
        submit.disabled = false;
      }
    };
    body.append(f);
    return {
      f,
      actions: group("libActions libFoot", submit, button(t("cancel"), close)),
    };
  }
  return { d, body, form, error, close, warning };
}
function showProject(id) {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  choose(id);
  if (!panel) location.assign("./#library");
  else if (location.hash !== "#library") location.hash = "#library";
  else reload();
}

function locationLabel(record) {
  return [
    record.page && t("page") + " " + record.page,
    record.folio && t("folio") + " " + record.folio,
  ]
    .filter(Boolean)
    .join(" · ");
}
async function saveTo(raw, editing = false) {
  const m = modal(t(editing ? "edit" : "saveTo"));
  try {
    const record = cleanRecord(raw);
    if (!record) throw Error("invalid");
    const data = await readLibrary();
    if (!m.d.open) return;
    if (
      editing &&
      !data.projects.some(
        (p) =>
          p.id === active && p.items.some((i) => i.record.key === record.key),
      )
    )
      throw Error("missing");
    const options = data.projects.map((p) => [p.id, p.name]);
    const target = select(
      "projectId",
      [...options, ["", "+ " + t("newProject")]],
      data.projects.find((p) => p.id === active)?.id || options[0]?.[0] || "",
    );
    const name = input("name"),
      nameField = field("projectName", name);
    const fields = el("div", "libFields");
    const { f, actions } = m.form("save", async () => {
      const payload = {
        record,
        projectId: target.value,
        type: target.value ? "save" : "createProject",
        name: name.value,
        tags: fields
          .querySelector("[name=tags]")
          .value.split(/[,،，;؛]/u)
          .map((s) => s.trim())
          .filter(Boolean),
        note: fields.querySelector("textarea").value,
        priority: fields.querySelector("[name=priority]").value,
        folderIds: Array.from(
          fields.querySelectorAll("input:checked"),
          (i) => i.value,
        ),
      };
      const result = await mutateLibrary(payload);
      if (panel && location.hash === "#library") apply(result.state);
      if (editing) {
        m.close();
        return;
      }
      const saved = el(
        "p",
        "libSuccess",
        t(result.existing ? "updated" : "saved"),
      );
      saved.role = "status";
      saved.prepend(icon(Check));
      const view = button(
        t("view"),
        () => showProject(result.projectId),
        "libPrimary",
        LibraryBig,
      );
      m.body.replaceChildren(
        saved,
        auto("strong", "", record.title),
        group("libActions libFoot", view, button(t("close"), m.close)),
      );
      view.focus();
    });
    f.append(
      auto(
        "strong",
        "libRefTitle",
        [record.title, locationLabel(record)].filter(Boolean).join(" · "),
      ),
    );
    if (!editing) f.append(field("project", target), nameField);
    f.append(fields, actions);
    // Keep an unfinished note with its own project when the selection changes.
    const drafts = new Map();
    let lastProject;
    function configure() {
      const p = data.projects.find((p) => p.id === target.value);
      const item = p?.items.find((i) => i.record.key === record.key);
      nameField.hidden = !!p;
      name.disabled = !!p;
      if (lastProject !== undefined)
        drafts.set(lastProject, Array.from(fields.children));
      lastProject = target.value;
      fields.replaceChildren();
      if (drafts.has(lastProject)) {
        fields.append(...drafts.get(lastProject));
        return;
      }
      if (item && !editing) fields.append(el("p", "libHint", t("existing")));
      if (p?.folders.length) {
        const box = el("fieldset", "libChecks");
        box.append(el("legend", "", t("folders")));
        for (const [id, path] of folderOptions(p)) {
          const label = el("label"),
            check = el("input");
          check.type = "checkbox";
          check.name = "folderIds";
          check.value = id;
          check.checked = item
            ? item.folderIds.includes(id)
            : p.id === active && id === folder;
          label.append(check, auto("span", "", path));
          box.append(label);
        }
        fields.append(box);
      }
      const tags = input(
        "tags",
        (item?.tags || []).join(locale() === 0 ? "، " : ", "),
      );
      tags.required = false;
      tags.maxLength = 850;
      tags.placeholder = t("tagsHint");
      const note = auto("textarea", "");
      note.name = "note";
      note.maxLength = 2000;
      note.value = item?.note || "";
      fields.append(
        group(
          "libPair",
          field("tags", tags),
          field(
            "priority",
            select(
              "priority",
              ["high", "normal", "low"].map((k) => [k, t(k)]),
              item?.priority || "normal",
            ),
          ),
        ),
        field("note", note),
      );
    }
    target.onchange = configure;
    configure();
    (editing
      ? fields.querySelector("[name=tags]")
      : target.value
        ? target
        : name
    ).focus();
    if (!data.projects.length) m.body.append(el("p", "libHint", t("local")));
  } catch (err) {
    m.error(err);
  }
}
export function libraryActions(book) {
  const actions = document.createDocumentFragment();
  actions.append(libraryButton(book), citationButton([book]));
  return actions;
}
export function libraryButton(book) {
  const b = button(
    t("saveTo"),
    () => saveTo(book),
    "librarySave",
    BookmarkPlus,
  );
  b.translate = false;
  return b;
}
new MutationObserver(() => {
  document
    .querySelectorAll(".librarySave span")
    .forEach((s) => (s.textContent = t("saveTo")));
  if (panel && state && location.hash === "#library") render();
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["lang"],
});

function manage(type, item) {
  const p = project(),
    isFolder = type.endsWith("Folder"),
    rename = type.startsWith("rename");
  const current = isFolder ? p.folders.find((f) => f.id === folder) : p;
  const removing = type.startsWith("delete") || type === "remove";
  const title = removing
    ? type === "remove"
      ? "remove"
      : "delete"
    : rename
      ? "rename"
      : isFolder
        ? "newFolder"
        : "newProject";
  const m = modal(t(title));
  const action = {
    type,
    projectId: active,
    folderId: folder,
    itemId: item?.id,
  };
  const name = input("name", rename ? current.name : "");
  const parent =
    type === "createFolder"
      ? select(
          "parentId",
          [["", t("root")], ...folderOptions(p)],
          folder === "unfiled" ? "" : folder,
        )
      : null;
  const { f, actions } = m.form(
    removing ? title : "save",
    async () => {
      const result = await mutateLibrary({
        ...action,
        name: name.value,
        parentId: parent?.value,
      });
      if (!rename && type !== "remove")
        choose(result.projectId, result.folderId);
      apply(result.state);
      m.close();
    },
    removing,
  );
  if (removing)
    f.append(
      auto("strong", "", item?.record.title || current.name),
      el("p", "", t(item ? "removeAsk" : type)),
    );
  else f.append(field(isFolder ? "folderName" : "projectName", name));
  if (parent) f.append(field("parent", parent));
  f.append(actions);
  if (!removing) {
    name.focus();
    name.select();
  }
}
function fromSaved() {
  const m = modal(t("fromSaved")),
    list = api.bookmarks().map(cleanRecord).filter(Boolean);
  if (!list.length) {
    m.body.append(el("p", "", t("noSaved")));
    return;
  }
  const selector = select(
    "bookmark",
    list.map((r, i) => [
      String(i),
      [r.title, r.author].filter(Boolean).join(" · "),
    ]),
  );
  m.body.append(
    field("count", selector),
    group(
      "libActions libFoot",
      button(
        t("saveTo"),
        () => {
          m.close();
          saveTo(list[selector.value]);
        },
        "libPrimary",
        BookmarkPlus,
      ),
    ),
  );
  selector.focus();
}
function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = el("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function backup() {
  try {
    download(
      "eArchive-library-" + new Date().toISOString().slice(0, 10) + ".json",
      JSON.stringify(await readLibrary()),
      "application/json",
    );
  } catch (err) {
    modal(t("backup")).error(err);
  }
}
function addReference(p, target, pdf) {
  const language = locale();
  const m = modal(importLabels[pdf ? "pdf" : "byId"][language]);
  referenceForm(m, {
    language,
    pdf,
    project: p,
    folder: target,
    async save(record, file) {
      const result = await mutateLibrary({
        type: "importRecords",
        records: [record],
        file,
        projectId: p.id,
        folderId: target?.id,
      });
      if (!result.imported) throw Error("alreadySaved");
      choose(p.id, target?.id);
      apply(result.state);
      m.close();
      panel.querySelector(".libStatus").textContent =
        t("saved") + " " + record.title;
    },
  });
}
function importBatch(p, target) {
  const language = locale();
  const m = modal(batchLabels.batch[language]);
  batchForm(m, {
    language,
    project: p,
    folder: target,
    async save(records) {
      const result = await mutateLibrary({
        type: "importRecords",
        projectId: p.id,
        folderId: target?.id,
        records,
      });
      choose(p.id, target?.id);
      apply(result.state);
      m.close();
      panel.querySelector(".libStatus").textContent =
        t("imported") + " · " + result.imported;
    },
  });
}
function importRIS(p, target) {
  const m = modal(t("importRIS"));
  const file = el("input");
  file.type = "file";
  file.accept = ".ris,application/x-research-info-systems";
  file.required = true;
  const summary = el("p", "libHint");
  summary.role = "status";
  const choices = el("fieldset", "libChecks");
  choices.hidden = true;
  const all = el("input");
  all.type = "checkbox";
  let rows = [];
  const { f, actions } = m.form("importSelected", async () => {
    const records = rows
      .filter((row) => row.box.checked)
      .map((row) => row.record);
    if (!records.length) return;
    file.disabled = choices.disabled = true;
    try {
      const result = await mutateLibrary({
        type: "importRecords",
        projectId: p.id,
        folderId: target?.id,
        records,
      });
      choose(p.id, target?.id);
      apply(result.state);
      m.close();
      panel.querySelector(".libStatus").textContent =
        t("imported") + " · " + result.imported;
    } finally {
      file.disabled = choices.disabled = false;
    }
  });
  const submit = actions.querySelector("[type=submit]");
  submit.disabled = true;
  const change = () => {
    const count = rows.filter((row) => row.box.checked).length;
    all.checked = count > 0 && count === rows.length;
    all.indeterminate = count > 0 && count < rows.length;
    submit.disabled = !count;
    submit.querySelector("span").textContent =
      t("importSelected") + " · " + count;
  };
  choices.onchange = (e) => {
    if (e.target === all) for (const row of rows) row.box.checked = all.checked;
    change();
  };
  file.onchange = async () => {
    const selected = file.files[0];
    rows = [];
    choices.replaceChildren();
    choices.hidden = true;
    m.warning.textContent = summary.textContent = "";
    change();
    if (!selected) return;
    try {
      if (selected.size > MAX_RIS_BYTES) throw Error("limit");
      const text = await selected.text();
      if (!m.d.open || selected !== file.files[0]) return;
      const { records, duplicates, invalid } = parseRIS(
        text,
        p.items.map((i) => i.record),
      );
      summary.textContent = [
        t("risNew") + " " + records.length,
        t("risDuplicates") + " " + duplicates,
        t("risInvalid") + " " + invalid,
      ].join(" · ");
      if (!records.length) return;
      const legend = el("legend");
      const selectAll = el("label");
      selectAll.append(all, el("span", "", t("allRIS")));
      legend.append(selectAll);
      choices.append(legend);
      rows = records.map((record) => {
        const label = el("label");
        const box = el("input");
        box.type = "checkbox";
        box.checked = true;
        const title = [
          record.title,
          record.author,
          record.year,
          record.edition,
          locationLabel(record),
        ]
          .filter(Boolean)
          .join(" · ");
        label.append(box, auto("span", "", title));
        choices.append(label);
        return { box, record };
      });
      choices.hidden = false;
      change();
    } catch (err) {
      if (selected === file.files[0]) m.error(err);
    }
  };
  f.append(
    auto(
      "strong",
      "libRefTitle",
      [p.name, target?.name].filter(Boolean).join(" / "),
    ),
    el("p", "libHint", t("risHelp")),
    field("risFile", file),
    summary,
    choices,
    actions,
  );
  file.focus();
}
function restore() {
  const m = modal(t("restore")),
    file = el("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.required = true;
  const { f, actions } = m.form("restore", async () => {
    const result = await mutateLibrary({
      type: "restore",
      data: JSON.parse(await file.files[0].text()),
    });
    choose(result.projectId);
    apply(result.state);
    m.close();
    panel.querySelector(".libStatus").textContent = t("restored");
  });
  f.append(
    el("p", "", t("restoreAsk")),
    el("p", "libHint", tool("backupPdf")),
    field("backup", file),
    actions,
  );
}

const fold = (s) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي");
function matches(p, keys, orderedIds) {
  const ids = new Set([folder]);
  if (folder) {
    const parents = new Map(p.folders.map((f) => [f.id, f.parentId]));
    for (const id of orderedIds) if (ids.has(parents.get(id))) ids.add(id);
  }
  const rank = { high: 0, normal: 1, low: 2 };
  return p.items
    .filter((i) => {
      if (
        folder === "unfiled"
          ? i.folderIds.length
          : folder && !i.folderIds.some((id) => ids.has(id))
      )
        return false;
      if (tag && !i.tags.includes(tag)) return false;
      if (!keys.length) return true;
      const r = i.record,
        s = fold(
          [
            r.title,
            r.author,
            r.reference,
            r.publisher,
            r.source,
            r.year,
            r.code,
            r.doi,
            r.pmid,
            r.containerTitle,
            r.page,
            r.folio,
            r.locator,
            r.isbn,
            ...r.issn,
            ...r.aliases,
            r.rawReference,
            ...(i.attachments || []).flatMap((f) => [
              f.name,
              ...f.annotations.flatMap((a) => [a.quote, a.comment]),
            ]),
            ...i.tags,
            i.note,
          ].join(" "),
        );
      return keys.every((q) => s.includes(q));
    })
    .sort((a, b) =>
      sort === "byTitle"
        ? a.record.title.localeCompare(
            b.record.title,
            document.documentElement.lang,
          )
        : (sort === "priority" && rank[a.priority] - rank[b.priority]) ||
          b.added - a.added,
    );
}
function card(item, paths) {
  const r = item.record;
  const c = el("article", "libCard"),
    meta = el("div", "libMeta"),
    actions = el("div", "libActions");
  const local = Number.isSafeInteger(r.id) && api.localBook?.(r.id);
  const cover = group("libCover", icon(BookOpen));
  if (
    local &&
    cleanRecord(local)?.key === r.key &&
    local.title.trim() === r.title
  ) {
    if (local.id !== 720) {
      const img = el("img");
      img.alt = "";
      img.loading = "lazy";
      img.src = api.coverSrc
        ? api.coverSrc(local)
        : "./" + local.id + (local.id === 719 ? ".webp" : ".jpg");
      img.onerror = () => img.remove();
      cover.append(img);
    }
    actions.append(
      button(t("details"), () => api.openBook(local), "libLink", BookOpen),
    );
  }
  const url = r.url || r.refs[0]?.[1];
  if (url) {
    const a = el("a", "libBtn libLink", t("source"));
    a.href = url;
    a.rel = "noopener noreferrer";
    a.target = "_blank";
    a.append(icon(ExternalLink));
    actions.append(a);
  }
  meta.append(
    auto("h4", "", r.title),
    auto(
      "div",
      "libHint",
      [
        r.author,
        r.year,
        r.publisher || r.source,
        r.pmid && "PMID " + r.pmid,
        r.reference,
        r.locator,
        locationLabel(r),
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  );
  if (!local && r.refs.length > 1) {
    const links = el("details", "libAbstract");
    links.append(el("summary", "", t("links")));
    const anchors = group("libActions");
    for (const [label, href] of r.refs.slice(1)) {
      const a = auto("a", "libBtn", label);
      a.href = href;
      a.rel = "noopener noreferrer";
      a.target = "_blank";
      a.append(icon(ExternalLink));
      anchors.append(a);
    }
    links.append(anchors);
    meta.append(links);
  }
  // Only pass the bibliographic record. Notes, highlights and attachments
  // remain private. Saved summaries are expanded locally, on request.
  const preview = resultSummary(r);
  meta.append(preview);
  if (r.summary || r.brief?.[locale()]) {
    const abstract = el("details", "libAbstract");
    const full = el("div", "libHint");
    abstract.append(el("summary", "", t("abstract")), full);
    abstract.ontoggle = () => {
      preview.hidden = abstract.open;
      if (abstract.open) attachSummary(full, r);
      else {
        clearSummaries(abstract);
        full.replaceChildren();
      }
    };
    meta.append(abstract);
  }
  const badges = el("div", "libActions");
  if (item.priority !== "normal")
    badges.append(
      el("span", "libPriority", t("priority") + " · " + t(item.priority)),
    );
  for (const id of item.folderIds)
    badges.append(auto("span", "libFolder", paths.get(id)));
  for (const value of item.tags)
    badges.append(
      button(
        value,
        () => {
          tag = value;
          limit = 25;
          render();
        },
        "libChip",
      ),
    );
  if (badges.childNodes.length) meta.append(badges);
  if (item.note) meta.append(auto("p", "libNote", item.note));
  if (r.rawReference) {
    const raw = el("details", "libAbstract");
    raw.append(
      el("summary", "", tool("raw")),
      auto("p", "libHint", r.rawReference),
    );
    meta.append(raw);
  }
  const marks = item.attachments?.reduce((s, f) => s + f.annotations.length, 0);
  const attachmentTitle = [
    tool("files"),
    item.attachments?.length,
    marks ? tool("marks") + " " + marks : "",
  ]
    .filter(Boolean)
    .join(" · ");
  actions.append(
    button(t("edit"), () => saveTo(r, true), "libLink libEdit", NotebookPen),
    button(
      attachmentTitle,
      () =>
        attachmentForm(modal(tool("files")), {
          language: locale(),
          project: project(),
          item,
          apply,
          download,
        }),
      "libLink libAttachments",
      Paperclip,
    ),
    citationButton([r]),
    button(
      t("remove"),
      () => manage("remove", item),
      "libIcon libDelete",
      Trash2,
    ),
  );
  meta.append(actions);
  c.append(cover, meta);
  return c;
}
function displayList(p) {
  const list = el("div", "libList"),
    results = el("div", "libResults"),
    count = el("strong");
  count.role = "status";
  const search = input("search", query);
  search.type = "search";
  search.maxLength = 500;
  search.required = false;
  search.placeholder = t("search");
  search.setAttribute("aria-label", t("search"));
  const tags = [...new Set(p.items.flatMap((i) => i.tags))].sort();
  if (!tags.includes(tag)) tag = "";
  const filter = select(
    "tags",
    [["", t("allTags")], ...tags.map((k) => [k, k])],
    tag,
  );
  filter.setAttribute("aria-label", t("tags"));
  const order = select(
    "sort",
    ["recent", "priority", "byTitle"].map((k) => [k, t(k)]),
    sort,
  );
  order.setAttribute("aria-label", t("sort"));
  let displayed = [];
  const paths = new Map(folderOptions(p));
  const exp = button(
    t("export"),
    () =>
      download(
        "eArchive-references.ris",
        libraryRIS(displayed.map((i) => i.record)),
        "application/x-research-info-systems",
      ),
    "libLink libExport",
    Download,
  );
  const clear = button(
    t("clear"),
    () => {
      choose(p.id);
      render();
    },
    "libLink",
    X,
  );
  const cite = citationButton(() => displayed.map((i) => i.record), true);
  function paint() {
    displayed = matches(
      p,
      fold(query).split(/\s+/).filter(Boolean),
      paths.keys(),
    );
    count.textContent = t("count") + " · " + displayed.length;
    cite.disabled = exp.disabled = !displayed.length;
    clear.hidden = !(folder || query || tag);
    results.replaceChildren(
      ...displayed.slice(0, limit).map((i) => card(i, paths)),
    );
    if (!displayed.length)
      results.append(
        group(
          "libEmpty",
          icon(BookOpen),
          el("h3", "", t(query || tag ? "noResults" : "empty")),
          el("p", "libHint", t("emptyHint")),
        ),
      );
    if (limit < displayed.length)
      results.append(
        button(
          t("more"),
          () => {
            limit += 25;
            paint();
          },
          "libMore",
        ),
      );
  }
  search.oninput = () => {
    query = search.value;
    limit = 25;
    paint();
  };
  filter.onchange = () => {
    tag = filter.value;
    limit = 25;
    paint();
  };
  order.onchange = () => {
    sort = order.value;
    limit = 25;
    paint();
  };
  list.append(
    group("libFilters", search, filter, order),
    group("libRow libStats", count, group("libActions", clear, cite, exp)),
    results,
  );
  paint();
  return list;
}
function rail(p) {
  const side = el("aside", "libRail");
  side.append(el("h3", "", t("projects")));
  for (const pr of state.projects) {
    const b = button(
      pr.name,
      () => {
        choose(pr.id);
        render();
      },
      "libChoice",
      LibraryBig,
    );
    b.setAttribute("aria-pressed", pr === p);
    b.append(el("small", "", pr.items.length));
    side.append(b);
  }
  side.append(el("h3", "", t("folders")));
  for (const [id, name] of [
    ["", t("all")],
    ["unfiled", t("unfiled")],
    ...folderOptions(p),
  ]) {
    const b = button(
      name,
      () => {
        folder = id;
        limit = 25;
        render();
      },
      "libChoice",
      id ? Folder : BookOpen,
    );
    b.setAttribute("aria-pressed", folder === id);
    side.append(b);
  }
  side.append(
    button(
      t("newFolder"),
      () => manage("createFolder"),
      "libLink libAddFolder",
      FolderPlus,
    ),
  );
  return side;
}
function titleBar(type, title) {
  return group(
    "libActions libTitleBar",
    auto(type === "Project" ? "h2" : "h3", "", title),
    button(
      t("rename"),
      () => manage("rename" + type),
      "libIcon libRename",
      Pencil,
    ),
    button(
      t("delete"),
      () => manage("delete" + type),
      "libIcon libDelete",
      Trash2,
    ),
  );
}
function render() {
  const create = () => manage("createProject");
  const tools = group(
    "libActions",
    button(t("newProject"), create, "libPrimary libCreate", Plus),
  );
  if (state.projects.length)
    tools.append(button(t("backup"), backup, "libBackup", Download));
  tools.append(button(t("restore"), restore, "libRestore", Upload));
  const heading = el("h1", "", t("title"));
  heading.prepend(icon(LibraryBig));
  const status = el("div", "libStatus");
  status.role = "status";
  panel.replaceChildren(
    group(
      "libRow libIntro",
      group("libIntroText", heading, el("p", "libHint", t("caption"))),
      tools,
    ),
    status,
  );
  const p = project();
  if (!p) {
    panel.append(
      group(
        "libEmpty libWelcome",
        icon(LibraryBig),
        el("h2", "", t("first")),
        el("p", "libHint", t("start")),
        button(t("newProject"), create, "libPrimary", Plus),
      ),
    );
  } else {
    const main = el("div", "libMain"),
      current = p.folders.find((f) => f.id === folder);
    const word = el("a", "libBtn libLink libWord");
    word.href = "./word.html?lang=" + ["ar", "en", "fr", "es", "zh"][locale()];
    word.target = "_blank";
    word.rel = "noopener noreferrer";
    word.append(
      icon(FileText),
      el("span", "", tool("word")),
      icon(ExternalLink),
    );
    main.append(
      group(
        "libRow libProject",
        titleBar("Project", p.name),
        group(
          "libActions",
          button(
            importLabels.byId[locale()],
            () => addReference(p, current, false),
            "libById",
            FileSearch,
          ),
          button(
            importLabels.pdf[locale()],
            () => addReference(p, current, true),
            "libPdf",
            FileUp,
          ),
          button(t("fromSaved"), fromSaved, "libBookmarks", Bookmark),
          button(
            t("importRIS"),
            () => importRIS(p, current),
            "libImport",
            Upload,
          ),
          button(
            batchLabels.batch[locale()],
            () => importBatch(p, current),
            "libBatch",
            Files,
          ),
        ),
        group(
          "libActions libManagement",
          button(
            tool("duplicates"),
            () =>
              duplicatesForm(modal(tool("duplicates")), {
                project: p,
                language: locale(),
                apply,
                paths: new Map(folderOptions(p)),
                backup,
              }),
            "libLink libDuplicates",
            CopyCheck,
          ),
          word,
        ),
      ),
    );
    if (current) main.append(titleBar("Folder", current.name));
    main.append(displayList(p));
    panel.append(group("libLayout", rail(p), main));
  }
  const hasFiles = state.projects.some((p) =>
    p.items.some((i) => i.attachments?.length),
  );
  panel.append(
    group(
      "libPrivacy",
      icon(HardDrive),
      el("p", "", t("local") + (hasFiles ? " " + tool("backupPdf") : "")),
    ),
  );
}
function apply(next) {
  epoch++;
  state = next;
  if (!project()) choose(state.projects[0]?.id);
  if (
    folder &&
    folder !== "unfiled" &&
    !project()?.folders.some((f) => f.id === folder)
  )
    folder = "";
  render();
}
async function reload() {
  const ticket = ++epoch;
  try {
    const next = await readLibrary();
    if (ticket === epoch) apply(next);
  } catch (err) {
    if (ticket !== epoch) return;
    state = null;
    panel.replaceChildren(
      el("p", "libError", errorMessage(err)),
      button(t("retry"), reload),
    );
  }
}
export function setupLibrary(handlers) {
  panel = document.getElementById("library");
  api = handlers;
  try {
    active = sessionStorage.getItem(activeKey) || "";
  } catch {}
  const onPage = () => {
    if (location.hash === "#library") reload();
  };
  addEventListener("hashchange", onPage);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !document.querySelector("dialog[open]")) onPage();
  });
  onPage();
}
