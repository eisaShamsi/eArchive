import { labels } from "./ui-locales/batch.js";
import { labels as single } from "./ui-locales/import.js";
import { messages } from "./ui-locales/library.js";
import { cleanRecord, referenceIndex } from "./library-records.js";
import {
  parseBatchIds,
  readBatchFile,
  extractBibliography,
  lookupBatch,
  nextLookups,
} from "./batch-records.js";
import "./batch-form.css";

function node(tag, cls = "", text = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}
function button(cls, text, click) {
  const el = node("button", "libBtn " + cls, text);
  el.type = "button";
  el.onclick = click;
  return el;
}
function field(text, input) {
  const el = node("label", "libField");
  el.append(node("span", "", text), input);
  return el;
}
const idText = (id) => id.kind.toUpperCase() + " " + id.value;
const perPage = 15;

export function batchForm(m, { language, project, folder, save }) {
  const t = (k) => (labels[k] || single[k] || messages[k])[language];
  m.d.classList.add("batchDialog");
  const location = node(
    "strong",
    "libRefTitle",
    [project.name, folder?.name].filter(Boolean).join(" / "),
  );
  location.dir = "auto";
  const input = node("textarea", "batchInput");
  input.autocomplete = "off";
  input.spellcheck = false;
  input.rows = 4;
  input.dir = "ltr";
  const file = node("input", "batchFile");
  file.type = "file";
  file.accept = ".txt,.csv,.pdf";
  const pages = node("div", "batchPages");
  const range = ["from", "to"].map((k) => {
    const el = node("input");
    el.type = "number";
    el.min = "1";
    el.name = k;
    return el;
  });
  pages.append(
    node("p", "libHint", t("pages")),
    field(t("from"), range[0]),
    field(t("to"), range[1]),
  );
  pages.hidden = true;
  const entry = node("form", "libForm");
  const preview = button("batchPreview libPrimary", t("preview"), () =>
    entry.requestSubmit(),
  );
  entry.append(
    field(t("paste"), input),
    field(t("file"), file),
    node("p", "libHint", t("hint")),
    pages,
    preview,
  );
  const status = node("div", "batchStatus");
  status.role = "status";
  const cancel = button("batchStop", t("stop"), () => task?.abort());
  cancel.hidden = true;
  const review = node("div", "batchReview libForm");
  review.hidden = true;
  m.body.append(location, entry, status, cancel, review);
  const actions = node("div", "batchActions");
  const lookup = button("batchLookup", t("lookupBatch"), lookupSelected);
  const submit = button("batchSave libPrimary", t("saveReady"), saveSelected);
  const reset = button("batchReset", t("reset"), () => {
    rows = [];
    list.replaceChildren();
    refresh = [];
    review.hidden = true;
    entry.hidden = false;
    m.warning.textContent = status.textContent = "";
    (file.files.length ? file : input).focus();
  });
  actions.append(lookup, submit, reset);
  const summary = node("div", "batchSummary");
  summary.role = "status";
  const all = node("input", "batchAll");
  all.type = "checkbox";
  const select = node("label", "batchCheck");
  select.append(all, t("allRIS"));
  const list = node("div", "batchList");
  const nav = node("div", "batchActions");
  const prev = button("batchPrev", t("prev"), () => move(-1));
  const next = button("batchNext", t("next"), () => move(1));
  const counter = node("span");
  nav.append(prev, counter, next);
  review.append(
    node("p", "libHint", t("privacy")),
    actions,
    summary,
    select,
    list,
    nav,
  );
  let rows = [],
    index = 0,
    task,
    refresh = [],
    saving = false;
  const existing = referenceIndex(project.items.map((i) => i.record));
  m.d.addEventListener("close", () => task?.abort(), { once: true });
  file.onchange = () => {
    pages.hidden = !/\.pdf$/i.test(file.files[0]?.name);
    input.disabled = !!file.files.length;
    range.forEach((el) => (el.value = ""));
  };
  function report(err) {
    if (
      Object.hasOwn(labels, err.message) ||
      Object.hasOwn(single, err.message)
    )
      m.warning.textContent = t(err.message);
    else m.error(err);
  }
  async function run(label, fn) {
    if (task || saving) return;
    task = new AbortController();
    const { signal } = task;
    m.warning.textContent = "";
    entry.inert = review.inert = true;
    cancel.hidden = false;
    status.textContent = t(label);
    try {
      await fn(signal, (n, total) => {
        status.textContent = t(label) + " " + n + " / " + total;
      });
    } catch (err) {
      if (!signal.aborted && m.d.open) report(err);
    } finally {
      task = undefined;
      cancel.hidden = true;
      entry.inert = review.inert = false;
      status.textContent = signal.aborted ? t("stopped") : "";
    }
  }
  entry.onsubmit = (event) => {
    event.preventDefault();
    run("reading", async (signal, progress) => {
      const f = file.files[0];
      const [from, to] = range.map((el) =>
        el.value ? el.valueAsNumber : undefined,
      );
      let parsed;
      if (!f) parsed = parseBatchIds(input.value);
      else if (/\.pdf$/i.test(f.name))
        parsed = await extractBibliography(f, { from, to, signal, progress });
      else if (/\.(txt|csv)$/i.test(f.name)) parsed = await readBatchFile(f);
      else throw Error("invalidText");
      signal.throwIfAborted();
      if (!parsed.length) throw Error("invalidText");
      rows = parsed;
      index = 0;
      // Printed text may have been segmented incorrectly. Let the researcher
      // opt into each candidate or select the complete preview explicitly.
      for (const row of rows) {
        row.chosen = !!row.id && !row.page;
        row.original = row.data;
      }
      entry.hidden = true;
      review.hidden = false;
      render();
    });
  };
  const selected = (r) => r.chosen && !r.duplicate && !r.invalid;
  const ready = () => rows.filter((r) => selected(r) && r.record);
  function pending() {
    return rows.filter((r) => selected(r) && r.id && !r.provider && !r.edited);
  }
  all.onchange = () => {
    for (const row of rows)
      row.chosen = all.checked && !row.duplicate && !row.invalid;
    sync();
  };
  function sync() {
    const seen = referenceIndex();
    let valid = 0,
      chosen = 0,
      invalid = 0,
      duplicates = 0,
      failed = 0;
    for (const r of rows) {
      if (r.invalid) {
        invalid++;
        continue;
      }
      r.record = cleanRecord(r.data);
      // Compare unresolved IDs too, without ever saving a placeholder.
      const probe =
        r.record || (r.id && cleanRecord({ ...r.data, title: "?" }));
      r.duplicate = probe && (existing.has(probe) || seen.has(probe));
      if (r.duplicate) {
        duplicates++;
        continue;
      }
      if (probe) seen.add(probe);
      valid++;
      if (r.chosen) chosen++;
      if (r.error) failed++;
    }
    all.disabled = !valid;
    all.indeterminate = chosen > 0 && chosen < valid;
    all.checked = valid > 0 && chosen === valid;
    const count = ready().length,
      waiting = pending(),
      remaining = waiting.length;
    lookup.disabled = !remaining;
    lookup.textContent =
      t("lookupBatch") + " (" + nextLookups(waiting).length + ")";
    submit.disabled = !count;
    submit.textContent = t("saveReady") + " (" + count + ")";
    summary.textContent = [
      ["count", rows.length],
      ["pending", remaining],
      ["risDuplicates", duplicates],
      ["risInvalid", invalid],
      ["failed", failed],
    ]
      .filter(([, n]) => n)
      .map(([key, n]) => t(key) + " " + n)
      .join(" · ");
    refresh.forEach((fn) => fn());
  }
  function move(offset) {
    index += offset * perPage;
    render();
    list.scrollIntoView({ block: "nearest" });
  }
  function render() {
    refresh = [];
    list.replaceChildren(...rows.slice(index, index + perPage).map(card));
    nav.hidden = rows.length <= perPage;
    prev.disabled = index === 0;
    next.disabled = index + perPage >= rows.length;
    counter.textContent =
      index +
      1 +
      "–" +
      Math.min(index + perPage, rows.length) +
      " / " +
      rows.length;
    sync();
  }
  function card(row) {
    const box = node("div", "batchRow");
    const main = node("label", "batchCheck");
    const check = node("input", "batchChoice");
    check.type = "checkbox";
    const title = node("bdi");
    const desc = node("div", "libHint");
    main.append(check, title);
    box.append(main, desc);
    if (row.invalid) {
      check.disabled = true;
      title.textContent = row.invalid;
      desc.textContent = t("risInvalid");
      return box;
    }
    check.onchange = () => {
      row.chosen = check.checked;
      sync();
    };
    const details = node("details");
    details.append(
      node("summary", "", t("edit")),
      node("p", "libHint", t("review")),
    );
    if (row.page) {
      const printed = node("bdi", "batchPrinted", row.data.rawReference);
      box.insertBefore(printed, desc);
      if (row.ids.length) {
        const choices = node("select", "batchCandidate");
        choices.add(new Option(t("none"), ""));
        row.ids.forEach((id, i) =>
          choices.add(new Option(idText(id), String(i))),
        );
        choices.value = row.id ? String(row.ids.indexOf(row.id)) : "";
        choices.onchange = () => {
          const id = row.ids[choices.value];
          row.id = id;
          row.provider = row.error = "";
          row.attempts = 0;
          row.edited = false;
          row.data = { ...row.original };
          for (const key of ["doi", "isbn", "pmid"]) delete row.data[key];
          if (id) row.data[id.kind] = id.value;
          render();
        };
        if (!row.edited) details.append(field(t("identifier"), choices));
      }
    }
    if (row.provider && row.page) {
      details.append(
        button("batchRestore", t("restore"), () => {
          row.data = { ...row.original };
          for (const key of ["doi", "isbn", "pmid"]) delete row.data[key];
          row.data[row.id.kind] = row.id.value;
          row.provider = row.error = "";
          row.attempts = 0;
          row.edited = false;
          render();
        }),
      );
    }
    for (const [key, len] of [
      ["title", 1500],
      ["author", 512],
      ["year", 32],
      ["publisher", 512],
    ]) {
      const el = node("input");
      el.name = key;
      el.maxLength = len;
      el.dir = "auto";
      el.autocomplete = "off";
      el.value = row.data[key] || "";
      el.oninput = () => {
        row.data = { ...row.data, [key]: el.value };
        delete row.data.citation;
        delete row.data.id;
        row.edited = true;
        const candidate = details.querySelector(".batchCandidate");
        if (candidate) candidate.disabled = true;
        sync();
      };
      details.append(field(t(key), el));
    }
    box.append(details);
    refresh.push(() => {
      title.textContent =
        row.data.title || (row.id ? idText(row.id) : t("required"));
      check.disabled = details.hidden = !!row.duplicate;
      check.checked = selected(row);
      desc.textContent = [
        row.page ? t("page") + " " + row.page : "",
        row.data.author,
        row.data.year,
        row.data.title && row.id ? idText(row.id) : "",
        row.provider,
        row.error && t(row.error),
        row.duplicate
          ? t("risDuplicates")
          : !row.record
            ? row.edited
              ? t("required")
              : t("pending")
            : row.provider || row.edited
              ? t("ready")
              : t("localEntry"),
      ]
        .filter(Boolean)
        .join(" · ");
    });
    return box;
  }
  async function lookupSelected() {
    await run("looking", async (signal, progress) => {
      await lookupBatch(pending(), signal, (_, n, total) => progress(n, total));
    });
    if (m.d.open) render();
  }
  async function saveSelected() {
    if (saving || task) return;
    const records = ready().map((r) => r.record);
    if (!records.length) return;
    saving = true;
    review.inert = true;
    try {
      await save(records);
    } catch (err) {
      report(err);
    } finally {
      saving = false;
      review.inert = false;
    }
  }
}
