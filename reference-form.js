import { labels } from "./ui-locales/import.js";
import { projectLabels } from "./ui-locales/projects.js";
import { messages } from "./ui-locales/library.js";
import { parseIdentifier, resolveIdentifier } from "./identifier-import.js";
import { cleanRecord, referenceIndex } from "./library-records.js";
import { extractPdfReference } from "./pdf-import.js";
import "./reference-form.css";

const kinds = [
  "book",
  "journal",
  "chapter",
  "report",
  "thesis",
  "datasets",
  "research",
];
const node = (tag, cls = "", text = "") => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
};
function action(text, fn, cls = "") {
  const b = node("button", "libBtn " + cls, text);
  b.type = "button";
  b.onclick = fn;
  return b;
}
const idText = (id) => id.kind.toUpperCase() + " " + id.value;
function group(cls, ...children) {
  const box = node("div", cls);
  box.append(...children);
  return box;
}

export function referenceForm(m, { language, pdf, project, folder, save }) {
  const t = (k) => labels[k][language];
  const existing = referenceIndex(project.items.map((i) => i.record));
  const field = (name, control) => {
    const label = node("label", "libField");
    control.name = name;
    label.append(node("span", "", t(name)), control);
    return label;
  };
  const fail = (err) => {
    if (Object.hasOwn(labels, err.message)) {
      m.warning.textContent = t(err.message);
      m.warning.scrollIntoView({ block: "nearest" });
    } else m.error(err);
  };
  m.d.classList.add("refImport");
  const status = node("div", "refStatus");
  status.role = "status";
  const location = node(
    "strong",
    "libRefTitle",
    [project.name, folder?.name].filter(Boolean).join(" / "),
  );
  location.dir = "auto";
  const entry = node("form", "libForm");
  const extra = node("div", "refExtra");
  const review = node("div");
  m.body.append(location, entry, status, extra, review);
  let pdfData,
    sourceId,
    task,
    localForm,
    busy = false;
  const stop = () => {
    task?.abort();
    task = undefined;
  };
  m.d.addEventListener("close", stop, { once: true });
  const clear = () => {
    stop();
    busy = false;
    review.inert = false;
    review.replaceChildren();
    m.warning.textContent = status.textContent = "";
  };
  const run = async (label, load, apply) => {
    stop();
    const current = (task = new AbortController());
    const live = () => m.d.open && task === current;
    status.textContent = t(label);
    m.warning.textContent = "";
    busy = true;
    review.inert = true;
    try {
      const result = await load(current.signal);
      if (live()) apply(result);
    } catch (err) {
      if (live()) fail(err);
    } finally {
      if (live()) {
        busy = false;
        review.inert = false;
        status.textContent = "";
      }
    }
  };

  function preview(base, provider, isLocal = false, isCited = false) {
    const form = node("form", "libForm refReview");
    const origin = node("div", "refOrigin");
    const ids = ["doi", "isbn", "pmid"]
      .filter((k) => base[k])
      .map((k) => k.toUpperCase() + " " + base[k]);
    const caption = node(
      "strong",
      "",
      (isCited ? t("citedWork") : t("origin")) + " · ",
    );
    const source = node("bdi", "", provider);
    caption.append(source);
    origin.append(caption);
    if (ids.length) origin.append(node("bdi", "refIds", ids.join(" · ")));
    if (base.url) {
      const a = node("a", "libLink", messages.source[language] + " ↗");
      a.href = base.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      origin.append(a);
    }
    if (pdf && !isLocal)
      origin.append(action(t("restore"), restoreLocal, "libLink"));
    if (isLocal && !pdfData.hasText)
      origin.append(node("p", "libHint", t("noText")));
    const controls = {};
    const textField = (k, max = 512) => {
      const el = (controls[k] = node("input"));
      el.maxLength = max;
      el.dir = "auto";
      el.value = base[k] || "";
      el.autocomplete = "off";
      if (k === "title") el.required = true;
      return field(k, el);
    };
    const format = (controls.format = node("select"));
    for (const k of kinds) format.add(new Option(t(k), k));
    format.value = kinds.includes(base.format) ? base.format : "research";
    const details = node("details", "libAbstract");
    const columns = group(
      "refPair",
      textField("publicationVolume", 48),
      textField("issueNumber", 48),
      textField("firstPage", 48),
      textField("lastPage", 48),
    );
    details.append(
      node("summary", "", t("more")),
      group(
        "libFields",
        textField("edition", 120),
        textField("containerTitle"),
        columns,
      ),
    );
    const change = () => {
      const serial = ["journal", "chapter"].includes(format.value);
      columns.hidden = controls.containerTitle.parentElement.hidden = !serial;
      controls.edition.parentElement.hidden = !["book", "chapter"].includes(
        format.value,
      );
      details.hidden = !serial && format.value !== "book";
    };
    format.onchange = change;
    change();
    const submit = node("button", "libBtn libPrimary refSave", t("save"));
    submit.type = "submit";
    const duplicate = node("div", "libHint");
    duplicate.role = "status";
    form.append(
      origin,
      textField("title", 1500),
      textField("author"),
      group("refPair", field("format", format), textField("year", 32)),
      textField("publisher"),
      details,
      node("p", "libHint", t("review")),
      duplicate,
      group(
        "libActions libFoot",
        submit,
        action(messages.cancel[language], m.close),
      ),
    );
    const keep = node("input", "refKeep");
    keep.type = "checkbox";
    if (pdf && !isCited) {
      const label = node("label", "checkProject");
      label.append(keep, node("span", "", projectLabels.keep[language]));
      form.insertBefore(label, duplicate);
    }
    const collect = () => {
      const data = { ...base };
      for (const [key, el] of Object.entries(controls))
        data[key] = el.value.trim();
      if (data.author !== base.author || data.title !== base.title) {
        // A corrected name must not be hidden by the catalogue's preferred spelling.
        delete data.citation;
        delete data.id;
        delete data.brief;
      }
      return cleanRecord(data);
    };
    function validate() {
      const record = collect();
      const exists = record && existing.has(record);
      duplicate.textContent = exists ? t("alreadySaved") : "";
      submit.disabled = !!exists;
    }
    form.oninput = validate;
    validate();
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (busy || submit.disabled) return;
      const record = collect();
      if (!record) return fail(Error("required"));
      submit.disabled = true;
      try {
        await save(record, keep.checked ? input.files[0] : undefined);
      } catch (err) {
        fail(err);
        submit.disabled = false;
      }
    };
    if (isLocal) localForm = form;
    review.replaceChildren(form);
  }
  function lookup(id, own = false) {
    if (!id) return fail(Error("invalid"));
    // A failed lookup must not leave a previous reference ready to save.
    if (pdf)
      review.replaceChildren(action(t("restore"), restoreLocal, "libLink"));
    run(
      "looking",
      (signal) => resolveIdentifier(id, { signal }),
      ({ record, provider }) => {
        if (own) record = { ...record, fileKey: pdfData.fileKey };
        preview(record, provider, false, pdf && !own);
      },
    );
  }
  function restoreLocal() {
    clear();
    review.replaceChildren(localForm);
  }
  function showLocal() {
    clear();
    const { title, author, publisher, year, fileKey } = pdfData;
    const chosen = pdfData.identifiers[sourceId?.value];
    const local = {
      title,
      author,
      publisher,
      year,
      fileKey,
      format:
        chosen?.kind === "isbn"
          ? "book"
          : chosen?.kind === "pmid"
            ? "journal"
            : "research",
    };
    if (chosen) local[chosen.kind] = chosen.value;
    preview(local, t("localData"), true);
  }
  function fileResult(data) {
    pdfData = data;
    sourceId = null;
    if (data.identifiers.length) {
      sourceId = node("select");
      sourceId.dir = "ltr";
      data.identifiers.forEach((id, i) =>
        sourceId.add(new Option(idText(id), i)),
      );
      sourceId.add(new Option(t("none"), ""));
      if (data.identifiers.length > 1) sourceId.value = "";
      const find = action(
        t("lookup"),
        () => lookup(data.identifiers[sourceId.value], true),
        "lookup",
      );
      find.disabled = !sourceId.value;
      sourceId.onchange = () => {
        find.disabled = !sourceId.value;
        showLocal();
      };
      extra.append(group("refRow", field("fileIds", sourceId), find));
    }
    if (data.citedIdentifiers.length) {
      const refs = node("details", "libAbstract refCited");
      const selected = node("select");
      selected.dir = "ltr";
      selected.setAttribute("aria-label", t("cited"));
      data.citedIdentifiers.forEach((id, i) =>
        selected.add(
          new Option(idText(id) + " · " + t("page") + " " + id.page, i),
        ),
      );
      refs.append(
        node("summary", "", t("cited") + " · " + selected.length),
        node("p", "libHint", t("citedHint")),
        group(
          "refRow",
          selected,
          action(
            t("lookup"),
            () => lookup(data.citedIdentifiers[selected.value]),
            "lookup",
          ),
        ),
      );
      selected.onchange = restoreLocal;
      extra.append(refs);
    }
    showLocal();
  }
  const input = node("input");
  input.autocomplete = "off";
  if (pdf) {
    input.type = "file";
    input.accept = ".pdf,application/pdf";
    input.onchange = () => {
      clear();
      extra.replaceChildren();
      pdfData = localForm = null;
      const file = input.files[0];
      if (file)
        run(
          "reading",
          (signal) => extractPdfReference(file, { signal }),
          fileResult,
        );
    };
    entry.append(field("choose", input), node("p", "libHint", t("local")));
    entry.onsubmit = (e) => e.preventDefault();
  } else {
    input.dir = "ltr";
    input.placeholder = "DOI / ISBN / PMID";
    input.maxLength = 2048;
    input.required = true;
    const find = node("button", "libBtn libPrimary lookup", t("lookup"));
    find.type = "submit";
    entry.append(group("refRow", field("identifier", input), find));
    input.oninput = clear;
    entry.onsubmit = (e) => {
      e.preventDefault();
      clear();
      lookup(parseIdentifier(input.value));
    };
  }
  input.focus();
}
