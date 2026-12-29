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

  function stop(action) {
    jobs.get(action)?.terminate();
    jobs.delete(action);
  }
  function resetExport() {
    stop("create");
    exported.textContent = "";
    create.disabled = false;
  }
  function invalidate() {
    stop("review");
    review.disabled = !rows.length || !file.files.length;
    save.disabled = false;
    el("reviewSave").hidden = true;
    list.replaceChildren();
    status.textContent = "";
  }
  function setProject(next, projectName) {
    rows = next;
    name = projectName || "";
    file.value = "";
    style.value = "";
    el("refreshTools").hidden = !rows.length;
    el("matchingProject").textContent = text("sourceProject") + " · " + name;
    invalidate();
  }
  function translate() {
    for (const item of document.querySelectorAll("[data-refresh]"))
      item.textContent = text(item.dataset.refresh);
    el("matchingProject").textContent = text("sourceProject") + " · " + name;
    invalidate();
  }
  function paint(result) {
    const { issues, changes, count, style, original } = result;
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
    };
    for (const change of blocked ? issues : changes) {
      const [kind, num] = change.id.split("-");
      const box = document.createElement("article");
      const heading =
        titles[kind] + (kind === "style" ? "" : " · " + (Number(num) + 1));
      box.append(block("strong", heading));
      function section(label, value) {
        const p = block("p", value);
        p.dir = "auto";
        box.append(block("small", text(label)), p);
      }
      if (blocked) section(change.reason, change.text);
      else {
        section("before", change.before);
        section("after", change.after);
      }
      list.append(box);
    }
    review.disabled = false;
    el("reviewSave").hidden = !changes.length || blocked;
    if (el("reviewSave").hidden) stop("review");
  }
  function start(action, payload) {
    const creating = action === "create";
    const message = creating ? exported : status;
    if (creating) resetExport();
    else invalidate();
    (creating ? create : review).disabled = true;
    message.textContent = t("busy");
    function failed(error) {
      if (creating) resetExport();
      else invalidate();
      message.textContent = Object.hasOwn(refreshLabels, error)
        ? text(error)
        : creating
          ? text("linkFailed")
          : t("failure");
    }
    try {
      const job = new Worker(new URL("./refresh-worker.js", import.meta.url), {
        type: "module",
      });
      jobs.set(action, job);
      job.onerror = () => {
        if (jobs.get(action) === job) failed();
      };
      job.onmessage = ({ data }) => {
        if (jobs.get(action) !== job) return;
        if (data.error) return failed(data.error);
        if (data.result) return paint(data.result);
        download(data.file, creating ? "linked" : "updated");
        stop(action);
        if (creating) resetExport();
        else {
          el("reviewSave").hidden = true;
          review.disabled = false;
        }
      };
      job.postMessage({ action, ...payload });
    } catch {
      failed();
    }
  }
  create.onclick = () => start("create", selection());
  file.onchange = style.onchange = invalidate;
  review.onclick = () =>
    start("review", { rows, style: style.value, file: file.files[0] });
  save.onclick = () => {
    const job = jobs.get("review");
    if (!job || save.disabled) return;
    save.disabled = review.disabled = true;
    job.postMessage({ action: "save" });
  };
  return { translate, setProject, resetExport };
}
