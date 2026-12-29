import { ui } from "./ui-language.js";
import { mediaEngines } from "./media.js";
import { extra } from "./catalogues.js";
import { federation } from "./federation.js";
import { shops } from "./shops.js";
import { choices, rateDate } from "./currency.js";
import { archive } from "./sources.js";
import { storage as localStorage } from "./storage.js";
import { groups, directory } from "./markets.js";
import { defaults, esc, safe } from "./sources.js";
import { setupCloud } from "./cloud.js";
const kinds = {
  ...mediaEngines,
  ...federation,
  ...Object.fromEntries(Object.entries(shops).map(([k, [name]]) => [k, name])),
  archive: archive.name,
  library: "المكتبة المفتوحة",
  apple: "Apple Books",
  google: "Google Books",
  crossref: "Crossref",
  datacite: "DataCite",
  ror: "ROR",
  qdl: "مكتبة قطر الرقمية",
  link: "رابط أرشيف أو متجر خارجي",
  json: "واجهة بيانات JSON",
};
const themes = { classic: "أخضر الأرشيف", night: "ليلي", blue: "أزرق بحري" };
const fonts = {
  default: "دبي · Dubai",
  vazir: "وزير",
  amiri: "أميري",
  system: "خط الجهاز",
};
export const prefs = {
  theme: "classic",
  sourcePreview: true,
  onlineSummaries: true,
  currency: "AED",
  revision: 16,
  font: "default",
  engines: defaults.map((e) => ({ ...e })),
};
const key = "ear-settings";
export function valid(config) {
  if (
    !Object.hasOwn(themes, config.theme) ||
    !Object.hasOwn(fonts, config.font) ||
    !Array.isArray(config.engines) ||
    config.engines.length > 120
  )
    throw Error();
  let engines = config.engines.slice();
  if (!(config.revision >= 3)) {
    const legacy = [
      "https://www.jarir.com/catalogsearch/result/?q={q}",
      "https://www.amazon.sa/s?k={q}",
      "https://search.worldcat.org/search?q={q}",
    ];
    engines = engines.filter(
      (e) => e.kind !== "link" || !legacy.includes(e.url),
    );
    const enabled = engines.some((e) => e.enabled && e.kind !== "link");
    for (const e of defaults.slice(4, 7))
      if (engines.length < 120 && !engines.some((x) => x.kind === e.kind))
        engines.push({ ...e, enabled });
  }
  if (!(config.revision >= 4)) {
    const enabled = engines.some((e) => e.enabled && e.kind !== "link");
    for (const e of defaults.filter((e) => Object.hasOwn(shops, e.kind)))
      if (engines.length < 120 && !engines.some((x) => x.kind === e.kind))
        engines.push({ ...e, enabled });
  }
  if (!(config.revision >= 5)) {
    engines = engines.map((e) =>
      e.url === "https://www.qdl.qa/ar/search/site/{q}"
        ? { ...e, url: "https://www.qdl.qa/en/search/site/{q}" }
        : e,
    );
    if (engines.length < 120 && !engines.some((e) => e.kind === "qdl"))
      engines.push({
        ...defaults.find((e) => e.kind === "qdl"),
        enabled: engines.some((e) => e.enabled && e.kind !== "link"),
      });
  }
  if (!(config.revision >= 6)) {
    const enabled = engines.some((e) => e.enabled && e.kind !== "link");
    for (const e of defaults.filter((e) => Object.hasOwn(federation, e.kind)))
      if (engines.length < 120 && !engines.some((x) => x.kind === e.kind))
        engines.push({ ...e, enabled });
  }
  if (config.revision >= 6 && !(config.revision >= 7)) {
    const enabled = engines.some((e) => e.enabled && e.kind !== "link");
    for (const e of defaults.filter((e) => Object.hasOwn(extra, e.kind)))
      if (engines.length < 120 && !engines.some((x) => x.kind === e.kind))
        engines.push({ ...e, enabled });
  }
  if (
    !(config.revision >= 8) &&
    engines.length < 120 &&
    !engines.some((e) => e.kind === "international")
  )
    engines.push({
      ...defaults.find((e) => e.kind === "international"),
      enabled: engines.some((e) => e.enabled && e.kind !== "link"),
    });
  if (
    !(config.revision >= 9) &&
    engines.length < 120 &&
    !engines.some((e) => e.kind === "globalDocs")
  )
    engines.push({
      ...defaults.find((e) => e.kind === "globalDocs"),
      enabled: engines.some((e) => e.enabled && e.kind !== "link"),
    });
  if (!(config.revision >= 11)) {
    for (const e of defaults.filter(
      (e) =>
        Object.hasOwn(mediaEngines, e.kind) &&
        (!(config.revision >= 10) || e.kind === "wayback"),
    ))
      if (engines.length < 120 && !engines.some((x) => x.kind === e.kind))
        engines.push({
          ...e,
          enabled: engines.some((x) => x.kind === "archive" && x.enabled),
        });
  }
  if (
    config.revision >= 6 &&
    config.revision < 12 &&
    engines.length < 120 &&
    !engines.some((x) => x.kind === "broadcast")
  )
    engines.push({
      ...defaults.find((e) => e.kind === "broadcast"),
      enabled: engines.some((x) => x.enabled && x.kind !== "link"),
    });
  if (
    config.revision < 13 &&
    engines.length < 120 &&
    !engines.some((e) => e.kind === "fulltext") &&
    engines.some(
      (e) => ["guides", "globalDocs", "bombay"].includes(e.kind) && e.enabled,
    )
  )
    engines.push({ ...defaults.find((e) => e.kind === "fulltext") });
  if (
    config.revision < 13 &&
    engines.length < 120 &&
    !engines.some((e) => e.kind === "europePMC") &&
    engines.some((e) => e.kind === "openalex" && e.enabled)
  )
    engines.push({ ...defaults.find((e) => e.kind === "europePMC") });
  if (
    !(config.revision >= 14) &&
    engines.length < 120 &&
    !engines.some((e) => e.kind === "lawText") &&
    engines.some((e) => e.kind === "globalDocs" && e.enabled)
  )
    engines.push({ ...defaults.find((e) => e.kind === "lawText") });
  if (
    !(config.revision >= 15) &&
    engines.length < 120 &&
    !engines.some((e) => e.kind === "libraryIndex") &&
    engines.some((e) => e.kind === "partners" && e.enabled)
  )
    engines.push({ ...defaults.find((e) => e.kind === "libraryIndex") });
  if (
    !(config.revision >= 16) &&
    engines.length < 120 &&
    !engines.some((e) => e.kind === "community") &&
    engines.some(
      (e) =>
        e.enabled && ["international", "archive", "fulltext"].includes(e.kind),
    )
  )
    engines.push({ ...defaults.find((e) => e.kind === "community") });
  return {
    theme: config.theme,
    currency: Object.hasOwn(choices, config.currency) ? config.currency : "AED",
    revision: 16,
    font: config.font,
    sourcePreview: config.sourcePreview !== false,
    onlineSummaries: config.onlineSummaries !== false,
    engines: engines.map(({ name, enabled, kind, url }) => {
      if (
        typeof name !== "string" ||
        !name.trim() ||
        !Object.hasOwn(kinds, kind)
      )
        throw Error();
      if (
        ["link", "json"].includes(kind) &&
        (!safe(url) ||
          (kind === "json" && !url.includes("{q}")) ||
          (url.includes("{q}") &&
            (!url.startsWith("https://") ||
              url.indexOf("{q}") < url.indexOf("/", 8) ||
              url.indexOf("/", 8) < 0)))
      )
        throw Error();
      return {
        name: name.trim().slice(0, 60),
        enabled: Boolean(enabled),
        kind,
        url: ["link", "json"].includes(kind) ? url : "",
      };
    }),
  };
}
try {
  const existing = JSON.parse(localStorage.getItem(key));
  const previous = valid(existing);
  if (
    !existing.revision &&
    previous.engines.some((e) => e.enabled && e.kind === "library") &&
    previous.engines.length < 120
  )
    previous.engines.push({ ...archive });
  Object.assign(prefs, previous);
} catch {}
export function apply() {
  document.documentElement.dataset.theme = prefs.theme;
  document.documentElement.dataset.font = prefs.font;
  try {
    localStorage.setItem(key, JSON.stringify(prefs));
  } catch {}
}
apply();
const options = (obj) =>
  Object.entries(obj)
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join("");
export function setup() {
  const panel = document.querySelector("#preferences");
  panel.innerHTML = `<div class="row"><h2>التضبيطات</h2><button id="back">العودة للأرشيف ←</button></div>
 <section><h3>المظهر</h3><div class="fields"><label>الثيم<select id="theme">${options(themes)}</select></label><label>الخط<select id="font">${options(fonts)}</select></label></div></section>
 <section><h3>فتح نتائج البحث</h3>
 <label class="previewOption"><input type="checkbox" id="sourcePreview" aria-describedby="previewHint">عرض المصدر داخل التطبيق</label>
 <p id="previewHint">عند الضغط على نتيجة، تظهر معاينة الملف المتاح مع خيارات تنزيله ورابط الأصل. قد يتصل المتصفح بالجهة الحافظة لتحميل الملف. عند الإيقاف يمكنك فتح المصدر من رابطِه أو اختيار تأشير المواضع يدوياً.</p>
 <label class="previewOption"><input type="checkbox" id="onlineSummaries" aria-describedby="onlineHint">ترجمة الملخصات العامة عبر الإنترنت</label>
 <p id="onlineHint">يعرض التطبيق الملخص بلغة الواجهة. عند تعذّر الترجمة محليًا، يُرسل نص الملخص من الفهارس العامة إلى ترجمة Google. أوقف الخيار للاكتفاء بالترجمة المحلية.</p>
 <a class="directoryLink" href="./research.html">البحث في نصوص الأرشيف ↗</a></section>
 <section><h3>الأسعار والعملة</h3><label>عملة العرض والمقارنة<select id="currency">${options(choices)}</select></label>
 <p>التحويل تقريبي. يظهر السعر الأصلي في تفاصيل الكتاب، وتبقى العملات غير المدعومة كما هي.</p><p>أسعار الصرف من Frankfurter · <span id="rateDate">${rateDate()}</span></p></section>
 <section><h3>محركات البحث والأرشيفات والمتاجر</h3><a class="directoryLink" href="#archives">دليل الأرشيفات والمكتبات ↗</a>
 <p>يُرسل نص البحث إلى مصادر البيانات المفعّلة. تبحث المتاجر المدمجة مباشرة عن الأسعار. تفتح روابط البحث الخارجي عند الضغط عليها فقط. يبقى فهرس الأرشيف متاحًا دائمًا.</p>
 <label>تثبيت رابط بحث من دليل الأرشيفات والمتاجر<select id="preset"><option value="">اختر أرشيفًا أو متجرًا لإضافته</option>${Object.entries(
   groups,
 )
   .map(
     ([title, stores]) =>
       `<optgroup label="${title}">${stores.map((store) => `<option value="${directory.indexOf(store)}">${store.name}</option>`).join("")}</optgroup>`,
   )
   .join("")}</select></label>
 <div id="engines"></div>
 <details><summary>حصة Google Books</summary><label>مفتاح متصفح اختياري<input dir="ltr" id="booksKey" autocomplete="off" type="password"></label><p>استخدم مفتاحًا عامًا مقيّدًا بهذا الموقع وواجهة Books API فقط عند تجاوز الحصة. يُحفظ على هذا الجهاز ولا يدخل في النسخ الاحتياطية.</p><button id="setKey">حفظ المفتاح</button><span role="status" id="keyState"></span></details>
 <div class="actions"><button id="add">＋ إضافة محرك</button><button id="reset">استعادة المصادر الأصلية</button></div>
 <form id="editor" hidden>
 <label>اسم المصدر<input required maxlength="60" name="label"></label>
 <label>نوع المصدر<select name="kind">${options(kinds)}</select></label>
 <label id="urlBox">رابط HTTPS لموقع أو للبحث باستخدام {q}<input name="url" dir="ltr" placeholder="https://example.com/search?q={q}"></label>
 <small id="help"></small><div class="actions"><button>حفظ</button><button type="button" id="cancel">إلغاء</button></div></form>
 </section><section id="cloud"></section><button id="aboutPrefs">حول التطبيق</button>`;
  const $ = (s) => panel.querySelector(s);
  const online = $("#onlineSummaries");
  online.checked = prefs.onlineSummaries;
  online.onchange = () => {
    prefs.onlineSummaries = online.checked;
    apply();
    window.dispatchEvent(new Event("summary-preferences"));
  };
  const preview = $("#sourcePreview");
  preview.checked = prefs.sourcePreview;
  preview.onchange = () => {
    prefs.sourcePreview = preview.checked;
    apply();
  };
  window.addEventListener("storage", (event) => {
    if (event.key !== key) return;
    try {
      const updated = JSON.parse(event.newValue);
      online.checked = prefs.onlineSummaries =
        updated?.onlineSummaries !== false;
      window.dispatchEvent(new Event("summary-preferences"));
      preview.checked = prefs.sourcePreview = updated?.sourcePreview !== false;
    } catch {}
  });
  $("#booksKey").value = localStorage.getItem("books-key") || "";
  $("#setKey").onclick = () => {
    const v = $("#booksKey").value.trim();
    localStorage.setItem("books-key", v);
    $("#keyState").textContent = v ? " تم الحفظ" : " تم المسح";
  };
  const route = () => {
    const on = location.hash === "#settings";
    panel.hidden = !on;
    const browsing = location.hash === "#archives";
    document.querySelector("#archives").hidden = !browsing;
    const academic = /^#academic(?:\?|$)/.test(location.hash);
    document.querySelector("#academic").hidden = !academic;
    const library = location.hash === "#library";
    document.querySelector("#library").hidden = !library;
    const tracking = location.hash === "#indexing";
    document.querySelector("#indexing").hidden = !tracking;
    document.querySelector("#advanced").hidden =
      on ||
      browsing ||
      academic ||
      library ||
      tracking ||
      document
        .querySelector("#toggleAdvanced")
        .getAttribute("aria-expanded") !== "true";
    document.querySelector("#hero").hidden =
      on || browsing || academic || tracking || library;
    document.querySelector("main").hidden =
      on || browsing || academic || tracking || library;
    if (on) window.scrollTo(0, 0);
  };
  window.addEventListener("hashchange", route);
  route();
  $("#back").onclick = () => {
    location.hash = "";
  };
  for (const k of ["theme", "font", "currency"]) {
    const select = $("#" + k);
    select.value = prefs[k];
    select.onchange = () => {
      prefs[k] = select.value;
      apply();
    };
  }
  const form = $("#editor"),
    { kind, label, url } = form.elements;
  let index = -1;
  function draw() {
    $("#engines").innerHTML = prefs.engines
      .map(
        (e, i) =>
          `<div class="engine"><label><input type="checkbox" data-index="${i}" ${e.enabled ? "checked" : ""}><span>${esc(e.name)}<small>${kinds[e.kind]}</small></span></label><button data-edit="${i}">تعديل</button><button data-del="${i}">حذف</button></div>`,
      )
      .join("");
    form.hidden = true;
  }
  draw();
  kind.onchange = () => {
    const needs = ["json", "link"].includes(kind.value);
    $("#urlBox").hidden = !needs;
    url.required = needs;
    $("#help").textContent =
      kind.value === "json"
        ? "يجب أن يدعم المصدر CORS ويعيد results وفق الصيغة في دليل المشروع. لا تُدخل مفاتيح سرية."
        : needs
          ? "يمكنك إدخال رابط ثابت أو وضع {q} مكان عبارة البحث."
          : "تظهر النتائج داخل الأرشيف.";
  };
  function edit(i) {
    index = i;
    const item = prefs.engines[i];
    label.value = item?.name || "";
    url.value = item?.url || "";
    kind.value = item?.kind || "link";
    kind.onchange();
    form.hidden = false;
    label.focus();
  }
  $("#preset").onchange = (e) => {
    if (e.target.value === "") return;
    const preset = directory[+e.target.value];
    e.target.value = "";
    edit(prefs.engines.findIndex((engine) => engine.url === preset.url));
    label.value = preset.name;
    url.value = preset.url;
    kind.value = "link";
    kind.onchange();
    form.scrollIntoView({ block: "center" });
  };
  $("#add").onclick = () => edit(-1);
  document.querySelector("#archives").onclick = (event) => {
    const button = event.target.closest("#newArchive,.pinArchive");
    if (!button) return;
    const source = button.dataset.source;

    location.hash = "settings";
    requestAnimationFrame(() => {
      edit(source ? prefs.engines.findIndex((e) => e.url === source) : -1);
      if (source) {
        label.value = button.dataset.label.slice(0, 60);
        url.value = source;
        kind.value = "link";
        kind.onchange();
      }
      form.scrollIntoView({ block: "center" });
    });
  };
  $("#cancel").onclick = () => (form.hidden = true);
  $("#reset").onclick = () => {
    if (confirm(ui("استبدال القائمة الحالية بالمصادر الأصلية؟"))) {
      prefs.engines = defaults.map((e) => ({ ...e }));
      apply();
      draw();
    }
  };
  $("#engines").onchange = (e) => {
    prefs.engines[e.target.dataset.index].enabled = e.target.checked;
    apply();
  };
  $("#engines").onclick = (e) => {
    const { edit: i, del } = e.target.dataset;
    if (i != null) edit(+i);
    if (del != null && confirm(ui("حذف هذا المصدر؟"))) {
      prefs.engines.splice(+del, 1);
      apply();
      draw();
    }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const list = prefs.engines.slice();
    list[index < 0 ? list.length : index] = {
      name: label.value,
      kind: kind.value,
      url: url.value.trim(),
      enabled: list[index]?.enabled ?? true,
    };
    try {
      prefs.engines = valid({ ...prefs, engines: list }).engines;
      apply();
      draw();
    } catch {
      $("#help").textContent =
        "راجع الاسم والرابط وموضع {q}. الحد الأقصى 120 مصدرًا.";
    }
  };
  setupCloud(
    $("#cloud"),
    () => ({
      version: 1,
      settings: prefs,
      saved: JSON.parse(localStorage.saved || "[]"),
      books: JSON.parse(localStorage.webSaved || "[]"),
    }),
    (data) => {
      if (
        data.version !== 1 ||
        !Array.isArray(data.saved) ||
        !Array.isArray(data.books)
      )
        throw Error();
      const config = valid(data.settings);
      if (
        !confirm(
          ui(
            "استبدال المحفوظات والمظهر والمحركات بهذه النسخة؟ راجع المصادر المستوردة قبل تشغيلها.",
          ),
        )
      )
        return;
      config.engines.forEach((e) => (e.enabled = false));
      // Imports cannot grant permission to transmit externally supplied text.
      config.onlineSummaries = prefs.onlineSummaries;
      localStorage.webSaved = JSON.stringify(data.books, (key, value) =>
        key === "publicSummary" ? undefined : value,
      );
      localStorage.saved = JSON.stringify(
        data.saved.filter((i) => Number.isInteger(i) || typeof i === "string"),
      );
      Object.assign(prefs, config);
      apply();
      location.reload();
    },
  );
}
