import { textDirection } from "./word-direction.js";
import {
  canReadDocument,
  canOpenCopy,
  readDocument,
  openCopy,
} from "./word-snapshot.js";
import { locatorEditor } from "./review-locators.js";
import { names, languages } from "./citation-sheet.js";
import { refreshLabels } from "./ui-locales/refresh.js";

const el = (id) => document.getElementById(id);
const text = (key) =>
  refreshLabels[key][languages.indexOf(document.documentElement.lang)];
function block(tag, content) {
  const elem = document.createElement(tag);
  elem.textContent = content;
  return elem;
}
function download(bytes, name) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
  );
  a.href = url;
  a.download = "eArchive-" + name + ".docx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function initDocumentTools({ t, selection }) {
  const review = el("reviewDoc"),
    save = el("saveDoc"),
    create = el("makeLinked");
  const status = el("reviewStatus"),
    list = el("reviewList"),
    exported = el("exportStatus");
  const file = el("manuscript"),
    style = el("updateStyle");
  const jobs = new Map();
  let rows = [],
    name = "";
  for (const [value, label] of Object.entries(names))
    style.add(new Option(label, value));

  const source = el("documentSource"),
    open = el("openCopy");
  const active = () => source.value === "word";
  let host, snapshot, reading;
  const editor = locatorEditor({
    el,
    t,
    text,
    onChange: () => {
      invalidate();
      status.textContent = text("reviewAgain");
    },
  });

  function stop(action) {
    if (action === "review") {
      reading?.abort();
      reading = undefined;
    }
    jobs.get(action)?.terminate();
    jobs.delete(action);
  }
  function resetExport() {
    stop("create");
    exported.textContent = "";
    create.disabled = false;
  }
  function setBusy(busy) {
    review.disabled =
      busy ||
      !rows.length ||
      !(active() ? canReadDocument(host) : file.files.length);
    save.disabled = open.disabled = busy;
    el("reviewList").setAttribute("aria-busy", String(busy));
  }
  function invalidate() {
    stop("review");
    setBusy(false);
    el("reviewSave").hidden = true;
    list.replaceChildren();
    status.textContent = "";
  }
  function newDocument() {
    snapshot = undefined;
    editor.clear();
    invalidate();
    el("fileRow").hidden = active();
    el("wordHint").hidden = !active();
    open.hidden = !active() || !canOpenCopy(host);
    save.classList.toggle("primary", open.hidden);
  }
  function setProject(next, projectName) {
    rows = next;
    name = projectName || "";
    file.value = "";
    style.value = "";
    el("refreshTools").hidden = !rows.length;
    el("matchingProject").textContent = text("sourceProject") + " · " + name;
    newDocument();
  }
  function setHost(next) {
    if (host === next) return;
    host = next;
    el("sourceRow").hidden = !canReadDocument(host);
    source.value = "file";
    newDocument();
  }
  function invalidateCurrent() {
    if (active()) {
      newDocument();
      status.textContent = text("reviewAgain");
    }
  }
  function translate() {
    for (const item of document.querySelectorAll("[data-refresh]"))
      item.textContent = text(item.dataset.refresh);
    el("matchingProject").textContent = text("sourceProject") + " · " + name;
    editor.select();
    invalidate();
  }
  function paint(result) {
    const { issues, changes, count, style, original } = result;
    editor.show(result.locators);
    const summary = [text("refs") + " " + count, names[original]];
    if (style !== original) summary.push(names[style]);
    const blocked = !!issues.length;
    summary.push(
      blocked
        ? text("blocked")
        : changes.length
          ? text("changes") + " " + changes.length
          : text("unchanged"),
    );
    status.textContent = summary.join(" · ");
    const titles = {
      title: text("titleField"),
      inline: t("inline"),
      note: t("notes"),
      bib: t("bibliography"),
      style: t("style"),
      locator: t("locator"),
    };
    for (const change of blocked ? issues : changes) {
      const [kind, num] = change.id.split("-");
      const box = document.createElement("article");
      const heading =
        titles[kind] + (kind === "style" ? "" : " · " + (Number(num) + 1));
      box.append(block("strong", heading));
      function section(label, value) {
        const p = block("p", value);
        p.dir = textDirection(p.textContent, document.documentElement.lang);
        box.append(block("small", text(label)), p);
      }
      if (blocked) section(change.reason, change.text);
      else {
        const display = (label, value) =>
          label ? t(label) + " · " + (value || "—") : value;
        section("before", display(change.beforeLabel, change.before));
        section("after", display(change.afterLabel, change.after));
      }
      list.append(box);
    }
    setBusy(false);
    el("reviewSave").hidden = !changes.length || blocked;
    if (el("reviewSave").hidden) stop("review");
  }

  function start(action, payload) {
    const creating = action === "create";
    const message = creating ? exported : status;
    if (creating) {
      resetExport();
      create.disabled = true;
    } else {
      invalidate();
      setBusy(true);
    }
    message.textContent = t("busy");
    let job;
    const current = () => jobs.get(action) === job;
    function failed(error) {
      if (!current()) return;
      if (creating) resetExport();
      else if (error === "stale") newDocument();
      else invalidate();
      message.textContent = Object.hasOwn(refreshLabels, error)
        ? text(error)
        : creating
          ? text("linkFailed")
          : t("failure");
    }
    try {
      job = new Worker(new URL("./refresh-worker.js", import.meta.url), {
        type: "module",
      });
      jobs.set(action, job);
      job.onerror = () => failed();
      job.onmessage = async ({ data }) => {
        if (!current()) return;
        if (data.error) return failed(data.error);
        if (data.result) {
          // Bind any edits to the snapshot that actually produced the
          // visible list, never to an unverified or cancelled request.
          if (payload.active)
            snapshot = data.result.issues.length ? undefined : payload.file;
          return paint(data.result);
        }
        try {
          if (creating) {
            download(data.file, "linked");
            resetExport();
            return;
          }
          if (job.openInWord) await openCopy(host, data.file, reading?.signal);
          else download(data.file, "updated");
          if (!current()) return;
          stop(action);
          el("reviewSave").hidden = true;
          setBusy(false);
          if (job.openInWord) status.textContent = text("opened");
        } catch {
          failed(job.openInWord ? "openFailed" : undefined);
        }
      };
      job.postMessage({ action, ...payload });
    } catch {
      failed();
    }
  }

  async function readCurrent() {
    reading = new AbortController();
    const { signal } = reading;
    try {
      const data = await readDocument(host, signal);
      if (!signal.aborted) return data;
    } catch (error) {
      if (signal.aborted) return;
      invalidate();
      status.textContent = text(
        error.message === "tooLarge" ? "tooLarge" : "readFailed",
      );
    }
  }
  async function preview() {
    if (review.disabled || !editor.valid()) return;
    invalidate();
    const marks = editor.edits();
    const previous = active() && marks ? snapshot : undefined;
    let doc = file.files[0];
    if (active()) {
      setBusy(true);
      status.textContent = t("busy");
      doc = await readCurrent();
      if (!doc) return;
      if (!marks) editor.clear();
    }
    start("review", {
      rows,
      style: style.value,
      file: doc,
      marks,
      previous,
      active: active(),
    });
  }
  async function saveReview(inWord) {
    const job = jobs.get("review");
    if (!job || save.disabled || el("reviewSave").hidden) return;
    setBusy(true);
    const current = active() ? await readCurrent() : undefined;
    if (jobs.get("review") !== job || (active() && !current)) return;
    job.openInWord = inWord;
    job.postMessage({ action: "save", current });
  }
  create.onclick = () => start("create", selection());
  source.onchange = file.onchange = newDocument;
  style.onchange = invalidate;
  review.onclick = preview;
  save.onclick = () => saveReview(false);
  open.onclick = () => saveReview(true);
  return { translate, setProject, resetExport, setHost, invalidateCurrent };
}
