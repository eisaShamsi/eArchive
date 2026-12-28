import { outlets } from "./community.js";
import librarySources from "./library_sources.json" with { type: "json" };
import { broadcastGroups, broadcastSupports } from "./broadcast.js";
import collections from "./collections.json" with { type: "json" };
import { specialties } from "./specialties.js";
import { countrySources } from "./global.js";
import { archives } from "./archives.js";

import stats from "./index-stats.json" with { type: "json" };
import { partners, libraryInScope } from "./catalogues.js";
import { supports } from "./research.js";

const regions = new Intl.DisplayNames(["ar"], { type: "region" });
const english = new Intl.DisplayNames(["en"], { type: "region" });
const grouped = {
  agda: ["agda", "gulfText"],
  blIndex: ["blIndex", "british"],
  bombay: ["bombay", "guides", "fulltext"],
};
const targets = new Map([...countrySources, ...broadcastGroups]);
for (const [id, entry] of targets)
  if (/^cc[A-Z]{2}$/.test(id)) entry.kinds.push("lawText");
targets.get("frUS").kinds.push("fulltext");
for (const [name, url, , , , kind, code] of archives) {
  if (!kind) continue;
  const key =
    kind === "international"
      ? url.split("/").pop()
      : kind === "partners"
        ? Object.keys(partners).find(
            (id) =>
              partners[id] === name || name.startsWith(partners[id] + " ·"),
          )
        : kind;
  if (!key) continue;
  targets.set(key, {
    name,
    code,
    kinds:
      kind === "international" &&
      collections[key] &&
      (collections[key].length < 4 || collections[key][3] === "texts")
        ? [kind, "fulltext"]
        : kind === "partners" && librarySources[key]
          ? [kind, "libraryIndex", "fulltext"]
          : grouped[kind] || [kind],
  });
}
for (const [id, [code, name]] of Object.entries(stats.institutions)) {
  targets.set(id, { name, code, kinds: ["holdings"] });
}
for (const [id, { country: code, publisher: name }] of Object.entries(
  outlets,
)) {
  if (targets.has(id)) targets.get(id).kinds.push("community");
  else
    targets.set(id, {
      name,
      code,
      kinds: outlets[id].archiveText
        ? ["community", "fulltext"]
        : ["community"],
    });
}
const pressArchives = new Set([
  ...Object.keys(outlets),
  ...Object.keys(librarySources).filter((id) =>
    libraryInScope(id, "community"),
  ),
  ...Object.keys(collections).filter((k) =>
    ["newspaper", "magazine"].includes(collections[k][2]),
  ),
]);
const pressCountries = new Set(
  [...pressArchives].map((id) => targets.get(id)?.code),
);
const countries = new Map(
  [...targets.values()]
    .filter((t) => t.code)
    .map((t) => [t.code, regions.of(t.code)]),
);
export function targetNames(f = {}) {
  return [
    ...(f.countries || []).map((k) => countries.get(k) || k),
    ...(f.archives || []).map((k) => targets.get(k)?.name || k),
  ].join("، ");
}
export function planFor(f = {}) {
  if (!f.archives?.length && !f.countries?.length) return null;
  const plan = new Map();
  for (const [id, t] of targets) {
    if (f.countries?.length && !f.countries.includes(t.code)) continue;
    if (f.archives?.length && !f.archives.includes(id)) continue;
    for (const k of t.kinds) {
      if (!plan.has(k)) plan.set(k, new Set());
      plan.get(k).add(id);
    }
  }
  return plan;
}
const fold = (s) =>
  s
    .normalize("NFKD")
    .replace(/[\p{M}ـ]/gu, "")
    .toLowerCase()
    .trim();
export function setupTargets(enabled) {
  const root = document.querySelector("#targetFilters");
  const selected = { countries: new Set(), archives: new Set() };
  const draw = [];
  const scope = () => document.querySelector("#scope").value;
  const read = () =>
    Object.fromEntries(
      Object.entries(selected)
        .filter(([, s]) => s.size)
        .map(([k, s]) => [k, [...s].sort()]),
    );
  function render() {
    for (const fn of draw) fn();
    const data = read(),
      plan = planFor(data);
    const note = root.querySelector("#targetSummary");
    const missing = (data.archives || []).some(
      (id) =>
        !targets.has(id) ||
        (data.countries && !selected.countries.has(targets.get(id).code)),
    );
    const libraryMatches = (id) =>
      !Object.hasOwn(librarySources, id) || libraryInScope(id, scope());
    const eligible = (k) =>
      enabled(k) &&
      (!plan || [...plan.get(k)].some(libraryMatches)) &&
      supports(k, scope(), "") &&
      (k !== "broadcast" ||
        !plan ||
        [...plan.get(k)].some((id) => broadcastSupports(id, scope()))) &&
      (k !== "international" ||
        !Object.hasOwn(specialties, scope()) ||
        !plan ||
        [...plan.get(k)].some((id) => collections[id]?.[2] === scope())) &&
      (k !== "globalDocs" ||
        scope() !== "report" ||
        !plan ||
        [...(plan.get(k) || [])].some((id) => id.startsWith("wb")));
    const error = missing
      ? "بعض الأرشيفات المختارة خارج الدول المحددة. احذفها أو عدّل الدول."
      : data.archives?.some(
            (id) =>
              !targets.get(id).kinds.some(eligible) ||
              !libraryMatches(id) ||
              (scope() === "community" && !pressArchives.has(id)) ||
              (broadcastGroups.has(id) && !broadcastSupports(id, scope())) ||
              (collections[id] &&
                Object.hasOwn(specialties, scope()) &&
                collections[id][2] !== scope()) ||
              (scope() === "report" &&
                countrySources.has(id) &&
                !id.startsWith("wb")),
          )
        ? "أحد الأرشيفات غير مفعّل أو لا يدعم نوع المادة. اختر جميع المواد أو عدّل الأرشيفات والتضبيطات."
        : plan && ![...plan.keys()].some(eligible)
          ? "لا توجد مصادر مفعّلة لهذا الاختيار. جرّب جميع المواد أو غيّر الدول."
          : "";
    note.textContent =
      error ||
      (scope() === "community"
        ? "اختر بلد صدور الصحيفة أو المجلة. أدخل اسمًا أو عبارة للبحث في الأخبار ونصوص الصفحات التاريخية المتاحة."
        : "") ||
      "تحدّد الدولة مقرّ الأرشيف، أو بلد الوفد أو الدستور أو موضوع الوثائق في المجموعات الدولية. يشمل البحث جميع المصادر المدمجة المفعّلة المطابقة عند ترك الأرشيفات فارغة.";
    return error;
  }
  for (const key of ["countries", "archives"]) {
    const box = root.querySelector("#" + key + "Box"),
      q = box.querySelector("input"),
      list = box.querySelector(".choices"),
      chips = box.querySelector(".chips"),
      set = selected[key];
    const all =
      key === "countries"
        ? [...countries].map(([id, name]) => ({
            id,
            name,
            search: english.of(id),
          }))
        : [...targets].map(([id, t]) => ({
            id,
            name: t.name,
            code: t.code,
            search: countries.get(t.code) || "",
          }));
    const collator = new Intl.Collator("ar");
    all.sort((a, b) => collator.compare(a.name, b.name));
    const title = (id) =>
      key === "countries" ? countries.get(id) : targets.get(id)?.name;
    draw.push(() => {
      const region = new Intl.DisplayNames(
        [document.documentElement.lang || "ar"],
        { type: "region" },
      );
      const filter = fold(q.value),
        nodes = [];
      for (const { id, name, code, search } of all) {
        if (
          scope() === "community" &&
          !set.has(id) &&
          (key === "archives"
            ? !pressArchives.has(id)
            : !pressCountries.has(id))
        )
          continue;
        if (
          key === "archives" &&
          selected.countries.size &&
          !selected.countries.has(code)
        )
          continue;
        const country = key === "countries" ? id : code;
        const local =
          filter && /^[A-Z]{2}$/.test(country) ? region.of(country) : "";
        if (
          filter &&
          !fold([name, search, id, local].join(" ")).includes(filter)
        )
          continue;
        const label = document.createElement("label"),
          input = document.createElement("input");
        input.type = "checkbox";
        input.value = id;
        input.checked = set.has(id);
        label.append(
          input,
          document.createTextNode(
            name +
              (key === "archives" && search && !name.includes(search)
                ? " · " + search
                : ""),
          ),
        );
        nodes.push(label);
      }
      const top = list.scrollTop;
      list.replaceChildren(
        ...(nodes.length ? nodes : ["لا توجد خيارات مطابقة"]),
      );
      list.scrollTop = top;
      chips.replaceChildren(
        ...[...set].map((id) => {
          const b = document.createElement("button");
          b.type = "button";
          if (key === "countries") b.dataset.region = id;
          b.textContent = (title(id) || id) + " ×";
          b.onclick = () => {
            set.delete(id);
            render();
          };
          return b;
        }),
      );
      box.querySelector("output").textContent = set.size + " / " + nodes.length;
    });
    q.oninput = () => {
      list.scrollTop = 0;
      render();
    };
    list.onchange = (e) => {
      const { value, checked } = e.target;
      checked ? set.add(value) : set.delete(value);
      render();
      list
        .querySelector('input[value="' + value + '"]')
        ?.focus({ preventScroll: true });
    };
    box.querySelector(".resetTargets").onclick = () => {
      q.value = "";
      set.clear();
      render();
    };
  }
  document.querySelector("#scope").addEventListener("change", render);
  render();
  return {
    read,
    validate: render,
    restore(f = {}) {
      for (const [key, set] of Object.entries(selected)) {
        set.clear();
        for (const id of f[key] || []) set.add(id);
      }
      for (const input of root.querySelectorAll('input[type="search"]'))
        input.value = "";
      render();
    },
  };
}
