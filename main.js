import "@fontsource-variable/vazirmatn";
import "@fontsource/amiri/700.css";
import {
  createIcons,
  Bookmark,
  Search,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  X,
  ExternalLink,
  Scale,
  Sparkles,
} from "lucide";
import catalog from "./catalog.json";
catalog.forEach((book) => book.offers.sort((a, b) => a[1] - b[1]));
const icons = () =>
  createIcons({
    icons: {
      Bookmark,
      Search,
      ArrowLeft,
      ArrowRight,
      ChevronDown,
      X,
      ExternalLink,
      Scale,
      Sparkles,
    },
  });
const $ = (s) => document.querySelector(s);
const icon = (name) => `<i data-lucide="${name}"></i>`;
const nav = $("nav"),
  grid = $("#grid"),
  input = $("input"),
  dialog = $("dialog");
const types = ["الرئيسية", "الكتب", "المجلات", "المطبوعات"];
const categories = [...new Set(catalog.map((b) => b.category))];
nav.innerHTML =
  types.map((t) => `<button data-page="${t}">${t}</button>`).join("") +
  `<div class="menu"><button id="cats" aria-expanded="false">التصنيفات ${icon("chevron-down")}</button><div hidden>${categories.map((t) => `<button data-page="${t}">${t}</button>`).join("")}</div></div>`;
const menu = $(".menu div");
let page = types[0],
  q = "",
  offset = 0,
  sort = "",
  saved = [];
try {
  saved = JSON.parse(localStorage.getItem("saved") || "[]");
} catch {}
const norm = (t) =>
  t
    .normalize("NFKD")
    .replace(/[\u0640\u064B-\u065F-]/g, "")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (n) => "٠١٢٣٤٥٦٧٨٩".indexOf(n))
    .toLowerCase();
const price = (p) => (p ? p + " ر.س" : "مجاني");
const cover = (b) =>
  b.id === 720
    ? '<div class="paper">سجل القراءة<br>✦</div>'
    : `<img src="./${b.id}.${b.id === 719 ? "webp" : "jpg"}" alt="غلاف ${b.title}">`;
const save = (b) =>
  `<button class="save" aria-label="${saved.includes(b.id) ? "إزالة من المحفوظات" : "حفظ"} ${b.title}" aria-pressed="${saved.includes(b.id)}" data-save="${b.id}">${icon("bookmark")}</button>`;
function go(p, query = "") {
  page = p;
  q = query;
  input.value = query;
  offset = 0;
  sort = "";
  render();
}
function render() {
  const home = page === types[0];
  document
    .querySelectorAll("nav button,#saved")
    .forEach((e) =>
      e.classList.toggle(
        "active",
        e.dataset.page === page ||
          (e.id === "cats" && categories.includes(page)) ||
          (e.id === "saved" && page === "المحفوظات"),
      ),
    );
  let list = catalog.filter((b) => {
    if (page === "نتائج البحث") {
      const fields = norm(
        [b.title, b.author, b.category, b.publisher, b.code, b.type].join(" "),
      );
      return norm(q)
        .trim()
        .split(/\s+/)
        .every((word) => fields.includes(word));
    }
    return (
      home ||
      page === b.type ||
      page === b.category ||
      (page === "المحفوظات" && saved.includes(b.id))
    );
  });
  if (sort)
    list.sort((a, b) =>
      sort === "name"
        ? a.title.localeCompare(b.title, "ar")
        : (a.offers[0][1] - b.offers[0][1]) * (sort === "low" ? 1 : -1),
    );
  $("h2").innerHTML = home
    ? icon("sparkles") + "مختارات الأرشيف"
    : page + " <small>(" + list.length + ")</small>";
  $("#controls").innerHTML = home
    ? `<button data-step="-1" aria-label="السابق">${icon("arrow-right")}</button><button data-step="1" aria-label="التالي">${icon("arrow-left")}</button>`
    : `<select aria-label="ترتيب النتائج"><option value="">الترتيب الافتراضي</option><option value="low">الأقل سعرًا</option><option value="high">الأعلى سعرًا</option><option value="name">العنوان</option></select>`;
  if (home)
    list = [...list.slice(offset), ...list.slice(0, offset)].slice(0, 5);
  else {
    $("select").value = sort;
    $("select").onchange = (e) => {
      sort = e.target.value;
      render();
    };
  }
  grid.innerHTML =
    list
      .map(
        (b) => `<article>
 <button class="item" data-id="${b.id}">
 <span class="shelf"><span class="book">${cover(b)}</span></span>
 <strong>${b.title}</strong><span class="author">${b.author}</span>
 <span class="cost"><b>${price(b.offers[0][1])}</b><span>${b.offers.length > 1 ? "قارن الأسعار" : "التفاصيل"} ${icon("arrow-left")}</span></span>
 </button>${save(b)}</article>`,
      )
      .join("") ||
    `<div class="empty">${page === "المحفوظات" ? "لم تحفظ أي عنوان بعد." : "لم نجد نتائج مطابقة. جرّب عنوانًا آخر أو اسم المؤلف."}<button data-page="الرئيسية">العودة للرئيسية</button></div>`;
  icons();
}
function detail(b) {
  dialog.innerHTML = `<div class="row"><button aria-label="إغلاق" id="close">${icon("x")}</button>${save(b)}</div>
 <div class="info"><div class="book">${cover(b)}</div><div><small>${b.type} / ${b.category}</small><h2>${b.title}</h2>${b.author}<p>الناشر — ${b.publisher}<br>اللغة — العربية<br><bdi>${b.code ? (b.code.startsWith("978") ? "ISBN " : "GTIN ") + b.code : ""}</bdi></p></div></div>
 <h3>${icon("scale")}${b.offers.length > 1 ? "مقارنة الأسعار" : b.offers[0][1] ? "مكان الشراء" : "النسخة الرقمية"}</h3>
 ${b.offers.map(([name, p, url], i) => `<a href="${url}" target="_blank" rel="noopener">${name} ${!i && b.offers.length > 1 ? "<small>أفضل سعر</small>" : ""}<b>${price(p)}</b>${icon("external-link")}</a>`).join("")}
 ${b.offers[0][1] ? "<p>الأسعار محفوظة من صفحات المتاجر ولا تشمل الشحن. تحقّق من السعر والتوفر قبل الشراء.</p>" : ""}`;
  icons();
  if (!dialog.open) dialog.showModal();
}
document.onclick = (e) => {
  const btn = e.target.closest("button");
  menu.hidden = btn?.id !== "cats" || !menu.hidden;
  $("#cats").setAttribute("aria-expanded", !menu.hidden);
  if (btn?.id === "close" || (e.target === dialog && !dialog.matches(":hover")))
    dialog.close();
  if (!btn) return;
  const { page: p, step, id, save: s } = btn.dataset;
  if (p || btn.id === "brand" || btn.id === "saved")
    go(p || (btn.id === "saved" ? "المحفوظات" : types[0]));
  if (btn.closest("#popular")) go(btn.textContent);
  if (step) {
    offset = (offset + Number(step) + catalog.length) % catalog.length;
    render();
  }
  if (id) detail(catalog.find((b) => b.id === +id));
  if (s) {
    saved = saved.includes(+s) ? saved.filter((x) => x !== +s) : [...saved, +s];
    try {
      localStorage.setItem("saved", JSON.stringify(saved));
    } catch {}
    render();
    if (dialog.open) detail(catalog.find((b) => b.id === +s));
  }
};
$("form").onsubmit = (e) => {
  e.preventDefault();
  go("نتائج البحث", input.value.trim());
  $("main").scrollIntoView({ behavior: "smooth" });
};
input.oninput = () => {
  if (!input.value && page === "نتائج البحث") go(types[0]);
};
document.onkeydown = (e) => {
  if (e.key === "Escape") {
    menu.hidden = true;
    $("#cats").setAttribute("aria-expanded", false);
  }
};
render();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(console.warn);
}
