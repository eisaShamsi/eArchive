import { groups, directory } from "./markets.js";
import { defaults, esc, safe } from "./sources.js";
import { setupCloud } from "./cloud.js";
const kinds = {
  library: "المكتبة المفتوحة",
  apple: "Apple Books • أمريكا",
  google: "Google Books",
  link: "رابط متجر خارجي",
  json: "واجهة بيانات JSON",
};
const themes = { classic: "أخضر الأرشيف", night: "ليلي", blue: "أزرق بحري" };
const fonts = { default: "وزير", amiri: "أميري", system: "خط الجهاز" };
export const prefs = {
  theme: "classic",
  font: "default",
  engines: structuredClone(defaults),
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
  return {
    theme: config.theme,
    font: config.font,
    engines: config.engines.map(({ name, enabled, kind, url }) => {
      if (
        typeof name !== "string" ||
        !name.trim() ||
        !Object.hasOwn(kinds, kind)
      )
        throw Error();
      if (
        ["link", "json"].includes(kind) &&
        (!safe(url) ||
          !url.includes("{q}") ||
          !url.startsWith("https://") ||
          url.indexOf("{q}") < url.indexOf("/", 8) ||
          url.indexOf("/", 8) < 0)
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
  Object.assign(prefs, valid(JSON.parse(localStorage.getItem(key))));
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
 <section><h3>محركات البحث والمتاجر</h3>
 <p>يُرسل نص البحث إلى مصادر البيانات المفعّلة. تفتح روابط المتاجر عند الضغط عليها فقط. يبقى فهرس الأرشيف متاحًا دائمًا.</p>
 <label>تثبيت رابط بحث من دليل المتاجر<select id="preset"><option value="">اختر متجرًا أو فرعًا لإضافته</option>${Object.entries(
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
 <label id="urlBox">رابط HTTPS يتضمن {q} مكان عبارة البحث<input name="url" dir="ltr" placeholder="https://example.com/search?q={q}"></label>
 <small id="help"></small><div class="actions"><button>حفظ</button><button type="button" id="cancel">إلغاء</button></div></form>
 </section><section id="cloud"></section>`;
  const $ = (s) => panel.querySelector(s);
  $("#booksKey").value = localStorage.getItem("books-key") || "";
  $("#setKey").onclick = () => {
    const v = $("#booksKey").value.trim();
    localStorage.setItem("books-key", v);
    $("#keyState").textContent = v ? " تم الحفظ" : " تم المسح";
  };
  const route = () => {
    const on = location.hash === "#settings";
    panel.hidden = !on;
    document.querySelector("#hero").hidden = on;
    document.querySelector("main").hidden = on;
    if (on) window.scrollTo(0, 0);
  };
  window.addEventListener("hashchange", route);
  route();
  $("#back").onclick = () => (location.hash = "");
  for (const k of ["theme", "font"]) {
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
          ? "يفتح الرابط في نافذة مستقلة."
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
  $("#cancel").onclick = () => (form.hidden = true);
  $("#reset").onclick = () => {
    if (confirm("استبدال القائمة الحالية بالمصادر الأصلية؟")) {
      prefs.engines = structuredClone(defaults);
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
    if (del != null && confirm("حذف هذا المصدر؟")) {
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
          "استبدال المحفوظات والمظهر والمحركات بهذه النسخة؟ راجع المصادر المستوردة قبل تشغيلها.",
        )
      )
        return;
      config.engines.forEach((e) => (e.enabled = false));
      localStorage.webSaved = JSON.stringify(data.books);
      localStorage.saved = JSON.stringify(
        data.saved.filter((i) => Number.isInteger(i) || typeof i === "string"),
      );
      Object.assign(prefs, config);
      apply();
      location.reload();
    },
  );
}
