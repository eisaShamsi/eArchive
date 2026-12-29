import { messages as libraryLabels } from "./ui-locales/library.js";
import { academic } from "./ui-locales/academic.js";
import crossCheck from "./ui-locales/cross-check.js";
// Presentation only. Search plans, database keys and exported sources use
// their original values regardless of the language of the controls.
import { storage } from "./storage.js";
import { languageOptions, language2 } from "./advanced.js";
import catalogue from "./ui-locales/catalogue.js";
import tools from "./ui-locales/tools.js";
import research from "./ui-locales/research.js";
import readers from "./ui-locales/readers.js";
import results from "./ui-locales/results.js";

const key = "ear-ui-language";
export const locales = ["ar", "en", "fr", "es", "zh"];
const names = ["العربية", "English", "Français", "Español", "简体中文"];
const captions = [
  "لغة الواجهة",
  "Interface language",
  "Langue de l’interface",
  "Idioma de la interfaz",
  "界面语言",
];
const codeOf = (value) => Math.max(0, locales.indexOf(value));
let lang = codeOf(storage.getItem(key));
const normalized = (text) => text.trim().replace(/\s+/gu, " ");
const literal = new Map(),
  patterns = [];
const slot = /\{(\d+)\}/g;
export const translations = [
  libraryLabels.title,
  academic.name,
  academic.materials,
  academic.journals,
  ...crossCheck,
  ...catalogue,
  ...tools,
  ...research,
  ...readers,
  ...results,
];
for (const row of translations) {
  const source = normalized(row[0]);
  if (literal.has(source)) continue;
  literal.set(source, row);
  const ids = [...source.matchAll(slot)].map((m) => +m[1]);
  if (ids.length) {
    const pieces = source.split(/\{\d+\}/);
    // Do not build unbounded regular expressions from translatable strings.
    patterns.push({ row, ids, pieces, length: pieces.join("").length });
  }
}
patterns.sort((a, b) => b.length - a.length);
function match(value) {
  const exact = literal.get(value);
  if (exact) return exact[lang];
  for (const { row, ids, pieces } of patterns) {
    if (!value.startsWith(pieces[0]) || !value.endsWith(pieces.at(-1)))
      continue;
    const slots = [];
    let cursor = pieces[0].length,
      ok = true;
    for (const [i, id] of ids.entries()) {
      const sep = pieces[i + 1];
      const end =
        i === ids.length - 1
          ? value.length - sep.length
          : value.indexOf(sep, cursor);
      if (end < cursor) {
        ok = false;
        break;
      }
      slots[id] = value.slice(cursor, end);
      cursor = end + sep.length;
    }
    if (ok) return row[lang].replace(slot, (_, id) => slots[id] ?? "");
  }
}
function message(value, parts = false) {
  if (!lang || (!/[\u0600-\u06ff]/u.test(value) && !literal.has(value.trim())))
    return value;
  const s = normalized(value);
  if (!s) return value;
  let converted = literal.get(s)?.[lang];
  if (!converted && parts && parts !== "status" && s.includes(" · "))
    converted = s
      .split(" · ")
      .map((part) => match(part) ?? part)
      .join(" · ");
  if (!converted && s.includes(" | ") && parts)
    converted = s
      .split(" | ")
      .map((part) => message(part))
      .join(" | ");
  converted ??= match(s);
  if (!converted && s.includes(" · "))
    converted = s
      .split(" · ")
      .map((part) => match(part) ?? part)
      .join(" · ");
  if (!converted && s.includes(" / "))
    converted = s
      .split(" / ")
      .map((part) => match(part) ?? part)
      .join(" / ");
  if (!converted || s === converted) return value;
  return value.replace(value.trim(), () => converted);
}
export const ui = message;
const original = new WeakMap();
const attrs = [
  "title",
  "placeholder",
  "aria-label",
  "aria-description",
  "alt",
  "label",
  "data-key",
];
const regionNames = new Map();
const display = (type, code) => {
  const k = lang + type;
  try {
    if (!regionNames.has(k))
      regionNames.set(k, new Intl.DisplayNames([locales[lang]], { type }));
    return regionNames.get(k).of(code);
  } catch {
    return null;
  }
};

function named(el, value) {
  const container = el.parentElement?.id;
  const id = el.value || el.dataset.language;
  if (el.matches("span[data-region]") && /^[A-Z]{2}$/.test(el.dataset.region))
    return display("region", el.dataset.region);
  if (el.tagName === "OPTION" || el.dataset.language) {
    if (
      ["country", "archiveCountry"].includes(container) &&
      /^[A-Z]{2}$/.test(id)
    )
      return display("region", id);
    if (
      container === "sourceFilter" &&
      el.value &&
      value.startsWith(el.value + " (")
    )
      return message(el.value) + value.slice(el.value.length);
    if (container === "currency" && /^[A-Z]{3}$/.test(id))
      return display("currency", id) + " · " + id;
    if (
      (["language", "publicationLanguage"].includes(container) ||
        el.dataset.language) &&
      (languageOptions.includes(id) || /^[a-z]{3}$/.test(id))
    ) {
      const tag = language2(id) || id;
      if (tag === "ota")
        return [
          "",
          "Ottoman Turkish",
          "Turc ottoman",
          "Turco otomano",
          "奥斯曼土耳其语",
        ][lang];
      return display("language", tag);
    }
  }
  if (
    el.parentElement?.closest("#countriesBox") &&
    el.matches("label,button")
  ) {
    const country = el.querySelector("input")?.value || el.dataset.region;
    if (/^[A-Z]{2}$/.test(country))
      return display("region", country) + (el.matches("button") ? " ×" : "");
  }
}
// Save source text per node, not globally by translated text. A re-render
// replaces the source; a language change never rebuilds forms or dialogs.
function translate(node, attr) {
  const el = attr ? node : node.parentElement;
  if (!el || (!attr && el.matches("textarea"))) return;
  const current = attr ? node.getAttribute(attr) : node.data;
  if (!current) return;
  let record = original.get(node);
  const saved = record?.get(attr);
  const from = saved?.shown === current ? saved.from : current;
  let shown = from;
  if (lang) {
    shown =
      (!attr && named(el, from)) ||
      message(
        from,
        !attr &&
          (el.id === "status"
            ? "status"
            : el.matches("#online .row > span,.federationBar li,.item small")),
      );
  }
  if (shown === current) return;
  if (!record) original.set(node, (record = new Map()));
  record.set(attr, { from, shown });
  if (attr) node.setAttribute(attr, shown);
  else node.data = shown;
}
const protectedContent = [
  "script",
  "style",
  "svg",
  "pre",
  "code",
  "bdi:not([data-ui-text])",
  "[translate=no]",
  "[contenteditable]",
  ".searchScope strong",
  ".resultTitle",
  ".resultQuote",
  ".item strong",
  ".item .author",
  ".item .book:not(.familyBook)",
  "#recordTitle",
  ".info .book:not(.familyBook)",
  "dialog p[dir=auto]",
  ".match p",
  ".meta",
  ".pdfText",
  ".ocrPaper",
  ".hlVariant option:not(:first-child)",
  "#pvTitle",
  "#pvNames",
  ".historyEntry strong",
  ".engine span:first-child",
  ".readingList li",
  "#archivesBox .choices",
  "#preset option:not(:first-child)",
  ".recentGrid [role=gridcell]:first-child",
  ".uiLocale",
  ".uiPreference",
].join(",");
function paint(node) {
  if (
    node.nodeType === Node.ELEMENT_NODE &&
    node.matches(".ocrPaper") &&
    node.hasAttribute("aria-label")
  )
    translate(node, "aria-label");
  if (node.nodeType === Node.TEXT_NODE) {
    if (!node.parentElement?.closest(protectedContent)) translate(node, null);
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.closest(protectedContent))
    return;
  function visit(el) {
    if (el.nodeType === Node.TEXT_NODE) {
      if (el.data.trim()) translate(el, null);
      return;
    }
    if (el.nodeType !== Node.ELEMENT_NODE) return;
    if (el.matches(protectedContent)) {
      if (el.classList.contains("ocrPaper")) translate(el, "aria-label");
      return;
    }
    if (el.matches(".hlTools,.pdfReader,.positionView"))
      el.dir = lang ? "ltr" : "rtl";
    for (const name of attrs) if (el.hasAttribute(name)) translate(el, name);
    for (const part of el.childNodes) visit(part);
  }
  visit(node);
}

function picker(settings = false) {
  const label = document.createElement("label"),
    sel = document.createElement("select");
  label.className = settings ? "uiPreference" : "uiLocale";
  if (settings) label.append(document.createElement("span"));
  else
    label.innerHTML =
      '<svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M2.5 12h19"/></svg>';
  sel.id = settings ? "settingsLanguage" : "uiLanguage";
  locales.forEach((locale, i) => {
    const option = new Option(names[i], locale);
    option.lang = locale;
    option.dir = i ? "ltr" : "rtl";
    sel.add(option);
  });
  label.append(sel);
  return label;
}

export function setupUILanguage() {
  const root = document.documentElement;
  const bar = document.querySelector("header .top");
  const holder = bar.querySelector(".tools");
  const control = picker();
  if (holder) holder.prepend(control);
  else bar.lastElementChild.before(control);
  document.querySelector("#preferences .fields")?.prepend(picker(true));
  const selects = document.querySelectorAll(
    ".uiLocale select,.uiPreference select",
  );
  const observer = new MutationObserver((changes) => {
    observer.disconnect();
    try {
      for (const change of changes) {
        if (!change.target.isConnected) continue;
        if (change.type === "attributes") {
          if (
            !change.target.closest(protectedContent) ||
            change.target.matches(".ocrPaper")
          )
            translate(change.target, change.attributeName);
        } else if (change.type === "characterData") paint(change.target);
        else
          for (const child of change.addedNodes)
            if (child.isConnected) paint(child);
      }
    } finally {
      observe();
    }
  });
  function observe() {
    if (lang)
      observer.observe(root, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: attrs,
      });
  }
  function activate(code, first = false) {
    observer.disconnect();
    lang = codeOf(code);
    root.lang = lang === 4 ? "zh-Hans" : lang ? locales[lang] : "ar-AE";
    root.dir = lang ? "ltr" : "rtl";
    for (const sel of selects) {
      sel.value = locales[lang];
      sel.title = captions[lang];
      sel.setAttribute("aria-label", captions[lang]);
      if (sel.previousElementSibling.tagName === "SPAN")
        sel.previousElementSibling.textContent = captions[lang];
    }
    for (const link of document.querySelectorAll('footer a[href*="/guide."]'))
      link.href = link.href.replace(
        /guide\.(ar|en)\.md/,
        "guide." + (lang ? "en" : "ar") + ".md",
      );
    if (!first || lang) paint(root);
    observe();
  }
  for (const sel of selects)
    sel.onchange = () => {
      storage.setItem(key, sel.value);
      activate(sel.value);
    };
  window.addEventListener("storage", (e) => {
    if (e.key === key || e.key === null)
      activate(e.key === key ? e.newValue : "ar");
  });
  activate(locales[lang], true);
}
