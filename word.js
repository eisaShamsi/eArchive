import { liveLabels } from "./ui-locales/word-live.js";
import { initLive } from "./word-live-panel.js";
import { messages as citations } from "./ui-locales/citations.js";
import { messages as library } from "./ui-locales/library.js";
import { languages, messages } from "./ui-locales/word.js";
import { readLibrary } from "./library-store.js";
import { initDocumentTools } from "./refresh-panel.js";
import {
  projectsFromLibrary,
  fileProjects,
  supported,
  insertAtCursor,
  maxSelection,
} from "./word-adapter.js";

const el = (id) => document.getElementById(id);
const strings = {
  ...library,
  ...citations,
  title: library.title,
  ...messages,
  ...liveLabels,
};
const t = (key) => strings[key][languages.indexOf(el("language").value)];
const query = new URLSearchParams(location.search);
const preferred = query.get("lang");
const hostMode = query.get("office") === "1";
let host,
  hostState = hostMode ? "waiting" : "browser",
  manual = languages.includes(preferred);
let projects = [],
  rows = [],
  matches = [],
  limit = 40;
const selected = new Map();
let worker,
  revision = 0,
  timer,
  lines = [],
  inserting = false,
  loading = false;

function displayLanguage(lang) {
  el("language").value = languages.includes(lang) ? lang : "ar";
  const doc = document.documentElement;
  doc.lang = el("language").value;
  doc.dir = doc.lang === "ar" ? "rtl" : "ltr";
  el("language").setAttribute("aria-label", t("language"));
  for (const element of document.querySelectorAll("[data-label]"))
    element.textContent = t(element.dataset.label);
  documents.translate();
  live.reset();
  el("instructions").href =
    "https://github.com/eisaShamsi/eArchive/blob/main/docs/word." +
    (doc.lang === "ar" ? "ar" : "en") +
    ".md";
  el("status").textContent = "";
  showHost();
  renderResults();
  prepare();
}
function showHost() {
  documents.setHost(host);
  el("host").textContent = t(hostState);
  el("install").hidden = !!host || hostState === "waiting";
  el("insert").hidden = !host;
  updateButtons();
}
function updateButtons() {
  const oldWord =
    !!host && el("mode").value === "notes" && !supported(host.office, "1.5");
  el("compat").hidden = !oldWord;
  el("insert").disabled =
    !host || oldWord || !lines.length || inserting || loading;
  el("copy").disabled = !lines.length || loading;
  live.update(host, rows, el("insert").disabled);
}
function labelFor(row) {
  const item = row.item;
  const names = (item.author || [])
    .map((a) => a.literal || [a.given, a.family].filter(Boolean).join(" "))
    .join(", ");
  const year = item.issued?.["date-parts"]?.[0]?.[0];
  return [names, year, item.archive_location, item.DOI || item.ISBN]
    .filter(Boolean)
    .join(" · ");
}
function projectChanged() {
  rows = projects[el("project").selectedIndex]?.rows || [];
  documents.setProject(rows, projects[el("project").selectedIndex]?.name);
  live.reset(true);
  selected.clear();
  el("search").value = "";
  limit = 40;
  renderResults();
  selectionChanged();
}
async function load(file) {
  if (loading) return;
  loading = true;
  el("local").disabled = el("open").disabled = true;
  el("projectTools").hidden = true;
  el("format").hidden = true;
  projects = [];
  worker?.terminate();
  worker = undefined;
  projectChanged();
  el("status").textContent = t("busy");
  try {
    const data = file
      ? await fileProjects(file)
      : { projects: projectsFromLibrary(await readLibrary()) };
    projects = data.projects.filter((p) => p.rows.length);
    if (!projects.length) throw Error("empty");
    el("project").replaceChildren(
      ...projects.map(
        (p, i) => new Option(p.name + " (" + p.rows.length + ")", String(i)),
      ),
    );
    el("projectTools").hidden = false;
    el("status").textContent =
      data.duplicates || data.invalid
        ? t("risDuplicates") +
          " " +
          data.duplicates +
          " · " +
          t("risInvalid") +
          " " +
          data.invalid
        : "";
    projectChanged();
  } catch {
    el("status").textContent = t(file ? "badFile" : "noLocal");
  } finally {
    loading = false;
    el("local").disabled = el("open").disabled = false;
    el("file").value = "";
    updateButtons();
  }
}
function norm(s) {
  return s
    .normalize("NFKD")
    .replace(/[\p{M}ـ]/gu, "")
    .toLowerCase();
}
function renderResults() {
  const terms = norm(el("search").value).trim().split(/\s+/);
  matches = rows.filter((row) => {
    const item = row.item;
    const text = norm(
      [item.title, labelFor(row), item.URL, item.PMID].join(" "),
    );
    return terms.every((term) => text.includes(term));
  });
  const results = el("results");
  results.replaceChildren();
  for (const row of matches.slice(0, limit)) {
    const label = document.createElement("label"),
      box = document.createElement("input"),
      title = document.createElement("span"),
      sub = document.createElement("small");
    box.type = "checkbox";
    box.checked = selected.has(row);
    title.dir = sub.dir = "auto";
    title.textContent = row.item.title;
    sub.textContent = labelFor(row);
    title.append(sub);
    label.append(box, title);
    box.onchange = () => {
      if (!box.checked) selected.delete(row);
      else if (selected.size >= maxSelection) {
        box.checked = false;
        el("status").textContent = t("limit");
        return;
      } else selected.set(row, { label: "page", value: "" });
      selectionChanged();
    };
    results.append(label);
  }
  el("more").hidden = matches.length <= limit;
  el("all").disabled = !matches.length;
  count();
}
function count() {
  el("count").textContent =
    t("count") +
    " " +
    matches.length +
    " · " +
    t("selected") +
    " " +
    selected.size +
    " / " +
    maxSelection;
  el("clear").disabled = !selected.size;
}
function selectionChanged() {
  count();
  const active = el("active"),
    previous = active.value;
  active.replaceChildren(
    ...Array.from(
      selected.keys(),
      ({ item }) => new Option(item.title, item.id),
    ),
  );
  if (Array.from(active.options).some((o) => o.value === previous))
    active.value = previous;
  el("format").hidden = !selected.size;
  pick();
}
function activeMark() {
  return Array.from(selected.values())[el("active").selectedIndex];
}
function pick() {
  const mark = activeMark();
  el("label").value = mark?.label || "page";
  el("location").value = mark?.value || "";
  prepare();
}
function showPreview(result) {
  const bib = el("mode").value === "bibliography";
  lines = bib
    ? result.bibliographyRich
    : [result.entries[el("active").selectedIndex].rich];
  const preview = el("preview");
  preview.replaceChildren();
  for (const line of lines) {
    const p = document.createElement("p");
    p.dir = "auto";
    for (const run of line) {
      const part = document.createElement("span");
      part.textContent = run.text;
      if (run.italic) part.style.fontStyle = "italic";
      if (run.bold) part.style.fontWeight = "bold";
      p.append(part);
    }
    preview.append(p);
  }
  updateButtons();
}
function failure() {
  worker?.terminate();
  worker = undefined;
  lines = [];
  el("preview").textContent = t("failure");
  updateButtons();
}
function prepare() {
  documents.resetExport();
  const id = ++revision;
  clearTimeout(timer);
  lines = [];
  el("preview").replaceChildren();
  el("feedback").textContent = "";
  updateButtons();
  if (!selected.size) return;
  const mode = el("mode").value;
  const style = mode === "notes" ? "notes" : el("style").value;
  el("styleRow").hidden = mode === "notes";
  el("noteStyle").hidden = mode !== "notes";
  el("numbering").hidden = !["vancouver", "ieee"].includes(style);
  el("single").hidden = mode === "bibliography";
  el("preview").textContent = t("busy");
  timer = setTimeout(() => {
    try {
      if (!worker) {
        worker = new Worker(new URL("./citation-worker.js", import.meta.url), {
          type: "module",
        });
        worker.onerror = failure;
        worker.onmessage = ({ data }) => {
          if (data.id !== revision) return;
          if (data.error) failure();
          else showPreview(data.result);
        };
      }
      worker.postMessage({
        id,
        rows: Array.from(selected.keys()),
        marks: Array.from(selected.values()),
        style,
        lang: el("language").value,
      });
    } catch {
      failure();
    }
  }, 160);
}
el("language").onchange = () => {
  manual = true;
  displayLanguage(el("language").value);
};
el("open").onclick = () => el("file").click();
el("file").onchange = () => {
  const file = el("file").files[0];
  if (file) load(file);
};
el("local").onclick = () => load();
el("project").onchange = projectChanged;
el("search").oninput = () => {
  limit = 40;
  renderResults();
};
el("more").onclick = () => {
  limit += 40;
  renderResults();
};
el("all").onclick = () => {
  if (new Set([...selected.keys(), ...matches]).size > maxSelection) {
    el("status").textContent = t("limit");
    return;
  }
  for (const row of matches)
    if (!selected.has(row)) selected.set(row, { label: "page", value: "" });
  renderResults();
  selectionChanged();
};
el("clear").onclick = () => {
  selected.clear();
  renderResults();
  selectionChanged();
};
el("active").onchange = pick;
el("mode").onchange = el("style").onchange = prepare;
el("label").onchange = el("location").oninput = () => {
  const mark = activeMark();
  if (!mark) return;
  mark.label = el("label").value;
  mark.value = el("location").value;
  prepare();
};
el("copy").onclick = async () => {
  if (!lines.length) return;
  try {
    await navigator.clipboard.writeText(
      lines.map((line) => line.map((run) => run.text).join("")).join("\n"),
    );
    el("feedback").textContent = t("copied");
  } catch {
    el("feedback").textContent = t("copyError");
  }
};
el("insert").onclick = async () => {
  if (!host || el("insert").disabled) return;
  inserting = true;
  updateButtons();
  el("feedback").textContent = t("busy");
  live.reset();
  documents.invalidateCurrent();
  try {
    await insertAtCursor(host, el("mode").value, lines);
    el("feedback").textContent = t("inserted");
  } catch {
    el("feedback").textContent = t("failed");
  } finally {
    inserting = false;
    updateButtons();
  }
};

let saved;
try {
  saved = localStorage.getItem("ear-ui-language");
} catch {
  /* Word may block storage. */
}
const documents = initDocumentTools({
  t,
  selection: () => ({
    rows: Array.from(selected.keys()),
    marks: Array.from(selected.values()),
    style: el("style").value,
    lang: el("language").value,
  }),
});
const live = initLive({
  t,
  documents,
  selection: () => ({
    rows: Array.from(selected.keys()),
    marks: Array.from(selected.values(), (mark) => ({ ...mark })),
    mode: el("mode").value,
    style: el("style").value,
    index: el("active").selectedIndex,
    lang: el("language").value,
    lines,
  }),
});
displayLanguage(manual ? preferred : saved);
if (hostMode) {
  const timeout = setTimeout(() => {
    hostState = "unavailable";
    showHost();
  }, 10000);
  Promise.resolve(window.wordReady)
    .then((info) => {
      clearTimeout(timeout);
      const office = window.Office;
      if (info?.host === "Word" && window.Word?.run && supported(office)) {
        host = { office, word: window.Word };
        hostState = "ready";
        const lang = office.context.displayLanguage
          ?.split("-")[0]
          .toLowerCase();
        if (!manual && languages.includes(lang)) displayLanguage(lang);
      } else hostState = "unavailable";
      showHost();
    })
    .catch(() => {
      clearTimeout(timeout);
      hostState = "unavailable";
      showHost();
    });
}
