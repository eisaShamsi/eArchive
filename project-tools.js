import { projectLabels } from "./ui-locales/projects.js";
import { messages } from "./ui-locales/library.js";
import { labels as importLabels } from "./ui-locales/import.js";
import { extractPdfReference } from "./pdf-import.js";
import { duplicatePairs, mergedItem } from "./library-duplicates.js";
import { readAttachment, mutateLibrary } from "./library-store.js";
import "./project-tools.css";

function node(tag, cls, text) {
  const n = document.createElement(tag);
  n.className = cls || "";
  if (text !== undefined) {
    n.textContent = text;
    n.dir = "auto";
  }
  return n;
}
function group(cls, ...children) {
  const box = node("div", cls);
  box.append(...children);
  return box;
}
function context(m, language) {
  const t = (k) =>
    (projectLabels[k] ?? messages[k] ?? importLabels[k])[language];
  const error = (err) => {
    const label = projectLabels[err.message] || importLabels[err.message];
    if (Array.isArray(label)) {
      m.warning.textContent = label[language];
      m.warning.scrollIntoView({ block: "nearest" });
    } else m.error(err);
  };
  function button(k, cls, act) {
    const b = node("button", "libBtn " + cls, t(k));
    b.type = "button";
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      m.warning.textContent = "";
      try {
        await act();
      } catch (err) {
        error(err);
      } finally {
        b.disabled = false;
      }
    };
    return b;
  }
  m.d.classList.add("projectTools");
  return { t, error, button };
}

export function attachmentForm(
  m,
  { language, project, item, apply, download },
) {
  const { t, button, error } = context(m, language);
  const controller = new AbortController();
  m.d.addEventListener("close", () => controller.abort(), { once: true });
  const list = node("div", "libFields");
  const status = node("small", "libHint");
  status.role = "status";
  const picker = node("input", "attFile");
  picker.type = "file";
  picker.accept = "application/pdf,.pdf";
  const label = node("label", "libField");
  label.append(node("span", "", t("choose")), picker);
  const attach = button("attach", "attAdd libPrimary", async () => {
    const file = picker.files[0];
    if (!file) return;
    picker.disabled = true;
    status.textContent = t("reading");
    try {
      const { fileKey } = await extractPdfReference(file, {
        signal: controller.signal,
      });
      if (!m.d.open) return;
      await commit({ type: "attach", hash: fileKey, file });
      picker.value = "";
      status.textContent = t("saved");
    } catch (err) {
      status.textContent = "";
      if (m.d.open) error(err);
    } finally {
      picker.disabled = false;
    }
  });
  const form = group("libForm attPicker", label, attach);
  m.body.append(
    node("strong", "libRefTitle", item.record.title),
    node("p", "libHint", t("backupPdf")),
    form,
    status,
    list,
  );
  async function commit(action) {
    const { state } = await mutateLibrary({
      ...action,
      projectId: project.id,
      itemId: item.id,
    });
    item = state.projects
      .find((p) => p.id === project.id)
      .items.find((i) => i.id === item.id);
    apply(state);
    paint();
  }
  function row(file) {
    const { hash, name, annotations } = file;
    const box = node("div", "attItem");
    const desc = node(
      "div",
      "libHint",
      (file.size / 1048576).toFixed(2) +
        " MiB · " +
        t("marks") +
        " " +
        annotations.length,
    );
    const actions = group("libActions");
    box.append(node("strong", "", name), desc);
    if (file.available) {
      actions.append(
        button("read", "attOpen libPrimary", async () => {
          const [blob, { openAnnotations }] = await Promise.all([
            readAttachment(hash),
            import("./annotation-reader.js"),
          ]);
          if (!m.d.open) return;
          let expected = annotations;
          await openAnnotations({
            file: blob,
            record: item.record,
            language,
            annotations,
            async save(next) {
              await commit({
                type: "annotate",
                hash,
                expected,
                annotations: next,
              });
              expected = next;
            },
          });
        }),
        button("download", "attDownload", async () =>
          download(name, await readAttachment(hash), "application/pdf"),
        ),
      );
    } else box.append(node("p", "libHint", t("reattach")));
    if (annotations.length) {
      const quotes = node("details", "libAbstract");
      quotes.append(node("summary", "", t("quote")));
      for (const a of annotations)
        quotes.append(
          node(
            "p",
            "libNote",
            [t("page") + " " + a.page, a.quote, a.comment]
              .filter(Boolean)
              .join("\n"),
          ),
        );
      box.append(quotes);
    }
    const ask = group(
      "attConfirm",
      node("p", "", t("detachAsk")),
      group(
        "libActions",
        button("detach", "attConfirmDelete libDanger", () =>
          commit({ type: "detach", hash, expected: annotations }),
        ),
        button("cancel", "", () => {
          ask.hidden = true;
          actions.hidden = false;
        }),
      ),
    );
    ask.hidden = true;
    actions.append(
      button("detach", "attRemove libLink", () => {
        ask.hidden = false;
        actions.hidden = true;
      }),
    );
    box.append(actions, ask);
    return box;
  }
  function paint() {
    list.replaceChildren(...(item.attachments || []).map(row));
  }
  picker.onchange = () => {
    status.textContent = m.warning.textContent = "";
  };
  paint();
}

export function duplicatesForm(m, { project, language, apply, paths, backup }) {
  const { t, button } = context(m, language);
  const pairs = duplicatePairs(project.items);
  if (!pairs.length) {
    m.body.append(node("p", "libHint", t("noDuplicates")));
    return;
  }
  m.d.classList.add("libCompare");
  const choose = node("select", "pairSelect");
  choose.setAttribute("aria-label", t("pair"));
  const reason = (x) => (x === "metadata" ? t(x) : x);
  for (const [i, { a, reason: r }] of pairs.entries())
    choose.add(
      new Option(i + 1 + " · " + reason(r) + " · " + a.record.title, i),
    );
  const cards = group("mergeRecords"),
    preview = group("mergePreview");
  const accept = node("input", "mergeCheck");
  accept.type = "checkbox";
  const confirm = node("label", "checkProject");
  confirm.append(accept, node("span", "", t("confirm")));
  const submit = button("merge", "mergeSubmit libPrimary", async () => {
    if (!accept.checked) return;
    const { a, b } = pairs[choose.value];
    const { state } = await mutateLibrary({
      type: "merge",
      projectId: project.id,
      primary: preferA ? a : b,
      secondary: preferA ? b : a,
    });
    m.close();
    apply(state);
    document.querySelector("#library .libStatus").textContent = t("merged");
  });
  const title = node(
    "strong",
    "libRefTitle",
    project.name + " · " + t("pair") + " (" + pairs.length + ")",
  );
  m.body.append(
    title,
    node("p", "libHint", t("mergeHint")),
    choose,
    cards,
    preview,
    confirm,
    group(
      "libActions libFoot",
      submit,
      button("backup", "mergeBackup", backup),
      button("cancel", "", m.close),
    ),
  );
  let preferA = true;
  function describe(n, item) {
    const r = item.record;
    const details = [
      r.author,
      r.year,
      r.publisher,
      r.edition,
      r.containerTitle,
      r.publicationVolume,
      r.issueNumber,
      r.firstPage,
      r.lastPage,
      r.language,
      r.source,
      r.reference,
      r.page,
      r.folio,
      r.locator,
    ].filter(Boolean);
    n.append(
      node("strong", "", r.title),
      node("span", "libHint", details.join(" · ")),
    );
    for (const key of ["isbn", "doi", "pmid"])
      if (r[key]) n.append(node("small", "", key.toUpperCase() + " " + r[key]));
    if (r.url) n.append(node("small", "libHint", r.url));
    if (item.tags.length)
      n.append(node("small", "", item.tags.map((v) => "#" + v).join(" ")));
    if (item.folderIds.length)
      n.append(
        node("small", "", item.folderIds.map((f) => paths.get(f)).join(" · ")),
      );
    if (item.note) n.append(node("div", "libNote", item.note));
    if (item.attachments?.length)
      n.append(
        node(
          "small",
          "",
          t("files") +
            " · " +
            item.attachments
              .map((f) => f.name + " (" + f.annotations.length + ")")
              .join(" · "),
        ),
      );
  }
  function paint() {
    const { a, b } = pairs[choose.value];
    accept.checked = false;
    submit.disabled = true;
    preview.replaceChildren(node("b", "", t("preview")));
    try {
      const item = mergedItem(preferA ? a : b, preferA ? b : a);
      describe(preview, item);
      accept.disabled = false;
    } catch (e) {
      preview.append(
        node(
          "p",
          "libError",
          t(e.message === "mergeLimit" ? "mergeLimit" : "conflict"),
        ),
      );
      accept.disabled = true;
    }
  }
  function reset() {
    const { a, b } = pairs[choose.value];
    preferA = true;
    cards.replaceChildren(
      ...[a, b].map((item, i) => {
        const label = node("label", "mergeOption");
        const radio = node("input");
        radio.type = "radio";
        radio.name = "primary";
        radio.checked = i === 0;
        radio.onchange = () => {
          preferA = i === 0;
          paint();
        };
        label.append(
          group("checkProject", radio, node("span", "", t("prefer"))),
        );
        describe(label, item);
        return label;
      }),
    );
    paint();
  }
  accept.onchange = () => {
    submit.disabled = !accept.checked;
  };
  choose.onchange = reset;
  reset();
}
