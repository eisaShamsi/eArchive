import { resultSummary } from "./result-summary.js";
import { citationButton } from "./citations.js";
import { attachSummary, setupSummaries } from "./summary-language.js";
import { libraryActions } from "./research-library.js";
import { setupUILanguage } from "./ui-language.js";
import { buildLabel } from "./build-info.js";
import "@fontsource-variable/vazirmatn";
import {
  createIcons,
  Search,
  ArrowLeft,
  BookOpen,
  SlidersHorizontal,
  X,
  MapPin,
  Newspaper,
  Info,
  Download,
  Plus,
  ExternalLink,
  Copy,
} from "lucide";
import "./search-scope.css";
import "./cross-check.css";
import { showViewer, searchHeading } from "./position-links.js";
import { attachRecentQueries } from "./recent-queries.js";
import { referencesFor } from "./planning-references.js";
import { literatureRequest } from "./search-intent.js";
import { languageName, languageOptions, matches } from "./advanced.js";
import { referenceButton } from "./reference-button.js";
import { renderCrossCheck } from "./cross-check.js";
import { analyze } from "./pilot-intent.js";
import {
  focuses,
  rankByIntent,
  rankExcerpts,
  explore,
} from "./semantic-search.js";
import {
  createPilot,
  byVolume,
  volumeRows,
  material,
  citation,
  ris,
} from "./pilot-search.js";
const $ = (s) => document.querySelector(s);
const recentQueries = attachRecentQueries($("#query"));
const crossCheck = document.createElement("div");
crossCheck.id = "pilotCrossCheck";
crossCheck.hidden = true;
$("#results").before(crossCheck);
const icons = () =>
  createIcons({
    icons: {
      Search,
      ArrowLeft,
      BookOpen,
      SlidersHorizontal,
      X,
      MapPin,
      Newspaper,
      Info,
      Download,
      Plus,
      ExternalLink,
      Copy,
    },
  });
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const link = (url, text) =>
  `<a target="_blank" rel="noopener noreferrer" href="${esc(url)}">${text}</a>`;
const icon = (name) => `<i data-lucide="${name}"></i>`;
const fmt = (n) => n.toLocaleString("en-US");
const tool = createPilot();
for (const code of languageOptions)
  $("#publicationLanguage").add(new Option(languageName(code), code));
const focusNames = new Map(focuses);
for (const [key, name] of focuses)
  $("#questionFocus").add(new Option(name, key));
let release,
  active,
  historyRecord,
  question = "",
  papers = [],
  gulf = [],
  shown = 0,
  searchGroups = [];
const names = new Intl.DisplayNames(["ar"], { type: "region" });
const place = (c) => (c ? names.of(c) : "");
async function setup() {
  const data = await tool.manifest();
  if (release) return;
  release = data;
  $("#appVersion").textContent = buildLabel();
  $("#counts").innerHTML =
    `عيّنة البحث · <b>${fmt(data.pages)}</b> صفحة من <b>${fmt(data.volumes.length)}</b> مادة · <b>${fmt(data.sources)}</b> مجموعة من <b>${data.countries}</b> دولة وإقليماً`;
  $("#summary").textContent =
    `إصدار العيّنة ${data.version}. تضمّ كل صورة مدرجة ${data.minLength} كلمات مفهرسة مختلفة على الأقل، وقد نختار بعض الصور من المجلد. التصنيف والبلد بحسب المجموعة. المواد مستضافة لدى أرشيف الإنترنت، وملحق الخليج منفصل عن هذه الأعداد.`;
  // The sampled pages are a subset of the scans in each bound volume.
  fetch("./indices/pilot/locations.json")
    .then((r) => r.json())
    .then(({ coverage }) => {
      if (coverage?.version !== data.version) return;
      $("#summary").append(
        " تتوفر إحداثيات لكلمة واحدة على الأقل في " +
          fmt(coverage.pages) +
          " صورة من العيّنة. يتيح العارض البحث أيضاً في بقية الصور المفهرسة داخل المادة نفسها.",
      );
    })
    .catch(() => {});
  const codes = [
    ...new Set(data.volumes.map((v) => v.country).filter(Boolean)),
  ].sort((a, b) => place(a).localeCompare(place(b), "ar"));
  for (const c of codes) $("#country").add(new Option(place(c), c));
}
const provenance = new WeakMap();
function addGroup(g = { term: "", aliases: [] }) {
  const el = document.createElement("div");
  el.className = "group";
  const {
    historical,
    place,
    entity,
    links,
    source,
    authorityAliases,
    ambiguous,
    exact,
  } = g;
  provenance.set(el, {
    historical,
    place,
    entity,
    links,
    source,
    authorityAliases,
    ambiguous,
    exact,
  });
  const refs = [];
  if (/^\d+$/.test(g.place))
    refs.push(link("https://www.geonames.org/" + g.place + "/", "GeoNames ↗"));
  if (/^Q\d+$/.test(g.entity))
    refs.push(
      link("https://www.wikidata.org/wiki/" + g.entity, "ويكي بيانات ↗"),
    );
  for (const [i, url] of (g.links || []).entries()) {
    if (/^https:\/\/(?:archive\.org|agda\.ae)\//.test(url))
      refs.push(link(url, "الشاهد " + (i + 1) + " ↗"));
  }
  el.innerHTML = `<div class="bar"><span>الموضوع</span><button type="button" class="delete" aria-label="حذف الموضوع">${icon("x")} حذف</button></div>
 <label><input required type="text" aria-label="الموضوع" maxlength="200" dir="auto" value="${esc(g.term)}"></label>
 <label>تسميات بديلة تفصل بينها علامة |<textarea rows="${Math.min(4, Math.max(2, Math.ceil(g.aliases.join(" | ").length / 26)))}" dir="auto" maxlength="900">${esc(g.aliases.join(" | "))}</textarea></label>
 <div class="origin">${g.historical?.length ? `<small>من الأسماء التاريخية · ${g.historical.map((t) => "<bdi>" + esc(t) + "</bdi>").join("، ")}</small>` : ""}
 ${g.source ? `<small>${esc(g.source)}</small>` : ""}
 ${refs.join(" · ")}</div>`;
  el.querySelector(".delete").onclick = () => {
    el.remove();
    changed();
  };
  el.oninput = () => {
    provenance.delete(el);
    el.querySelector(".origin").hidden = true;
  };
  $("#groups").append(el);
}
function expanded(on) {
  $("#refine").classList.toggle("open", on);
  $("#expand").textContent = on ? "طيّ" : "تعديل";
  $("#expand").setAttribute("aria-expanded", String(on));
}
let requestedEvent;
function fill(plan) {
  requestedEvent = plan.event;
  $("#groups").replaceChildren();
  plan.groups.forEach(addGroup);
  if (!plan.groups.length) addGroup();
  $("#questionFocus").value = plan.focus || "";
  $("#within").value = plan.within || "";
  $("#publicationLanguage").value = plan.language || "";
  $("#from").value = plan.from || "";
  $("#to").value = plan.to || "";
  $("#notes").innerHTML = plan.notes
    .map((n) => "<p>" + esc(n) + "</p>")
    .join("");
  $("#types").innerHTML = Object.entries(material)
    .map(
      ([id, label]) =>
        `<label class="opt"><input type="checkbox" value="${id}" ${(!plan.types.length || plan.types.includes(id)) && !plan.excludeTypes.includes(id) ? "checked" : ""}>${label}</label>`,
    )
    .join("");
  $("#country").value = "";
  $("#supplement").checked = true;
  updateSupplement();
  $("#warning").textContent = "";
  expanded(!plan.groups.length);
  icons();
}
function changed() {
  $("#warning").textContent = "لم تُطبّق تعديلاتك بعد.";
  updateSupplement();
}
function year(id) {
  const val = $(id)
    .value.trim()
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15));
  if (!val) return;
  if (!/^\d{3,4}$/.test(val) || +val === 0)
    throw Error("أدخل سنة من ثلاث أو أربع خانات.");
  return +val;
}
function read() {
  const groups = [...document.querySelectorAll(".group")].map((el) => ({
    ...provenance.get(el),
    term: el.querySelector("input").value.trim(),
    aliases: [
      ...new Set(
        el
          .querySelector("textarea")
          .value.split("|")
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    ],
  }));
  if (!groups.length || groups.some((g) => !/[\p{L}\p{N}]/u.test(g.term)))
    throw Error("أدخل موضوعاً واحداً على الأقل وتحقّق من الحقول الفارغة.");
  if (groups.length > 6 || groups.some((g) => g.aliases.length > 12))
    throw Error("الحد الأقصى ستة موضوعات و12 تسمية بديلة لكل موضوع.");
  const from = year("#from"),
    to = year("#to");
  if (from > to) throw Error("سنة البداية تتجاوز سنة النهاية.");
  const types = [...document.querySelectorAll("#types :checked")].map(
    (el) => el.value,
  );
  if (!types.length) throw Error("اختر نوع مادة واحداً على الأقل.");
  return {
    groups,
    types,
    from,
    to,
    event:
      $("#questionFocus").value === "chronology" &&
      [...document.querySelectorAll(".group")].every((el) => provenance.has(el))
        ? requestedEvent
        : undefined,
    focus: $("#questionFocus").value,
    country: $("#country").value,
    language: $("#publicationLanguage").value,
    within: $("#within").value.trim(),
    supplement: $("#supplement").checked && !$("#supplement").disabled,
  };
}
const labelHit = (h) =>
  (h.folio ? "الورقة " + esc(h.folio) + " · " : "") +
  (h.volume.gulf && !h.folio ? "الصفحة " : "الصورة ") +
  h.page;
// Avoid importing the settings page and its engines into the research bundle.
function autoPreview() {
  try {
    return (
      JSON.parse(localStorage.getItem("ear-settings"))?.sourcePreview !== false
    );
  } catch {
    return true;
  }
}
function updatePreviewMode() {
  document.body.classList.toggle("clickToPreview", autoPreview());
}
updatePreviewMode();
window.addEventListener("pageshow", updatePreviewMode);
window.addEventListener("storage", updatePreviewMode);
function evidence(hit, n) {
  const words = hit.labels
    .map((label) => "<bdi>" + esc(label) + "</bdi>")
    .join(" + ");
  return `<div class="match" data-hit="${n}"><div>${hit.volume.gulf ? "عبارة في النص" : "كلمات في الصورة نفسها"} · ${words}</div>
 ${hit.context?.length ? `<small class="context">من كلمات السياق · ${hit.context.map((v) => "<bdi>" + esc(v) + "</bdi>").join("، ")}</small>` : ""}
 ${hit.excerpt ? `<p dir="auto">${esc(hit.excerpt)}</p>` : ""}</div>
 <div class="actions"><button type="button" class="seePositions" data-position="${n}">${icon("search")} ${hit.volume.gulf && !hit.folio ? "مواضع النص" : "تأشير المواضع"}</button>
 ${link(hit.url, "فتح " + labelHit(hit) + " " + icon("external-link"))}
 <button type="button" data-copy="${n}">${icon("copy")} نسخ الإحالة</button>
 <button type="button" data-ris="${n}">${icon("download")} RIS</button></div>
 ${hit.licensed ? '<p class="credit" dir="ltr">British Library, India Office Records via Qatar Digital Library · ' + link("https://www.nationalarchives.gov.uk/doc/open-government-licence/version/2/", "Open Government Licence v2.0") + "</p>" : ""}`;
}
function appendEvidence(parent, hit, n) {
  parent.insertAdjacentHTML("beforeend", evidence(hit, n));
  const { volume, page, folio, url } = hit;
  parent
    .querySelector(`[data-ris="${n}"]`)
    .after(libraryActions({ volume, page, folio, url }));
}
function card(item) {
  const groups = searchGroups,
    submitted = question;
  const { volume: v, pages } = item;
  const el = document.createElement("article");
  el.className = "card";
  el.innerHTML = `<div class="tagline"><span class="type">${material[v.type]}</span><bdi data-ui-text>${esc(v.year || "دون تاريخ")}</bdi><span data-region="${esc(v.country)}">${esc(place(v.country))}</span>
 <span>${pages.length > 1 ? "مواضع المطابقة · " + fmt(pages.length) : "موضع واحد"}</span></div>
 <h3 dir="auto"><a class="resultTitle" href="${esc(pages[0].url)}" target="_blank" rel="noopener noreferrer">${esc(v.title)}</a></h3><div class="meta">${esc(v.repository)} · <bdi>${esc(v.id)}</bdi></div>`;
  el.append(
    resultSummary({
      ...v,
      format: v.type,
      source: v.repository,
      reference: v.id,
      passages: pages.map(({ page, term }) => ({ page, term })),
    }),
  );
  appendEvidence(el, pages[0], 0);
  if (pages.length > 1) {
    const more = document.createElement("details");
    more.className = "morePages";
    more.innerHTML =
      "<summary>بقية المواضع في هذه المادة (" +
      fmt(pages.length - 1) +
      ")</summary>";
    let i = 1;
    const next = document.createElement("button");
    next.textContent = "عرض مواضع أخرى";
    function append() {
      const until = Math.min(i + 8, pages.length);
      next.remove();
      for (; i < until; i++) appendEvidence(more, pages[i], i);
      if (i < pages.length) more.append(next);
      icons();
    }
    more.ontoggle = () => {
      if (more.open && i === 1) append();
    };
    next.onclick = append;
    el.append(more);
  }
  el.onclick = async (e) => {
    const btn = e.target.closest("button");
    if (!btn) {
      if (
        e.target.closest(
          "summary, a:not(.resultTitle), .actions, textarea, .credit",
        ) ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey ||
        !autoPreview() ||
        (e.detail > 0 && !window.getSelection()?.isCollapsed)
      )
        return;
      e.preventDefault();
      const index = e.target.closest("[data-hit]")?.dataset.hit ?? "0";
      const action = el.querySelector('[data-position="' + index + '"]');
      return showViewer(action, pages[index], groups, submitted);
    }
    if (btn.dataset.position !== undefined)
      return showViewer(btn, pages[btn.dataset.position], groups, submitted);
    if (btn.dataset.ris !== undefined) {
      const hit = pages[btn.dataset.ris];
      download(
        ris(hit),
        "eArchive-" + v.id.replace(/[^\w.-]/g, "-") + "-" + hit.page + ".ris",
        "application/x-research-info-systems",
      );
    }
    if (btn.dataset.copy !== undefined) {
      const ref = citation(pages[btn.dataset.copy]);
      try {
        await navigator.clipboard.writeText(ref);
        btn.textContent = "نُسخت الإحالة";
      } catch {
        const box = document.createElement("textarea");
        box.className = "copyText";
        box.readOnly = true;
        box.setAttribute("aria-label", "إحالة لنسخها");
        box.value = ref;
        btn.parentElement.after(box);
        box.select();
      }
    }
  };
  return el;
}
function download(data, name, mime) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(
    new Blob([data], { type: mime + ";charset=utf-8" }),
  );
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
}
function appendResults() {
  for (const item of papers.slice(shown, shown + 10))
    $("#results").append(card(item));
  shown += 10;
  $("#more").hidden = shown >= papers.length;
  icons();
}
function results(question, plan, hits, additional, failures, sampleFailed) {
  // An archival citation is stronger evidence for an alias than scattered
  // OCR tokens. Promote only pages that independently passed every filter.
  const witnesses = new Set(plan.groups.flatMap((g) => g.links || []));
  if (witnesses.size && plan.focus)
    for (const list of [hits, additional])
      list.sort(
        (a, b) => Number(witnesses.has(b.url)) - Number(witnesses.has(a.url)),
      );
  searchGroups = plan.groups;
  papers = byVolume(hits);
  gulf = byVolume(additional);
  shown = 0;
  // One witness per volume. Keep all snippets searchable when the
  // researcher tests a narrower claim. Exclude suggested readings.
  const records = volumeRows([...gulf, ...papers]);
  if (records.length) {
    crossCheck.hidden = false;
    renderCrossCheck(crossCheck, question, records, {
      groups: plan.groups,
      event: plan.event,
      partial: failures.length > 0,
    });
  }
  // Separate the user's literal terms from translatable labels and counts.
  const digest = $("#digest");
  digest.replaceChildren();
  function addPart(text, data = {}, separator = " · ") {
    if (!text) return;
    if (digest.childNodes.length) digest.append(separator);
    const span = document.createElement("span");
    span.textContent = text;
    Object.assign(span.dataset, data);
    digest.append(span);
    return span;
  }
  for (const group of plan.groups) {
    const term = addPart(group.term);
    if (term) {
      term.translate = false;
      term.dir = "auto";
    }
    if (group.aliases.length)
      addPart("(" + group.aliases.length + " بدائل)", {}, " ");
  }
  if (plan.focus) addPart(focusNames.get(plan.focus));
  if (plan.from || plan.to)
    addPart((plan.from || "…") + "–" + (plan.to || "…"));
  if (plan.types.length < Object.keys(material).length)
    for (const [i, t] of plan.types.entries())
      addPart(material[t], {}, i ? "، " : " · ");
  if (plan.language)
    addPart(languageName(plan.language), { language: plan.language });
  if (plan.country) addPart(place(plan.country), { region: plan.country });
  if (plan.within) addPart(plan.within).translate = false;
  const references =
    plan.groups.length === 1 &&
    plan.groups[0].aliases.length &&
    !plan.focus &&
    !plan.country &&
    !plan.within &&
    !/["«»“”]/.test(question)
      ? referencesFor(plan.groups[0].term).filter(
          (r) =>
            plan.types.includes(
              r.format === "journal" ? "magazine" : r.format,
            ) &&
            matches(r, {
              from: plan.from,
              to: plan.to,
              language: plan.language,
            }),
        )
      : [];
  const totals = [];
  if (references.length)
    totals.push("المراجع المختارة " + fmt(references.length));
  if (!sampleFailed)
    totals.push(
      "العيّنة · عدد الصفحات " +
        fmt(hits.length) +
        " · عدد المواد " +
        fmt(papers.length),
    );
  if (plan.language && !sampleFailed) {
    const known = release.volumes.filter((v) => v.language).length;
    totals.push(
      "اللغة موثّقة لـ " +
        fmt(known) +
        " من " +
        fmt(release.volumes.length) +
        " مادة في العيّنة",
    );
  }
  if (additional.length)
    totals.push(
      "ملحق الخليج · عدد الصفحات " +
        fmt(additional.length) +
        " · عدد الملفات " +
        fmt(gulf.length),
    );
  $("#status").textContent = totals.join("  |  ") || "نتائج العيّنة غير متاحة";
  if (!sampleFailed && !/["«»“”]/.test(question))
    offerSuggestions(plan, hits, active.signal);
  const root = $("#results");
  root.replaceChildren();
  const heading = (t) => {
    const h = document.createElement("h3");
    h.className = "sectionTitle";
    h.textContent = t;
    root.append(h);
  };
  if (references.length) {
    heading("كتب ومراجع مختارة للموضوع");
    const item = (r) =>
      `<li>${link(r.url, "<bdi>" + esc(r.title) + "</bdi>")}<small><bdi>${esc(r.author)}</bdi> · ${r.year} · <bdi>${esc(r.source)}</bdi></small><span class="referenceSummary" translate="no"></span></li>`;
    const preview = 3;
    root.insertAdjacentHTML(
      "beforeend",
      `<p class="caption">هذه مراجع مقترحة لدراسة الموضوع. يُحسب عدد صفحات العيّنة بشكل مستقل.</p>
      <div class="readingList"><ol>${references.slice(0, preview).map(item).join("")}</ol>
      ${references.length > preview ? `<details><summary>عرض بقية المراجع (${fmt(references.length - preview)})</summary><ol start="${preview + 1}">${references.slice(preview).map(item).join("")}</ol></details>` : ""}</div>`,
    );
    root.querySelectorAll(".referenceSummary").forEach((el, i) => {
      attachSummary(el, references[i]);
      el.after(libraryActions(references[i]));
    });
    root.append(
      citationButton(references, true),
      referenceButton(references, "تنزيل المراجع المختارة"),
    );
  }
  if (literatureRequest(question) && !plan.country && !plan.within) {
    const params = new URLSearchParams({ q: question });
    for (const key of ["from", "to", "language"])
      if (plan[key]) params.set(key, plan[key]);
    root.insertAdjacentHTML(
      "beforeend",
      `<p><a href="./search.html?${esc(params.toString())}">ابحث عن الطلب الأصلي في فهارس الكتب والمراجع</a></p>`,
    );
  }
  if (gulf.length) {
    heading("ملحق وثائق الخليج");
    gulf.forEach((file) => root.append(card(file)));
  }
  if (papers.length) {
    heading("صفحات العيّنة · حسب الصلة");
    root.insertAdjacentHTML(
      "beforeend",
      '<p class="caption">تحقّق من سياق الكلمات في الصورة الأصلية، فقد تَرِد في مقالات متفرقة.</p>',
    );
  } else if (!gulf.length && !failures.length)
    heading("لم نجد تطابقاً في العيّنة. جرّب تعديل الأسماء أو توسيع الفترة.");
  appendResults();
  historyRecord = {
    question,
    plan,
    ...(references.length ? { references } : {}),
    release: release?.version,
    retrieved: new Date().toISOString(),
    warnings: [
      ...Array.from(
        document.querySelectorAll("#notes p"),
        (el) => el.textContent,
      ),
      ...failures,
    ],
    items: [...gulf, ...papers].map(({ volume, pages }) => ({
      volume,
      pages: pages.map(({ page, labels, url, folio, context }) => ({
        context,
        page,
        labels,
        url,
        folio,
      })),
    })),
  };
  $("#save").disabled =
    sampleFailed && !additional.length && !references.length;
}
function offerSuggestions(plan, hits, signal) {
  const section = $("#similar"),
    output = $("#suggestions");
  section.hidden = false;
  section.ontoggle = async () => {
    if (!section.open || output.childNodes.length) return;
    output.textContent = "جارٍ مقارنة سياق الصفحات…";
    try {
      const { items, unknown } = await explore(
        plan,
        hits,
        release,
        tool.positions(),
        signal,
      );
      signal.throwIfAborted();
      if (!items.length) {
        output.textContent = unknown
          ? "لا تتوفر بيانات دلالية كافية لكل موضوع. جرّب تسمية أخرى."
          : "لم نجد صفحات إضافية قريبة ضمن هذا النطاق.";
        return;
      }
      output.innerHTML = items
        .map(
          ({ volume, page, url }) =>
            `<div>${link(url, "<bdi>" + esc(volume.title) + "</bdi> ↗")}<small>${esc(volume.repository)} · ${esc(volume.year)} · الصورة ${page}</small></div>`,
        )
        .join("");
    } catch {
      if (signal.aborted) return;
      output.textContent = "تعذّر تحميل بيانات التشابه. يمكنك إعادة المحاولة.";
      const retry = document.createElement("button");
      retry.textContent = "إعادة المحاولة";
      retry.onclick = () => {
        output.replaceChildren();
        section.ontoggle();
      };
      output.append(retry);
    }
  };
}
async function run(str, manual) {
  if (!str) return;
  const request = new AbortController();
  active?.abort();
  active = request;
  const signal = request.signal;
  $("#save").disabled = true;
  $("#feedback").textContent = "جارٍ تحليل السؤال والبحث في الصفحات…";
  $("#welcome").hidden = true;
  $("#workspace").hidden = false;
  $("#resultScope").hidden = false;
  $("#resultScope").innerHTML = searchHeading(str);
  $("#results").replaceChildren();
  crossCheck.hidden = true;
  crossCheck.replaceChildren();
  $("#similar").hidden = true;
  $("#similar").open = false;
  $("#similar").ontoggle = null;
  $("#suggestions").replaceChildren();
  $("#status").textContent = "";
  $("#digest").textContent = "";
  $("#more").hidden = true;
  $("#warning").textContent = "";
  try {
    if (!manual) {
      const plan = await analyze(str, signal);
      signal.throwIfAborted();
      fill(plan);
      question = str;
      if (!plan.groups.length) {
        $("#feedback").textContent =
          "حدّد موضوع البحث أو اختصر العبارة ثم أعد البحث.";
        return;
      }
    }
    let plan;
    try {
      plan = manual || read();
    } catch (err) {
      $("#warning").textContent = err.message;
      expanded(true);
      $("#feedback").textContent = "راجع شروط البحث.";
      return;
    }
    const [sample, extra] = await Promise.allSettled([
      setup().then(() => tool.search(plan, signal)),
      plan.supplement && plan.types.includes("records")
        ? import("./pilot-gulf.js").then((m) => m.gulfSupplement(plan, signal))
        : Promise.resolve({ hits: [] }),
    ]);
    signal.throwIfAborted();
    const failures = [];
    if (sample.status === "rejected")
      failures.push("تعذّر تحميل فهرس العيّنة. أعد البحث عند استعادة الاتصال.");
    if (extra.status === "rejected" || extra.value?.partial)
      failures.push("تعذّر فحص بعض وثائق الخليج.");
    let hits = sample.value || [];
    if (plan.focus && hits.length) {
      try {
        hits = await rankByIntent(hits, plan.focus, release, signal);
      } catch {
        signal.throwIfAborted();
        failures.push(
          "تعذّر تحميل الترتيب الدلالي للعيّنة. رُتّبت النتائج بحسب الكلمات.",
        );
      }
    }
    signal.throwIfAborted();
    $("#feedback").textContent = failures.join(" ");
    results(
      question,
      plan,
      hits,
      rankExcerpts(extra.value?.hits || [], plan.focus),
      failures,
      sample.status === "rejected",
    );
    if (manual) {
      expanded(false);
      $("#resultScope").scrollIntoView({ block: "start" });
    }
  } catch {
    if (signal.aborted) return;
    $("#feedback").textContent =
      "تعذّر إتمام البحث. تحقّق من الاتصال وأعد المحاولة.";
  }
}
$("#refine").oninput = changed;
$("#refine").onsubmit = (e) => {
  e.preventDefault();
  try {
    const plan = read();
    run(question, plan);
  } catch (err) {
    $("#warning").textContent = err.message;
    expanded(true);
  }
};
function updateSupplement() {
  $("#supplement").disabled =
    !!$("#country").value || !$('#types input[value="records"]:checked');
}
$("#how").onclick = () => $("#guide").showModal();
$("#close").onclick = () => $("#guide").close();
$("#expand").onclick = () => expanded(!$("#refine").classList.contains("open"));
$("#reset").onclick = () => run(question);
$("#add").onclick = () => {
  if ($(".group") && document.querySelectorAll(".group").length >= 6) {
    $("#warning").textContent = "يمكن اختيار ستة موضوعات في المرة الواحدة.";
    return;
  }
  addGroup();
  changed();
  icons();
  $("#groups").lastElementChild.querySelector("input").focus();
};
$("#more").onclick = appendResults;
$("#save").onclick = () =>
  download(
    JSON.stringify(historyRecord, null, 2),
    "eArchive-search-" + release?.version + ".json",
    "application/json",
  );
function ask(s, remember = true) {
  s = s.trim().slice(0, 300);
  if (!s) return;
  if (remember) recentQueries.record(s);
  $("#query").value = s;
  // Only explicit deep links carry a query. Keep typed questions out of the URL.
  if (
    location.hash &&
    new URLSearchParams(location.hash.slice(1)).get("q") !== s
  )
    history.replaceState(null, "", location.pathname);
  run(s);
}
$("#question").onsubmit = (e) => {
  e.preventDefault();
  ask($("#query").value);
};
document.querySelectorAll(".examples button,[data-query]").forEach((b) => {
  const example = b.dataset.query || b.textContent;
  b.onclick = () => ask(example);
});
icons();
setup().catch(() => {
  $("#counts").textContent = "تعذّر تحميل بيانات العيّنة.";
});
function openQuery() {
  const s = new URLSearchParams(location.hash.slice(1)).get("q");
  if (s) ask(s, false);
}
window.addEventListener("hashchange", openQuery);
openQuery();

setupUILanguage();
setupSummaries();
