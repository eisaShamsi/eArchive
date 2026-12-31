import { citationLine } from "./citation-line.js";
import { languages, names, processor } from "./citation-sheet.js";
import { refreshLabels } from "./ui-locales/refresh.js";
import { liveLabels } from "./ui-locales/word-live.js";
import { locatorEditor } from "./review-locators.js";
import { planLinks } from "./word-live-plan.js";
import {
  canLink,
  isWordWeb,
  insertLive,
  locateLive,
  readLive,
  applyLive,
  relinkBibliography,
  forgetMissing,
} from "./word-live.js";

const el = (id) => document.getElementById(id);
const text = (key) =>
  refreshLabels[key][languages.indexOf(document.documentElement.lang)];
function node(type, value) {
  const n = document.createElement(type);
  n.textContent = value;
  return n;
}
export function initLive({ t, documents, selection }) {
  const insert = el("insertLive"),
    status = el("liveStatus"),
    list = el("liveList"),
    style = el("liveStyle"),
    combine = el("combine"),
    review = el("liveReview"),
    apply = el("liveApply"),
    relink = el("liveRelink"),
    forget = el("liveForget");
  for (const [value, label] of Object.entries(names))
    style.add(new Option(label, value));
  let host,
    rows,
    plan,
    anchors,
    orphans,
    busy = false,
    revision = 0;
  // Reuse the file editor, keeping its pending edits entirely independent.
  const controls = el("locatorEditor").cloneNode(true);
  for (const n of [controls, ...controls.querySelectorAll("[id]")])
    n.id = "live-" + n.id;
  el("liveMarks").append(controls);
  const editor = locatorEditor({
    el: (key) => el(key === "label" ? key : "live-" + key),
    t,
    text,
    onChange: invalidate,
  });

  function clear() {
    revision++;
    plan = orphans = undefined;
    el("liveSave").hidden = relink.hidden = forget.hidden = true;
    status.textContent = "";
    list.replaceChildren();
  }
  function invalidate() {
    clear();
    status.textContent = text("reviewAgain");
  }
  function reset(project = false) {
    clear();
    anchors = undefined;
    editor.clear();
    if (project) {
      style.value = "";
      combine.checked = false;
    }
  }
  function update(next, project, disabled) {
    host = next;
    rows = project;
    const enabled = canLink(host);
    el("live").hidden = !enabled || !rows.length;
    insert.hidden = !enabled;
    insert.disabled = disabled || !enabled;
    el("insert").classList.toggle("primary", !enabled);
    el("insert").textContent = t(enabled ? "plainInsert" : "insert");
    el("limits").hidden = enabled;
    el("linkHint").hidden = !host;
    el("linkHint").textContent = t(enabled ? "linkHint" : "liveUnsupported");
    if (enabled && isWordWeb(host))
      el("linkHint").append(" ", t("webLinkHint"));
    if (enabled && typeof __EARCHIVE_BUILD__ !== "undefined") {
      const { version, build } = __EARCHIVE_BUILD__;
      const label = node("bdi", version + " · " + build);
      label.dir = "ltr";
      el("linkHint").append(" ", label);
    }
  }
  function locate(raw, id, number) {
    const button = node("button", t("locateLive") + " · " + number);
    button.type = "button";
    button.className = "locateLive";
    button.onclick = () => {
      const previous = status.textContent;
      run(status, async () => {
        await locateLive(host, raw, id);
        status.textContent = previous;
      });
    };
    return button;
  }
  function paint(result) {
    plan = result;
    anchors = result;
    editor.show(
      result.locators.map(({ title, mode, ...m }) => ({
        ...m,
        title: t(mode) + " · " + title,
      })),
    );
    status.textContent = result.changes.length
      ? t("liveChanged") + " " + result.changes.length + " / " + result.count
      : text("unchanged");
    for (const c of result.changes) {
      const article = document.createElement("article");
      article.append(node("strong", c.number + " · " + t(c.mode)));
      if (c.lines) {
        for (const key of ["before", "after"]) {
          article.append(node("small", text(key)));
          for (const line of c[key].split(/\r\n?|\n|\v|\u2028/)) {
            article.append(citationLine([{ text: line }], c.lang));
          }
        }
      } else {
        article.append(node("small", t("liveData")));
        const label = (style, m) =>
          [names[style], t(m.label), m.value].filter(Boolean).join(" · ");
        article.append(
          node("p", label(c.previous, c.from)),
          node("p", label(c.style, c.to)),
        );
      }
      article.append(locate(result.raw, c.id, c.number));
      list.append(article);
    }
    el("liveSave").hidden = !result.changes.length;
  }
  async function run(message, fn) {
    if (busy) return;
    busy = true;
    const version = revision;
    message.textContent = t("busy");
    // A project switch must never race a Word write.
    const pane = document.querySelector("main");
    pane.inert = true;
    el("language").disabled = true;
    try {
      await fn(() => version === revision);
    } catch (error) {
      reset();
      const code =
        {
          edited: "liveEdited",
          protected: "liveGuard",
          noteMissing: "liveGuard",
        }[error.message] || error.message;
      message.textContent = Object.hasOwn(liveLabels, code)
        ? t(code)
        : Object.hasOwn(refreshLabels, code)
          ? text(code)
          : t("liveUnconfirmed");
      if (code === "liveUnconfirmed" && /^W[1-8][PETBNX]?$/.test(error.stage))
        message.append(" (" + error.stage + ")");
      if (error.location) {
        const { raw, id, number } = error.location;
        list.append(locate(raw, id, number));
      }
      if (error.orphans) {
        orphans = error.orphans;
        if (orphans.bibliography && orphans.ids.length === 1) {
          status.textContent = t("liveRelinkHint");
          relink.hidden = false;
        } else status.textContent += " (" + orphans.ids.length + ")";
        forget.hidden = false;
      }
    } finally {
      busy = false;
      pane.inert = false;
      el("language").disabled = false;
    }
  }
  style.onchange = combine.onchange = invalidate;
  insert.onclick = () => {
    if (busy || insert.disabled) return;
    reset();
    documents.invalidateCurrent();
    const payload = selection();
    const feedback = el("feedback");
    run(feedback, async (active) => {
      const aligned = await insertLive(host, payload, active);
      feedback.textContent =
        t("liveLinked") + (aligned ? "" : " " + t("checkAlignment"));
    });
  };
  review.onclick = () => {
    if (busy || !editor.valid()) return;
    clear();
    const edits = editor.edits();
    const marks = edits
      ? Object.fromEntries(anchors.locators.map((m, i) => [m.id, edits[i]]))
      : undefined;
    if (!edits) editor.clear();
    run(status, async (active) => {
      const snapshot = await readLive(host, edits ? anchors.raw : undefined);
      const worker = processor();
      try {
        const result = await planLinks(
          snapshot,
          rows,
          { style: style.value, marks, combine: combine.checked },
          worker.send,
        );
        if (active()) paint(result);
      } finally {
        worker.clear();
      }
    });
  };
  apply.onclick = () => {
    if (busy || !plan?.changes.length) return;
    documents.invalidateCurrent();
    run(status, async (active) => {
      const aligned = await applyLive(host, plan, active);
      reset();
      status.textContent =
        t("liveDone") + (aligned ? "" : " " + t("checkAlignment"));
    });
  };
  relink.onclick = () => {
    if (busy || !orphans?.bibliography || relink.hidden) return;
    documents.invalidateCurrent();
    run(status, async (active) => {
      await relinkBibliography(host, orphans, active);
      reset();
      status.textContent = t("liveRelinked");
    });
  };
  forget.onclick = () => {
    if (busy || !orphans) return;
    documents.invalidateCurrent();
    run(status, async (active) => {
      await forgetMissing(host, orphans, active);
      reset();
      status.textContent = t("liveForgot");
    });
  };
  return { reset, update };
}
