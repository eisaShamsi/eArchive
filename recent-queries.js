// Recent titles are local to this origin. They never change the user's
// explicitly saved searches, filters or result snapshots in IndexedDB.
import "./search-history.css";

const key = "ear-recent-queries";
const limit = 40;
const clean = (title) => title.trim().replace(/\s+/gu, " ");
const identity = (title) => clean(title).normalize("NFKC").toLowerCase();
const filterKey = (title) =>
  identity(title)
    .replace(/[ـ\u064b-\u065f\u0670]/gu, "")
    .replace(/[إأآ]/g, "ا");

function readState(value) {
  let data;
  try {
    data = JSON.parse(value);
  } catch {}
  const titles = new Map();
  if (Array.isArray(data?.titles)) {
    for (const item of data.titles) {
      if (typeof item !== "string" || item.length > 300) continue;
      const id = identity(item);
      if (id && !titles.has(id)) titles.set(id, clean(item));
      if (titles.size === limit) break;
    }
  }
  return { enabled: data?.enabled !== false, titles: [...titles.values()] };
}

export function attachRecentQueries(input) {
  const form = input.form;
  const id = form.id + "-recent";
  const anchor = document.createElement("div");
  anchor.className = "recentAnchor";
  anchor.innerHTML = `<section class="recentPanel" hidden aria-label="عناوين البحث السابقة">
    <div class="recentHead">
      <strong>عمليات البحث الأخيرة</strong>
      <button type="button" class="recentClear">مسح القائمة</button>
    </div>
    <div class="recentGrid" role="grid" id="${id}" aria-label="عناوين البحث السابقة"></div>
    <div class="recentFoot">
      <button type="button" class="recentToggle" role="switch">حفظ العناوين الجديدة</button>
      <small role="status"></small>
    </div>
  </section>`;
  form.after(anchor);
  const panel = anchor.firstElementChild;
  const grid = panel.querySelector(".recentGrid");
  const clear = panel.querySelector(".recentClear");
  const toggle = panel.querySelector(".recentToggle");
  const notice = panel.querySelector("small");
  input.autocomplete = "off";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-haspopup", "grid");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", id);

  let temporary = false,
    state = readState(null),
    matches = [],
    active = -1,
    filter = "";
  function read() {
    if (temporary) return;
    try {
      state = readState(localStorage.getItem(key));
    } catch {
      temporary = true;
    }
  }
  function write() {
    if (temporary) return;
    try {
      if (!state.titles.length && state.enabled) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(state));
    } catch {
      temporary = true;
    }
  }
  function select(index) {
    if (active >= 0)
      grid.children[active].setAttribute("aria-selected", "false");
    active = index;
    if (active < 0) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    const row = grid.children[active];
    row.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", row.firstElementChild.id);
    row.scrollIntoView({ block: "nearest" });
  }
  function close() {
    panel.hidden = true;
    input.setAttribute("aria-expanded", "false");
    select(-1);
    filter = "";
  }
  function choose(title) {
    input.value = title;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    close();
    form.requestSubmit();
  }
  function remove(title) {
    read();
    state.titles = state.titles.filter((t) => identity(t) !== identity(title));
    write();
    const prior = filter;
    input.focus({ preventScroll: true });
    show(prior, true);
  }
  function show(value = "", force = false) {
    read();
    filter = value;
    const term = filterKey(value);
    matches = state.titles.filter((t) => filterKey(t).includes(term));
    if (!force && !matches.length) return close();
    select(-1);
    clear.hidden = !state.titles.length;
    toggle.setAttribute("aria-checked", String(state.enabled));
    notice.textContent = temporary
      ? "التخزين غير متاح. التغييرات لهذه الصفحة فقط."
      : state.enabled
        ? "على هذا الجهاز فقط"
        : "الحفظ متوقف";
    grid.replaceChildren();
    grid.hidden = !matches.length;
    matches.forEach((title, i) => {
      const row = document.createElement("div");
      row.setAttribute("role", "row");
      row.setAttribute("aria-selected", "false");
      row.innerHTML = `<div role="gridcell" id="${id}-${i}"><bdi></bdi></div>
        <div role="gridcell"><button type="button" class="recentRemove">×</button></div>`;
      row.querySelector("bdi").textContent = title;
      row.firstElementChild.onclick = () => choose(title);
      const erase = row.querySelector("button");
      erase.setAttribute("aria-label", "حذف «" + title + "» من القائمة");
      erase.title = "حذف من القائمة";
      erase.onclick = () => remove(title);
      grid.append(row);
    });
    grid.scrollTop = 0;
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  toggle.onclick = () => {
    read();
    state.enabled = !state.enabled;
    write();
    show(filter, true);
  };
  clear.onclick = () => {
    read();
    state.titles = [];
    write();
    input.focus({ preventScroll: true });
    show("", true);
  };
  input.addEventListener("focus", () => show());
  input.addEventListener("click", () => {
    if (panel.hidden) show("", true);
  });
  input.addEventListener("input", () => show(input.value));
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (panel.hidden) show("", true);
      if (!matches.length) return;
      e.preventDefault();
      const next =
        active < 0
          ? e.key === "ArrowDown"
            ? 0
            : matches.length - 1
          : (active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) %
            matches.length;
      select(next);
    } else if (active >= 0 && e.key === "Enter") {
      e.preventDefault();
      choose(matches[active]);
    } else if (active >= 0 && e.shiftKey && e.key === "Delete") {
      e.preventDefault();
      remove(matches[active]);
    } else if (
      active >= 0 &&
      ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
    )
      select(-1);
  });
  function escape(e) {
    if (!panel.hidden && e.key === "Escape" && !e.isComposing) {
      e.preventDefault();
      input.focus({ preventScroll: true });
      close();
    }
  }
  input.addEventListener("keydown", escape);
  panel.addEventListener("keydown", escape);
  // Keep focus on the field during mouse selection. Touch scrolling remains native.
  panel.addEventListener("mousedown", (e) => e.preventDefault());
  function outside(e) {
    if (!panel.hidden && !panel.contains(e.target) && !form.contains(e.target))
      close();
  }
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("focusin", outside);
  form.addEventListener("submit", close);
  window.addEventListener("storage", (e) => {
    if (!panel.hidden && (!e.key || e.key === key)) show(filter, true);
  });
  window.addEventListener("pagehide", close);
  return {
    record(value) {
      close();
      read();
      const title = clean(value);
      if (!state.enabled || !title || title.length > 300) return;
      state.titles = [
        title,
        ...state.titles.filter((t) => identity(t) !== identity(title)),
      ].slice(0, limit);
      write();
    },
  };
}
