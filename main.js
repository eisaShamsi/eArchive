import "./about.css";
import publisherLogo from "./edevelopment.svg";
import { resultSummary } from "./result-summary.js";
import { offerSummaryLookup } from "./lookup-summary.js";
import { citationButton } from "./citations.js";
import {
  attachSummary,
  clearSummaries,
  setupSummaries,
} from "./summary-language.js";
import { searchSubjects } from "./comparison-subject.js";
import { renderCrossCheck } from "./cross-check.js";
import "./cross-check.css";
import {
  familyAliases,
  familyFields,
  familyRequest,
  familyTypes,
  familySpellings,
} from "./family-query.js";
import { familyMatcher, familyLabel } from "./genealogy.js";
import { authorityFor } from "./name-authority.js";
import { setupUILanguage, ui } from "./ui-language.js";
import { pausedUntil } from "./catalogue-request.js";
import { buildLabel } from "./build-info.js";
import { attachSourcePreview } from "./source-preview.js";
import "./search-scope.css";
import {
  attachSourceViewer,
  searchHeading,
  sourceLabels,
} from "./position-links.js";
import { indexedPages, searchPages, pageLinks } from "./gulf-pages.js";
import { attachRecentQueries } from "./recent-queries.js";
import { bibliography } from "./bibliography.js";
import { setupLibrary, libraryActions } from "./research-library.js";
import { referenceButton } from "./reference-button.js";
import { referencesFor } from "./planning-references.js";
import { decompose, discover } from "./discovery.js";
import { rankResults } from "./context-ranking.js";
import concepts from "./semantic-concepts.json" with { type: "json" };
import { readingPlan, readingEngines, qualify, readLocal } from "./reading.js";
import { classifyFile } from "./file-media.js";
import {
  searchIntent,
  literatureRequest,
  intentRank,
  titleMatches,
  fold as foldIntent,
  subjectLabels,
} from "./search-intent.js";
import { domainIcons, materialMark } from "./material-icons.js";
import { broadcastRequests } from "./broadcast.js";
import { suggestions } from "./specialties.js";
import { mediaExamples } from "./media.js";
import { setupTargets, planFor, targetNames } from "./targets.js";
import {
  fields,
  ranges,
  readFilters,
  languageName,
  describe,
  matches as matchesFilters,
} from "./advanced.js";
import { setupIndexing } from "./indexing.js";
import { coverage, localKinds } from "./federation.js";
import { setupAcademic, showAcademicMatches } from "./academic-view.js";
import { setupArchives } from "./archive-view.js";
import { shops } from "./shops.js";
import { groupOffers, lookupTitle, sameBook } from "./comparison.js";
import { scopes, supports } from "./research.js";
import {
  records,
  keyFor,
  initializeHistory,
  saveSearch,
  forgetSearch,
  historyPanel,
} from "./search-history.js";
import { convert, display, refreshRates, rateDate } from "./currency.js";
import saidia from "./saidia.json";
import { storage as localStorage } from "./storage.js";
import { marketplace } from "./markets.js";
import "@fontsource-variable/vazirmatn";
import "@fontsource/amiri/700.css";
import {
  createIcons,
  createElement,
  SlidersHorizontal,
  Bookmark,
  Search,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  X,
  ExternalLink,
  Scale,
  Sparkles,
  Settings,
} from "lucide";
import { prefs, setup } from "./settings.js";
import {
  esc,
  safe,
  link,
  merge,
  mergeSummary,
  normalize,
  search,
  crossCheckRows,
} from "./sources.js";
import originalBooks from "./catalog.json";
import { featuredBooks, highlights, matchesFeaturedBook } from "./featured-books.js";
const catalog = [...featuredBooks, ...originalBooks];
const shelf = [
  ...highlights,
  ...originalBooks,
  ...featuredBooks.filter((b) => !highlights.includes(b)),
];
catalog.forEach((book) => book.offers.sort((a, b) => a[1] - b[1]));
const icons = () =>
  createIcons({
    icons: {
      SlidersHorizontal,
      Bookmark,
      Search,
      ArrowLeft,
      ArrowRight,
      ChevronDown,
      X,
      ExternalLink,
      Scale,
      Sparkles,
      Settings,
    },
  });
const $ = (s) => document.querySelector(s);
const brandMarkup = $("#brand").innerHTML;
const icon = (name) => `<i data-lucide="${name}"></i>`;
const nav = $("nav"),
  grid = $("#grid"),
  input = $("#hero input"),
  dialog = $("dialog");
const recentQueries = attachRecentQueries(input);
const pilotURL = (text) =>
  "./research.html" + (text ? "#q=" + encodeURIComponent(text) : "");
function syncPilotLink() {
  for (const link of document.querySelectorAll(".pilotLink, #searchTexts"))
    link.href = pilotURL(input.value.trim());
}
const types = ["الرئيسة", "الكتب", "المجلات", "المطبوعات"];
const categories = [...new Set(catalog.map((b) => b.category))];
nav.innerHTML =
  `<button data-page="الرئيسة">الرئيسة</button>
  <a href="#archives">دليل الأرشيفات</a>
  <a href="#academic">الأرشيف الأكاديمي</a>
  <a href="#library">مكتبة الباحث</a>
  <a href="#indexing">حالة الفهرسة</a>` +
  `<div class="menu"><button id="cats" aria-expanded="false">التصنيفات ${icon("chevron-down")}</button><div hidden>${[...types.slice(1), ...categories].map((t) => `<button data-page="${t}">${t}</button>`).join("")}</div></div><button id="navAbout">حول</button>`;
const menu = $(".menu div");
const onPanel = () =>
  ["#archives", "#settings", "#indexing", "#library"].includes(location.hash) ||
  /^#academic(?:\?|$)/.test(location.hash);
let page = types[0],
  q = "",
  intent = null,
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
const library = Object.entries(saidia).map(
  ([id, [title, category, path, details]]) =>
    normalize({
      title,
      category,
      ...details,
      source: "المكتبة السعيدية",
      language: "العربية",
      url: "https://alsaidia.com/node/" + id,
      cover: "https://alsaidia.com" + path,
    }),
);
const terms = (t) =>
  norm(t)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
function relevance(book, query) {
  const title = terms(book.title),
    author = terms(book.author);
  if (title === query || book.code === query) return 0;
  if (title.startsWith(query + " ")) return 1;
  if (title.includes(query) || author.includes(query)) return 2;
  return query.split(" ").every((w) => (title + " " + author).includes(w))
    ? 3
    : 4;
}
const value = ([, p, , c]) => convert(p, c, prefs.currency);
const price = (p, c = "AED") => {
  if (p == null) return "السعر غير متاح";
  if (p === 0) return "مجاني";
  const converted = convert(p, c, prefs.currency);
  return converted == null
    ? esc(display(p, c))
    : display(converted, prefs.currency);
};
const compare = (a, b, direction = 1) => {
  const x = value(a),
    y = value(b);
  if (a[1] == null || b[1] == null)
    return Number(a[1] == null) - Number(b[1] == null);
  if (x == null || y == null)
    return x == null && y == null
      ? a[3].localeCompare(b[3]) || (a[1] - b[1]) * direction
      : Number(x == null) - Number(y == null);
  return (x - y) * direction;
};
function best(offer, all) {
  const peers = all.filter(
    (o) =>
      !o[5] &&
      o[6] === offer[6] &&
      (o[3] === offer[3] || (value(o) != null && value(offer) != null)),
  );
  return (
    offer[1] != null &&
    !offer[5] &&
    peers.some((o) => compare(o, offer) > 0) &&
    !peers.some((o) => compare(o, offer) < 0)
  );
}
const money = (b) =>
  b.offers.filter((o) => o[1] != null).sort((a, b) => compare(a, b));
const first = (b) => money(b)[0] || [];
const stamp = (t) =>
  Number.isFinite(Date.parse(t))
    ? new Date(t).toLocaleString("ar-AE", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "سعر أرشيفي";
const links = (query) =>
  prefs.engines
    .filter((e) => e.enabled && e.kind === "link")
    .map((e) => [e.name, link(e, query)]);
const anchors = (items) =>
  items
    .map(
      ([name, url]) =>
        `<a target="_blank" rel="noopener noreferrer" href="${esc(safe(url))}">${esc(name)} ${icon("external-link")}</a>`,
    )
    .join("");
function cover(b) {
  if (b.id === 720) return '<div class="paper">سجل القراءة<br>✦</div>';
  const local = typeof b.id === "number";
  const src = local
    ? "./" + b.id + (b.id === 719 ? ".webp" : ".jpg")
    : safe(b.cover);
  const fallback =
    materialMark(b) || `<span class="fallback">${esc(b.title)}</span>`;
  return (
    fallback +
    (src
      ? `<img ${b.publisher === "مؤسسة هنداوي" && local ? 'class="hindawiCover"' : ""} ${local ? "" : 'loading="lazy" referrerpolicy="no-referrer"'} src="${esc(src)}" alt="${esc(b.title)}">`
      : "")
  );
}
document.addEventListener(
  "error",
  (e) => {
    if (e.target.matches?.(".fallback + img")) e.target.remove();
  },
  true,
);
let visible = [],
  web = [],
  stored = [],
  message = "",
  controller,
  current;
try {
  for (const b of JSON.parse(localStorage.webSaved || "[]")) {
    const clean = normalize({ ...b, url: b.refs[0][1], source: b.refs[0][0] });
    if (clean && clean.id === b.id) {
      // Only locally saved provider records carry this flag. Cloud restore
      // and custom JSON catalogue imports both strip it.
      if (b.publicSummary === true && clean.summary) clean.publicSummary = true;
      clean.refs = b.refs.filter((r) => safe(r[1]));
      clean.offers = b.offers.filter(
        (o) =>
          safe(o[2]) &&
          Number.isFinite(o[1]) &&
          o[1] >= 0 &&
          typeof o[3] === "string" &&
          /^[A-Z]{3}$/.test(o[3]),
      );
      stored.push(clean);
    }
  }
} catch {}
const feed =
  "https://raw.githubusercontent.com/eisaShamsi/eArchive/prices/prices.json";
function updatePrices(data) {
  for (const b of catalog) {
    b.offers = b.offers.map(([name, p, url, c = "AED", time, failed]) => {
      const o = data[url];
      return o &&
        Number.isFinite(o.price) &&
        o.price > 0 &&
        Date.parse(o.checked) >= (Date.parse(time) || 0)
        ? [name, o.available ? o.price : null, url, c, o.checked, o.failed]
        : [name, p, url, c, time, failed];
    });
  }
}
updatePrices({});
try {
  updatePrices(JSON.parse(localStorage.quotes || "{}"));
} catch {}
// Price feeds and the end of a federated search can arrive while a scan
// is open. Rebuilding that dialog would discard its scroll and highlights.
function canRefreshDetails() {
  return (
    dialog.open &&
    current &&
    !dialog.querySelector(".openMarks,.readVolume,.pdfReader")
  );
}
async function refresh() {
  const inventoryTask = loadInventory();
  refreshRates().then((updated) => {
    if (!updated) return;
    $("#rateDate").textContent = rateDate();
    render();
    if (canRefreshDetails()) detail(current);
  });
  if (!navigator.onLine) return;
  try {
    const r = await fetch(feed, {
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!r.ok) return;
    const data = await r.json();
    updatePrices(data);
    render();
    if (canRefreshDetails())
      detail(visible.find((b) => b.id === current.id) || current);
    localStorage.quotes = JSON.stringify(data);
  } catch {
  } finally {
    await inventoryTask;
  }
}
let gradeFilter = "",
  sellerFilter = "",
  inventory = [],
  usedOnly = false,
  limit = 30,
  inventoryError = false;
function setInventory(rows) {
  inventory = merge(rows.map(normalize).filter((b) => b?.condition === "used"));
}
try {
  setInventory(JSON.parse(localStorage.inventory || "[]"));
} catch {}
async function loadInventory() {
  if (!navigator.onLine) return;
  try {
    const response = await fetch(feed.replace("prices.json", "used.json"), {
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    setInventory(data);
    inventoryError = false;
    try {
      localStorage.inventory = JSON.stringify(data);
    } catch {}
  } catch {
    inventoryError = true;
  }
  if (page === "نتائج البحث") render();
}
for (const [id, label] of Object.entries(ranges))
  $("#within").add(new Option(label, id));
let reading = null,
  family = null,
  meaning = null,
  detecting = false;
const meaningFields = ["subject", "synonyms", "focus"];
function clearMeaningFields() {
  for (const k of meaningFields) $("#" + k).value = "";
}
$("#resetMeaning").onclick = () => {
  clearMeaningFields();
  if (input.value.trim()) $("#searchForm").requestSubmit();
};
function showMeaning() {
  const panel = $("#meaning");
  panel.hidden = page !== "نتائج البحث" || (!meaning && !detecting);
  if (panel.hidden) return;
  if (detecting) {
    panel.innerHTML = "<p>جارٍ تحديد الموضوع وتسمياته…</p>";
    return;
  }
  const line = (label, words) =>
    words.length
      ? `<div><b>${label}</b>${words.map((w) => `<bdi>${esc(w)}</bdi>`).join("")}</div>`
      : "";
  const historical = meaning.historical || [];
  const angle = concepts[meaning.questionFocus]?.[0];
  const links = [];
  if (meaning.place && /^\d+$/.test(meaning.place))
    links.push(
      `<a href="https://www.geonames.org/${meaning.place}/" target="_blank" rel="noopener noreferrer">GeoNames ↗</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>`,
    );
  if (/^Q\d+$/.test(meaning.entity))
    links.push(
      `<a href="https://www.wikidata.org/wiki/${meaning.entity}" target="_blank" rel="noopener noreferrer">ويكي بيانات ↗</a>`,
    );
  else if (meaning.source && meaning.links?.length) {
    const labels = meaning.source.split(" · ");
    meaning.links.forEach((url, i) => {
      const href = safe(url);
      if (href)
        links.push(
          `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(labels[i] || new URL(href).hostname)} ↗</a>`,
        );
    });
  }
  const status = meaning.manual
    ? "اختياراتك"
    : [
        meaning.ambiguous &&
          "تحتمل بعض الأسماء أكثر من معنى، فلم نوسّع الاسم الملتبس",
        meaning.failed && "تعذّر جلب بعض التسميات. استُخدمت الصيغ المتاحة.",
        meaning.snapshot && "من النسخة المحلية",
        meaning.exact &&
          "بحث دون توسيع التسميات. في الصفحات المفهرسة بالكلمات فقط، تحقّق من ترتيبها في الأصل.",
        ...links,
      ]
        .filter(Boolean)
        .join(" · ") ||
      (meaning.aliases.length || localFamilyNames().length
        ? "تسميات من الفهرس"
        : "لم نجد تسميات بديلة مؤكدة");
  panel.innerHTML =
    line("الموضوع", [meaning.subject]) +
    (angle ? line("مدار السؤال", [angle]) : "") +
    line("المحور", meaning.focus) +
    line("تسميات تاريخية", historical) +
    line(
      "التسميات البديلة",
      [...new Set([...meaning.aliases, ...localFamilyNames()])].filter(
        (a) => !historical.includes(a),
      ),
    ) +
    `<div><small>${status}</small><button type="button" id="editMeaning">تعديل الموضوع والتسميات</button></div>` +
    `<div><small><a href="${esc(pilotURL(input.value.trim()))}" id="searchTexts">ابحث في نصوص الأرشيف ↗</a></small></div>`;
}
function applyMeaning(info) {
  meaning = info;
  if (reading?.preset || info.manual) return;
  const names = [info.subject, ...info.aliases];
  if (reading || info.focus.length) {
    reading = reading || readingPlan(q, { within: "topic" });
    reading = {
      ...reading,
      names,
      focus: info.focus,
      phrases: info.phrases,
      queries: [
        ...new Set([
          ...(!reading.formats &&
          !info.questionFocus &&
          !info.entityType &&
          !info.exact
            ? [q]
            : []),
          info.phrases?.[0] ||
            [info.subject, info.focus[0]].filter(Boolean).join(" "),
          ...info.pairs,
          ...(info.focus.length ? [] : info.aliases),
        ]),
      ],
    };
    intent = null;
  } else if (info.aliases.length || info.subject !== q || info.exact) {
    const base = (!info.exact &&
      (intent?.kind ? intent : searchIntent(info.subject))) || {
      subject: info.subject,
      names: [],
      phrase: false,
    };
    intent = {
      ...base,
      // Quoted and authority names must stay together in a field. Only
      // standalone landmark searches request the title-only view.
      phrase: !!base.phrase && !info.questionFocus,
      exactName: !!(
        base.phrase ||
        info.exact ||
        info.source ||
        subjectLabels(info.subject)
      ),
      place: info.place,
      entity: info.entity,
      subject: info.subject,
      names: [...new Set([...base.names, ...names.map(foldIntent)])],
    };
  }
}
// Headings are local retrieval hints. Keep them separate from the names
// we can link as one entity or submit to external catalogues.
function localFamilyNames() {
  if (!family || family.exact || family.browse || meaning?.manual) return [];
  return familyAliases(family.subject);
}
async function prepareFamily(record) {
  const run = (controller = new AbortController());
  detecting = updating = true;
  const subject = family.subject || q;
  const stop = setTimeout(() => run.abort("timeout"), 3500);
  const info =
    family.exact || family.browse
      ? null
      : await authorityFor(subject, run.signal).catch(() => null);
  clearTimeout(stop);
  if (controller !== run) return;
  detecting = updating = false;
  meaning = { subject, aliases: [], focus: [], exact: family.exact, ...info };
  if (reading) reading.names = [...new Set([subject, ...meaning.aliases])];
  online(record);
  render();
}
async function prepare(record) {
  const run = (controller = new AbortController());
  detecting = true;
  updating = true;
  message = "جارٍ تحديد الموضوع…";
  const timeout = setTimeout(() => run.abort("timeout"), 5000);
  const topic =
    scope === "community"
      ? q.replace(/^أخبار المجتمع(?: (?:في|عن|من))?\s+/u, "")
      : q;
  const info = await discover(topic, language, run.signal)
    .catch(() => ({
      ...decompose(topic),
      aliases: [],
      focus: [],
      pairs: [],
      phrases: [],
      failed: true,
    }))
    .finally(() => clearTimeout(timeout));
  if (
    controller !== run ||
    (run.signal.aborted && run.signal.reason !== "timeout")
  )
    return;
  detecting = false;
  updating = false;
  applyMeaning(info);
  online(record);
  render();
}

let advanced = {},
  scope = "all",
  language = "",
  work = "",
  nextPages = [],
  loaded = [];
const scopeMenu = $("#scope"),
  languageMenu = $("#language");
for (const [value, label] of Object.entries(familyTypes))
  $("#familyType").add(new Option(label, value));
scopeMenu.innerHTML = Object.entries(scopes)
  .map(([k, v]) => `<option value="${k}">${v}</option>`)
  .join("");
const domains = [
  ["book", "الكتب والطبعات"],
  ["manuscript", "المخطوطات"],
  ["records", "الوثائق الأرشيفية"],
  ["journal", "الدوريات والمجلات"],
  ["thesis", "الرسائل العلمية"],
  ["report", "التقارير"],
];
$(".domains").innerHTML = domains
  .map(
    ([id, label], i) =>
      `<button data-domain="${id}" aria-pressed="false"><span aria-hidden="true" style="background-position:${100 - (i % 3) * 50}% ${i < 3 ? 0 : 100}%"></span>${label}</button>`,
  )
  .join("");
const manuscriptCard = $('[data-domain="manuscript"]');
manuscriptCard.title = "من جد وجد، ومن زرع حصد";
manuscriptCard.setAttribute("aria-description", manuscriptCard.title);
$("#extraDomains").innerHTML = Object.entries(scopes)
  .filter(([id]) => !domains.some(([k]) => id === k))
  .map(([id, name]) => `<button data-domain="${id}">${name}</button>`)
  .join("");
for (const button of document.querySelectorAll("#extraDomains button")) {
  const glyph = createElement(domainIcons[button.dataset.domain]);
  glyph.setAttribute("aria-hidden", "true");
  button.prepend(glyph);
}
$("#showDomains").onclick = () => {
  const extra = $("#extraDomains");
  extra.hidden = !extra.hidden;
  $("#showDomains").setAttribute("aria-expanded", String(!extra.hidden));
};
const examples = {
  ...mediaExamples,
  community: ["أخبار المجتمع", "أفراح", "تخرّج", "تكريم", "تطوّع"],
  ...suggestions,
  all: [
    "زايد بن سلطان",
    "أبوظبي",
    "الإمارات",
    "إبن خلدون",
    "خرائط الخليج العربي",
  ],
  book: ["عمان عبر التاريخ", "المقدمة", "الزمن المفقود"],
  ebook: ["ألف ليلة وليلة", "الأيام", "العبر"],
  manuscript: ["الطب", "الفلك", "ابن سينا"],
  records: ["مسقط", "دستور", "خرائط بومباي"],
  journal: ["التاريخ", "الاقتصاد", "اللغة العربية"],
  reference: ["لسان العرب", "معجم البلدان", "الموسوعات"],
  military: ["الاستراتيجية", "التاريخ العسكري", "الملاحة"],
  manual: ["التصوير", "الطيران", "الحاسوب"],
  thesis: ["التعليم", "المياه", "الطاقة المتجددة"],
  report: ["Oman", "Climate", "Education"],
  center: ["جامعة الإمارات", "Oxford", "Cambridge"],
  translations: ["الأمير الصغير", "The Hobbit", "البؤساء"],
};
function syncDomains() {
  const kind = scopeMenu.value;
  $("#familySources").hidden = $("#familyFilters").hidden =
    kind !== "genealogy";
  if (kind !== "genealogy") for (const k of familyFields) $("#" + k).value = "";
  $("#searchForm input").placeholder =
    kind === "genealogy"
      ? "اسم شخص أو عائلة أو قبيلة أو رقم مرجعي…"
      : kind === "community"
        ? "اسم أو مدينة أو مناسبة… اتركه فارغًا لعرض الأخبار"
        : kind === "webhistory"
          ? "عنوان موقع مثل uae.gov.ae أو كلمات من عنوان مجموعة"
          : "عنوان، مؤلف، موضوع أو رقم مرجعي…";
  const used = $("#used");
  used.hidden = kind !== "book";
  document
    .querySelectorAll("#popular [data-query]")
    .forEach((el) => el.remove());
  for (const query of examples[kind]) {
    const button = document.createElement("button");
    button.textContent = button.dataset.query = query;
    used.before(button);
  }

  for (const el of document.querySelectorAll("[data-domain]"))
    el.setAttribute(
      "aria-pressed",
      String(el.dataset.domain === scopeMenu.value),
    );
}
scopeMenu.addEventListener("change", syncDomains);
syncDomains();
const targets = setupTargets((kind) =>
  prefs.engines.some((e) => e.enabled && e.kind === kind),
);
let plan = null;
function expand(open) {
  $("#advanced").hidden = !open;
  $("#toggleAdvanced").setAttribute("aria-expanded", String(open));
}
$("#toggleAdvanced").onclick = () => {
  expand($("#advanced").hidden);
  if (!$("#advanced").hidden)
    $("#advanced").scrollIntoView({ block: "nearest" });
};
$("#clearAdvanced").onclick = () => {
  for (const key of fields) $("#" + key).value = "";
  $("#filterError").textContent = "";
  languageMenu.value = "";
  scopeMenu.value = "all";
  syncDomains();
  targets.restore();
  if (q && page === "نتائج البحث") $("#searchForm").requestSubmit();
};
function showLanguage(code) {
  if (code && !Array.from(languageMenu.options).some((o) => o.value === code))
    languageMenu.add(new Option(languageName(code), code));
  languageMenu.value = code;
}
languageMenu.onchange = () => {
  if (languageMenu.value === "other") {
    const code = prompt(
      ui("أدخل رمز اللغة من ثلاثة أحرف وفق ISO 639-2 مثل jpn"),
    )
      ?.trim()
      .toLowerCase();
    showLanguage(/^[a-z]{3}$/.test(code) ? code : "");
  }
};
// Keep manually entered values when the query changes, but drop constraints
// inferred from the previous wording. The form can override a recognised range.
let inferred = {},
  worksOnly = false;
function clearInferred() {
  for (const [key, value] of Object.entries(inferred)) {
    const field = $("#" + key);
    if (field.value === value) field.value = "";
  }
  inferred = {};
}
let includeRelated = false;
// Preserve the original page, aliases, collection, country and cursor of a
// failed request. Partial multi-index results have their own continuation
// and must not be replayed as if their entire request had failed.
const unavailable = new Map();
const partialSources = new Set();
let provisionalPages = [];
let retryTimer;
function retryState() {
  const ready = [];
  let next = Infinity;
  const now = Date.now();
  for (const [engine, failure] of unavailable) {
    const until = Math.max(failure.retryAt, pausedUntil(engine.kind));
    if (until <= now) ready.push(engine);
    else next = Math.min(next, until);
  }
  return { ready, wait: next - now };
}

function updateRetryButton() {
  clearTimeout(retryTimer);
  const button = $("#retrySources");
  if (!button) return;
  const { ready, wait } = retryState();
  const count = ready.length;
  button.disabled = !navigator.onLine || !count;
  button.textContent = !navigator.onLine
    ? "أعد الاتصال لإعادة المحاولة"
    : count
      ? "إعادة المحاولة للطلبات المتعثّرة (" + count + ")"
      : "إعادة المحاولة بعد " +
        (wait >= 60_000
          ? Math.ceil(wait / 60_000) + " دقيقة"
          : Math.ceil(wait / 1000) + " ث");
  button.title =
    "تُحفظ النتائج الحالية. لا يُعاد إرسال الطلبات الناجحة أو التي ما زالت في مهلة الانتظار.";
  if (navigator.onLine && Number.isFinite(wait))
    retryTimer = setTimeout(
      updateRetryButton,
      Math.min(wait, count || wait > 60_000 ? 60_000 : 1000),
    );
}
window.addEventListener("online", updateRetryButton);
window.addEventListener("offline", updateRetryButton);
let sourceFilter = "",
  archiveStatus = new Map();
let snapshot = null,
  results = [],
  updating = false,
  historyMessage = "",
  rememberWhenDone = false;
const searchState = () => ({
  q,
  meaning,
  sort,
  usedOnly,
  gradeFilter,
  sellerFilter,
  scope,
  advanced,
  language,
  work,
});
function savedQuery() {
  const key = keyFor(searchState());
  return records.find((r) => r.key === key);
}
async function remember() {
  const state = searchState();
  try {
    await saveSearch(state, results);
    if (keyFor(state) === keyFor(searchState()))
      historyMessage = "تم الحفظ في المحفوظات";
  } catch {
    historyMessage =
      "تعذّر الحفظ. تحقق من مساحة الجهاز وإذن التخزين في المتصفح.";
  }
  render();
}
function recall(record, update) {
  go("نتائج البحث", record.q, record.usedOnly, record, update);
  $("main").scrollIntoView({ behavior: "smooth" });
}
// Advance Apple storefronts in small groups alongside the paged catalogues.
const storefronts =
  "ae us gb ca au fr de jp es it br mx at be nl ch se no fi dk pt pl nz gr ie cl ar co pe ve cr ec bo do gt hn ni pa py sv bz cy cz ee hu lt lu lv mt ro si sk bg".split(
    " ",
  );
const batchSize = 5;
async function online(previous, mode = "initial") {
  const retry = mode === "retry";
  const append = mode !== "initial";
  let engines = retry
    ? retryState().ready
    : append
      ? nextPages
      : prefs.engines
          .filter(
            (e) =>
              e.enabled &&
              e.kind !== "link" &&
              (!plan || plan.has(e.kind)) &&
              supports(e.kind, scope, work),
          )
          .flatMap((e) =>
            e.kind === "broadcast"
              ? broadcastRequests(e, scope, plan?.get("broadcast"))
              : (e.kind === "apple"
                  ? storefronts.slice(0, batchSize)
                  : [""]
                ).map((country, index) => ({ ...e, country, index, page: 1 })),
          );
  if (!q) return;
  const requestPlan = reading;
  const familyOptions = family && {
    ...advanced,
    language,
    familyRequest: family,
    lookups: meaning?.aliases || reading?.names || [],
  };
  const nameMentions =
    family &&
    !family.browse &&
    (!(advanced.familyType || family.type) ||
      advanced.familyType === "mention");
  // A saved page is searchable even if the live catalogue is unavailable.
  // Derive access from the enabled providers after applying archive filters.
  if (!append && (["all", "records"].includes(scope) || nameMentions)) {
    const providers = engines
      .filter((e) => ["agda", "qdl"].includes(e.kind))
      .map((e) => e.kind);
    if (providers.length)
      engines.unshift({
        kind: "gulfPages",
        name: "نصوص صفحات الخليج المفهرسة",
        providers,
        page: 1,
      });
  }
  if (!append && family) {
    const providers = engines
      .filter((e) => ["archive", "qdl", "agda", "british"].includes(e.kind))
      .map((e) => e.kind);
    // QDL has a reviewed local selection. Do not issue a general catalogue
    // query under a family-specific material filter.
    engines = engines.filter(
      (e) =>
        e.kind !== "qdl" &&
        (nameMentions || !["agda", "british"].includes(e.kind)),
    );
    if (providers.length && advanced.familyType !== "mention")
      engines.unshift({
        kind: "genealogyIndex",
        providers,
        name: "مشجّرات ومصادر الأنساب العربية والخليجية",
        page: 1,
      });
    if (advanced.familyType === "mention")
      engines = engines.filter((e) =>
        ["agda", "british", "gulfPages"].includes(e.kind),
      );
  }
  if (!append)
    engines = readingEngines(
      engines,
      requestPlan,
      scope,
      (kind) => prefs.engines.some((e) => e.enabled && e.kind === kind),
      plan,
    );
  if (!append && !reading && meaning?.aliases.length) {
    const grouped = [
      "fulltext",
      "lawText",
      "guides",
      "libraryIndex",
      "agda",
      "british",
      "holdings",
      "international",
      "globalDocs",
      "community",
    ];
    const extra = [
      "google",
      "library",
      "archive",
      "openalex",
      "crossref",
      "gulfText",
      "qdl",
      "europePMC",
      "datacite",
    ];
    engines = engines.flatMap((e) =>
      grouped.includes(e.kind)
        ? [{ ...e, lookups: [meaning.subject, ...meaning.aliases] }]
        : extra.includes(e.kind) || plan?.has(e.kind)
          ? [
              e,
              ...meaning.aliases
                .slice(0, plan || ["gulfText", "qdl"].includes(e.kind) ? 2 : 3)
                .map((lookup) => ({
                  ...e,
                  lookup,
                  requestLabel: e.name + " · " + lookup,
                })),
            ]
          : [e],
    );
  }
  if (!navigator.onLine && !previous)
    engines = engines.filter(
      (e) =>
        e.kind === "genealogyIndex" ||
        e.kind === "gulfPages" ||
        localKinds.includes(e.kind) ||
        ["reading", "bibliography"].includes(e.kind),
    );
  if (!navigator.onLine && (previous || !engines.length)) {
    message = previous
      ? "أنت دون اتصال. احتفظنا بالنتائج السابقة."
      : "أنت دون اتصال. تظهر نتائج الأرشيف المحفوظة.";
    return;
  }
  if (!engines.length) {
    message = reading
      ? "لا يوجد مصدر مفعّل يدعم هذا النطاق مع التصفية المحددة."
      : plan
        ? "لا توجد مصادر مفعّلة مطابقة للدول والأرشيفات ونوع المادة."
        : "البحث المحلي فقط. فعّل مصادر البيانات من التضبيطات.";
    return;
  }
  const lookup =
    intent?.subject || meaning?.subject || reading?.names?.[0] || q;
  const digits = norm(lookup).replace(/\s/g, "");
  const query = /^\d{10,13}$/.test(digits)
    ? digits
    : lookup.replace(/[\u0640\u064B-\u0652]/g, "");
  const run = (controller = new AbortController());
  if (!retry) nextPages = [];
  const rows = loaded,
    failed = [];
  updating = true;
  message = retry
    ? "جارٍ إعادة المحاولة للطلبات المتعثّرة…"
    : "جارٍ البحث في الفهارس والمصادر المفعّلة…";
  const accept = (items, kind) => {
    if (familyOptions && kind === "gulfPages") {
      items = items.map((b) => ({ ...b, familyKind: "mention" }));
      if (familyOptions.familyPlace) {
        const place = familyMatcher("", {
          ...familyOptions,
          familyRequest: { browse: true },
        });
        items = items.filter((b) => place(b) >= 0);
      }
    }
    return requestPlan
      ? items.map((b) => qualify(b, requestPlan, kind)).filter(Boolean)
      : intent
        ? items.filter((b) => Number.isFinite(intentRank(b, intent)))
        : items;
  };
  // Display verified excerpts before the first network round trip. Replace
  // them with the positional results for the same files once loaded.
  const local =
    !previous && !append && engines.find((e) => e.kind === "gulfPages");
  const names = requestPlan?.names ||
    intent?.names || [
      query,
      ...(family ? meaning?.aliases || [] : []),
      ...(family && !family.exact && !meaning?.manual
        ? familySpellings(query)
        : []),
      ...localFamilyNames(),
    ];
  if (local) {
    provisionalPages = accept(
      searchPages(local.providers, names, { ...advanced, language }).items,
      local.kind,
    );
    if (provisionalPages.length) web = merge(provisionalPages);
  }
  // Do not rebuild the entire result grid for every empty provider reply.
  // Group near-simultaneous arrivals, and discard queued draws on navigation.
  let pendingRender;
  const drawResults = () => {
    pendingRender = undefined;
    if (run.signal.aborted) return;
    if (requestPlan) rows.sort((a, b) => a.readingRank - b.readingRank);
    web = merge([...provisionalPages, ...rows]).sort(
      (a, b) => Math.sign(b.offers.length) - Math.sign(a.offers.length),
    );
    if (!previous && updating) render();
  };
  const requests = engines.map(async (engine) => {
    if (!retry && engine.kind === "apple") {
      const index = engine.index + batchSize;
      if (storefronts[index])
        nextPages.push({ ...engine, index, country: storefronts[index] });
    }
    const country = engine.country ? " · " + engine.country.toUpperCase() : "";
    const requestLabel = (engine.requestLabel || engine.name) + country;
    archiveStatus.set(requestLabel, "جارٍ البحث");
    const request = new AbortController();
    run.signal.addEventListener("abort", () => request.abort(), { once: true });
    const timeout = setTimeout(
      () => request.abort(),
      [
        "gulfText",
        "blIndex",
        "libraryIndex",
        "international",
        "guides",
        "fulltext",
        "broadcast",
      ].includes(engine.kind)
        ? 35000
        : engine.kind === "datacite"
          ? 22000
          : 12000,
    );
    try {
      const data =
        engine.kind === "gulfPages"
          ? await indexedPages(
              engine.providers,
              names,
              { ...advanced, language },
              request.signal,
              true,
            )
          : ["reading", "bibliography"].includes(engine.kind)
            ? await readLocal(engine.kind, requestPlan, scope, request.signal)
            : await search(
                engine,
                engine.lookup || query,
                request.signal,
                engine.kind === "google"
                  ? localStorage.getItem("books-key")
                  : "",
                {
                  scope,
                  work,
                  language,
                  ...advanced,
                  ...familyOptions,
                  questionFocus:
                    !meaning?.manual && !meaning?.exact
                      ? meaning?.questionFocus
                      : undefined,
                  allowed: plan?.get(engine.kind),
                  page: engine.page,
                  country: engine.country,
                },
              );
      if (run.signal.aborted) return;
      const accepted = accept(data.items, engine.kind);
      unavailable.delete(engine);
      if (data.partial) {
        failed.push(engine.name);
        partialSources.add(engine.name);
      }
      if (data.more)
        nextPages.push({
          ...engine,
          cursor: data.cursor,
          page: engine.page + 1,
        });
      const clearProvisional =
        engine.kind === "gulfPages" && provisionalPages.length;
      if (clearProvisional) provisionalPages = [];
      archiveStatus.set(
        requestLabel,
        (accepted.length
          ? accepted.length + " نتيجة"
          : "لا نتائج في هذه الصفحة") +
          (data.partial ? " · تعذّر فحص بعض المجموعات" : "") +
          (data.note ? " · " + data.note : ""),
      );
      if (accepted.length || clearProvisional) {
        rows.push(...accepted);
        pendingRender ??= setTimeout(drawResults, 100);
      }
    } catch (error) {
      if (run.signal.aborted) return;
      const reason =
        error?.message === "429"
          ? "تجاوز حصة الطلبات"
          : request.signal.aborted
            ? "انتهت مهلة الاتصال"
            : "";
      archiveStatus.set(
        requestLabel,
        "تعذّر البحث" + (reason ? " · " + reason : ""),
      );
      const label = engine.name + country + (reason ? " (" + reason + ")" : "");
      unavailable.set(engine, { label, retryAt: error?.retryAt || 0 });
      failed.push(label);
    } finally {
      clearTimeout(timeout);
    }
  });
  if (previous)
    requests.push(
      Promise.race([
        refresh(),
        new Promise((resolve) => setTimeout(resolve, 12000)),
      ]),
    );
  await Promise.all(requests);
  if (run.signal.aborted) return;
  updating = false;
  if (pendingRender !== undefined) {
    clearTimeout(pendingRender);
    drawResults();
  }
  if (canRefreshDetails()) detail(current);
  const keep = previous && failed.length === engines.length;
  if (!keep) snapshot = null;
  message = keep
    ? "تعذّر التحديث. احتفظنا بالنتائج السابقة."
    : (navigator.onLine
        ? "نتائج الإنترنت والفهارس • "
        : "نتائج الفهارس دون اتصال • ") + web.length;
  if (!keep && (language || Object.keys(advanced).length))
    message += " قبل التصفية النهائية";
  if (nextPages.length) message += " · تتوفر صفحات أو أسواق أخرى";
  const outstanding = new Set(
    [...unavailable.values()].map((item) => item.label),
  );
  if (outstanding.size || partialSources.size)
    message +=
      outstanding.size > 3 || partialSources.size
        ? " · تعذّر فحص بعض المصادر. راجع نطاق البحث وحالة المصادر."
        : " · تعذّر الاتصال بـ " + [...outstanding].join("، ");
  else if (retry) message += " · اكتملت إعادة المحاولة.";
  render();
  if (!keep && (previous || rememberWhenDone)) {
    if (
      previous &&
      failed.length &&
      !results.length &&
      previous.results.length
    ) {
      snapshot = previous;
      message =
        "لم تصل نتائج جديدة من المصادر المتاحة. احتفظنا بالنتائج السابقة.";
      render();
    } else if (!previous || previous.key === keyFor(searchState()))
      await remember();
  }
  if (!run.signal.aborted) rememberWhenDone = false;
}
const save = (b) =>
  `<button class="save" aria-label="${saved.includes(b.id) ? "إزالة من المحفوظات" : "حفظ"} ${esc(b.title)}" aria-pressed="${saved.includes(b.id)}" data-save="${esc(b.id)}">${icon("bookmark")}</button>`;
function go(
  p,
  query = "",
  used = false,
  record = null,
  update = false,
  options = {},
) {
  const config = record || options;
  includeRelated = false;
  scope = config.scope || "all";
  const parsed =
    p === "نتائج البحث" && !config.work && !used && familyRequest(query);
  if (
    scope === "all" &&
    !new URLSearchParams(location.search).has("check") &&
    parsed.type &&
    !record &&
    !config.advanced?.within &&
    !config.advanced?.archives &&
    !config.advanced?.countries
  )
    scope = "genealogy";
  family = scope === "genealogy" && parsed ? parsed : null;
  if (scope === "all" && /^اخبار المجتمع(?: |$)/.test(foldIntent(query)))
    scope = "community";
  work = config.work || "";
  language = config.language || "";
  scopeMenu.value = scope;
  syncDomains();
  advanced = readFilters(config.advanced || {});
  if (!family) for (const k of familyFields) delete advanced[k];
  if (family?.type && !advanced.familyType && !advanced.subject)
    advanced.familyType = family.type;
  if (family && advanced.subject) family = { subject: advanced.subject };
  if (family && advanced.familyMode === "exact") family.exact = true;
  worksOnly = false;
  if (!options.submitted || query !== q) {
    inferred = {};
    if (family?.type && !config.advanced?.familyType)
      inferred.familyType = family.type;
    const request =
      !record && !work && p === "نتائج البحث" && literatureRequest(query);
    if (request?.language && !language)
      language = inferred.language = request.language;
    if (request && !advanced.from && !advanced.to) {
      for (const key of ["from", "to"])
        if (request[key]) advanced[key] = inferred[key] = request[key];
    }
  }
  plan = planFor(advanced);
  targets.restore(advanced);
  for (const key of fields) $("#" + key).value = advanced[key] || "";
  $("#filterError").textContent = "";
  expand(Object.keys(advanced).some((k) => !familyFields.includes(k)));
  showLanguage(language);
  sourceFilter = "";
  archiveStatus = new Map();
  clearTimeout(retryTimer);
  unavailable.clear();
  partialSources.clear();
  provisionalPages = [];
  loaded = [];
  nextPages = [];
  snapshot = record;
  historyMessage = "";
  updating = false;
  rememberWhenDone = false;
  usedOnly = !plan && used;
  limit = 30;
  gradeFilter = sellerFilter = "";
  if (onPanel()) location.hash = "";
  controller?.abort();
  controller = null;
  detecting = false;
  meaning = null;
  web = [];
  message = "";
  page = p;
  q = query;
  reading =
    page === "نتائج البحث" && !work && (!family || advanced.within)
      ? readingPlan(family?.subject || q, advanced)
      : null;
  intent =
    !family &&
    page === "نتائج البحث" &&
    scope !== "community" &&
    !work &&
    !reading
      ? searchIntent(q)
      : null;
  input.value = query;
  syncPilotLink();
  sort = record?.sort || "";
  gradeFilter = record?.gradeFilter || "";
  sellerFilter = record?.sellerFilter || "";
  if (page === "نتائج البحث" && !work && q) {
    if (reading?.preset)
      meaning = {
        subject: reading.names[0],
        aliases: reading.names.slice(1),
        focus: reading.focus,
      };
    else if (advanced.subject || advanced.focus || advanced.synonyms)
      meaning = {
        subject: reading.names[0],
        aliases: reading.names.slice(1),
        focus: reading.focus,
        manual: true,
      };
    else if (family && record?.meaning && !update) meaning = record.meaning;
    else if (record?.meaning && !update) applyMeaning(record.meaning);
  }
  if (record && !update) message = "نتائج محفوظة بتاريخ " + stamp(record.time);
  else if (page === "نتائج البحث") {
    if (
      !meaning &&
      !work &&
      !(scope === "community" && foldIntent(q) === "اخبار المجتمع") &&
      scope !== "translations" &&
      q.length >= 2 &&
      q.length <= 240 &&
      /\p{L}/u.test(q) &&
      !/^https?:|^10\.\d+\//i.test(q)
    )
      family ? prepareFamily(record) : prepare(record);
    else online(record);
  }
  const here = new URL(location.href);
  if (here.searchParams.has("q")) {
    if (query && scope !== "all") here.searchParams.set("scope", scope);
    else here.searchParams.delete("scope");
    if (query) here.searchParams.set("q", query);
    else here.searchParams.delete("q");
    for (const k of [...fields, "language", "countries", "archives"]) {
      const v = k === "language" ? language : advanced[k];
      if (query && v) here.searchParams.set(k, v);
      else here.searchParams.delete(k);
    }
    history.replaceState(null, "", here);
  }
  offset = 0;
  render();
}
function searchContext() {
  if (page !== "نتائج البحث" || !q)
    return { query: "", groups: [], labels: [] };
  const term = meaning?.subject || intent?.subject || reading?.names?.[0] || q;
  const aliases = meaning?.aliases || intent?.names || reading?.names || [];
  const groups = [
    { term, aliases: [...new Set([...aliases, ...localFamilyNames()])] },
  ];
  if (meaning?.focus?.length)
    groups.push({
      term: meaning.focus[0],
      aliases: meaning.focus.slice(1),
      paired:
        !!meaning.event ||
        ["effects", "relations", "commerce", "comparison"].includes(
          meaning.questionFocus,
        ),
    });
  return {
    query: q,
    groups,
    labels: groups.flatMap((g) => [g.term, ...g.aliases]),
  };
}
// Build the export after source/date/language filters and before pagination.
// Keep the original records for display, bookmarks and the reading window.
function referenceControls(list) {
  const records = bibliography(list);
  if (!records.length && !worksOnly) return list;
  const actions = $("#online .searchActions");
  if (list.length > records.length || worksOnly) {
    const toggle = document.createElement("button");
    toggle.id = "worksOnly";
    toggle.setAttribute("aria-pressed", String(worksOnly));
    toggle.textContent = worksOnly ? "إظهار جميع النتائج" : "المراجع فقط";
    toggle.onclick = () => {
      worksOnly = !worksOnly;
      limit = 30;
      render();
    };
    actions.append(toggle);
  }
  actions.append(
    citationButton(() => {
      const editions = new Map(list.map((row) => [row.id, row]));
      return records.map((row) => editions.get(row.id) || row);
    }, true),
    referenceButton(records),
  );
  if (!worksOnly) return list;
  const ids = new Set(records.map((r) => r.id));
  return list.filter((b) => ids.delete(b.id));
}
function render() {
  showMeaning();
  showAcademicMatches(
    page === "نتائج البحث" &&
      ["all", "center", "military", "reference", "book", "journal"].includes(
        scope,
      ) &&
      !plan &&
      !usedOnly &&
      !snapshot &&
      !work &&
      !language &&
      !Object.keys(advanced).length
      ? q
      : "",
    scope,
  );
  const context = searchContext();
  $("#resultScope").innerHTML = searchHeading(context.query);
  const lookup =
    intent?.subject || meaning?.subject || reading?.names?.[0] || q;
  const expanded = $(".federationBar details")?.open;
  const home = page === types[0];
  $("#discover").hidden = !home;
  $("#journeys").hidden = !home;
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
  const variants = [lookup, ...(meaning?.aliases || [])]
    .map(terms)
    .filter(Boolean);
  const hasName = (field) =>
    variants.some((v) => v.split(" ").every((w) => field.includes(w)));
  let list = catalog.filter((b) => {
    if (page === "نتائج البحث") {
      const fields = norm(
        [b.title, b.author, b.category, b.publisher, b.code, b.type].join(" "),
      );
      return hasName(fields) || matchesFeaturedBook(b.id, lookup);
    }
    return (
      home ||
      page === b.type ||
      page === b.category ||
      (page === "المحفوظات" && saved.includes(b.id))
    );
  });
  if (page === "نتائج البحث" && !snapshot && !plan && !reading) {
    const matches = inventory.filter((b) => {
      // Opening the used-book collection without a query is a browse action.
      if (usedOnly && !lookup.trim()) return true;
      const fields = norm(
        [b.title, b.author, b.code, ...b.refs.map((r) => r[0])].join(" "),
      );
      return hasName(fields);
    });
    if (!usedOnly && terms(lookup)) {
      list.push(
        ...library.filter((b) => {
          const fields = terms(
            [b.title, b.category, b.author, b.publisher].join(" "),
          );
          return hasName(fields);
        }),
      );
    }
    const usedResults = merge([
      ...web.filter((b) => b.condition === "used"),
      ...matches,
    ]);
    if (usedOnly) list = [];
    list.push(...usedResults);
    for (const entry of web.filter(
      (b) => !usedOnly && b.condition !== "used",
    )) {
      const i =
        entry.format === "book" && entry.code
          ? list.findIndex((b) => !b.condition && b.code === entry.code)
          : -1;
      if (i < 0) {
        list.push(entry);
        continue;
      }
      const local = list[i];
      list[i] = {
        ...local,
        refs: [
          ...(local.refs || []),
          ...entry.refs.filter(
            ([_, url]) => !local.refs?.some((r) => r[1] === url),
          ),
        ],
        offers: [
          ...local.offers,
          ...entry.offers.filter(
            (o) => !local.offers.some((other) => other[2] === o[2]),
          ),
        ],
      };
      mergeSummary(list[i], entry);
    }
  }
  if (page === "نتائج البحث" && plan) list = web.slice();
  else if (page === "نتائج البحث" && scope !== "all") {
    if (scope === "journal")
      list = [...list.filter((b) => b.type === "المجلات"), ...web];
    else if (scope === "book")
      list = list.filter(
        (b) => b.format === "book" || (!b.format && b.type === "الكتب"),
      );
    else list = web.slice();
  }
  if (reading) {
    const local =
      plan || !["all", "book"].includes(scope)
        ? []
        : catalog
            .filter((b) => scope === "all" || b.type === "الكتب")
            .map((b) => qualify(b, reading, "local"))
            .filter(Boolean);
    list = [...local, ...web];
  }
  if (snapshot) list = snapshot.results.map(classifyFile);
  if (intent) list = list.filter((b) => Number.isFinite(intentRank(b, intent)));
  if (intent?.phrase && !includeRelated)
    list = list.filter((b) => titleMatches(b, intent));
  if (
    page === "نتائج البحث" &&
    !snapshot &&
    !plan &&
    !work &&
    !usedOnly &&
    meaning?.aliases.length &&
    !meaning.exact &&
    !meaning.focus.length &&
    !meaning.manual &&
    (!reading || ["literature", "topic"].includes(reading.mode))
  ) {
    const selected = referencesFor(meaning.subject)
      .filter(
        (r) =>
          (scope === "all" || scope === r.format) &&
          (!reading?.formats || reading.formats.includes(r.format)),
      )
      .map((r) => ({
        ...normalize({ ...r, publisher: r.source }),
        proof: "مرجع مختار للموضوع",
        readingRank: 0,
      }));
    if (selected.length) {
      const urls = new Set(selected.map((b) => b.refs[0][1].toLowerCase()));
      list = [
        ...selected,
        ...list.filter(
          (b) => !b.refs?.some(([, url]) => urls.has(url.toLowerCase())),
        ),
      ];
    }
  }
  if (page === "نتائج البحث" && (language || Object.keys(advanced).length))
    list = list.filter((b) => matchesFilters(b, { ...advanced, language }));
  if (page === "المحفوظات")
    list.push(
      ...stored
        .filter((b) => saved.includes(b.id))
        .map((b) => inventory.find((item) => item.id === b.id) || b),
    );
  if (
    reading ||
    (page === "نتائج البحث" && scope !== "all" && scope !== "book")
  )
    usedOnly = false;
  $("#online").innerHTML =
    page === "المحفوظات"
      ? historyPanel(stamp)
      : page === "نتائج البحث" && q
        ? '<div class="row"><span>' +
          esc(message) +
          `</span></div><div class="searchActions"><button id="remember">${savedQuery() ? "حفظ التغييرات" : "حفظ البحث"}</button><button class="retry" ${updating ? "disabled" : ""}>تحديث النتائج</button>${!updating && !snapshot && nextPages.length ? '<button id="loadPages">جلب المزيد من المصادر</button>' : ""}<button data-page="المحفوظات">السجل المحفوظ</button><span>${esc(historyMessage)}</span></div><div class="links">` +
          (plan ? "" : anchors(links(lookup))) +
          "</div>"
        : "";
  if (page === "نتائج البحث") {
    const onlineBox = $("#online");
    const usedBooks = list.filter((b) => b.condition === "used");
    const count = usedBooks.length;
    const offers = usedBooks.flatMap((b) => b.offers);
    const selector = (id, name, i) =>
      `<select id="${id}" aria-label="${name}"><option value="">${name}</option>${[...new Set(offers.map((o) => o[i]).filter(Boolean))].map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("")}</select>`;
    const filters = usedOnly
      ? selector("gradeFilter", "كل درجات الحالة", 6) +
        selector("sellerFilter", "كل المتاجر", 0)
      : "";

    onlineBox.innerHTML =
      `<div class="conditions"><b><span>${scopes[scope]}</span> <span data-language="${esc(language)}">${esc(language ? languageName(language) : "")}</span> <span>${esc(describe(advanced))}</span> <span translate="no">${esc(targetNames(advanced))}</span></b>${!reading && !plan && (scope === "all" || scope === "book") ? `<button data-condition="all" aria-pressed="${!usedOnly}">الكل</button><button data-condition="used" aria-pressed="${usedOnly}">مستعمل (${count})</button>${filters}` : ""}</div>` +
      (family
        ? "<p>ورود الاسم قرينة للبحث. تحقّق من صلة القرابة بالرجوع إلى الأصل، فقد تتشابه الأسماء.</p>"
        : "") +
      (reading?.preset
        ? "<p>عروبة الخليج وهويته العربية · تشمل التسميات الخليج العربي وخليج فارس والخليج الفارسي وArabian Gulf وPersian Gulf. تظهر دراسات التسمية بعد المطابقات المباشرة. يمكن تخصيص المحور في البحث المتقدم.</p>"
        : "") +
      (intent?.phrase
        ? `<div class="searchActions"><button id="matchTitle" aria-pressed="${!includeRelated}">الاسم المطابق في العنوان</button><button id="matchRelated" aria-pressed="${includeRelated}">تضمين الوصف والنصوص</button></div><p>${includeRelated ? "تشمل النتائج أيضًا المطابقات في بيانات السجل والنصوص المفهرسة." : "يظهر اسم المعلم في العنوان بالعربية أو بإحدى صيغه المعروفة."}</p>`
        : "") +
      (intent?.kind
        ? `<p>البحث عن «<bdi>${esc(intent.subject)}</bdi>» ضمن ${esc(intent.label)} والمواد ذات الصلة</p>`
        : "") +
      (scope === "translations"
        ? "<p>تعرض المكتبة المفتوحة الأعمال وطبعاتها حسب بيانات الفهرس. قد تشمل الطبعات اللغة الأصلية. اختر العمل ثم افتح طبعاته للتحقق من الترجمة.</p>"
        : "") +
      onlineBox.innerHTML +
      (q
        ? '<a class="directoryLink" href="#archives">استكشف دليل الأرشيفات والمكتبات ↗</a>' +
          (plan || reading ? "" : marketplace(lookup, usedOnly))
        : "") +
      (inventoryError && !plan
        ? "<p>تعذّر تحديث فهرس المستعمل. تظهر البيانات المحفوظة إن توفرت.</p>"
        : "");
  }
  if (
    page === "نتائج البحث" &&
    q &&
    !snapshot &&
    !updating &&
    unavailable.size
  ) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = "retrySources";
    $("#online .retry").after(button);
  }
  updateRetryButton();
  if (usedOnly) {
    const grades = $("#gradeFilter"),
      sellers = $("#sellerFilter");
    grades.value = gradeFilter;
    sellers.value = sellerFilter;
    grades.onchange = sellers.onchange = () => {
      historyMessage = "";
      rememberWhenDone = false;
      gradeFilter = grades.value;
      sellerFilter = sellers.value;
      limit = 30;
      render();
    };
    if (gradeFilter || sellerFilter)
      list = list
        .map((b) => ({
          ...b,
          offers: b.offers.filter(
            (o) =>
              (!gradeFilter || o[6] === gradeFilter) &&
              (!sellerFilter || o[0] === sellerFilter),
          ),
        }))
        .filter((b) => b.offers.length);
  }
  if (page === "نتائج البحث" && q && !usedOnly) {
    const sources = new Map();
    for (const b of list)
      for (const name of new Set((b.refs || []).map((r) => r[0])))
        sources.set(name, (sources.get(name) || 0) + 1);
    const names = [...sources].sort(([a], [b]) => a.localeCompare(b, "ar"));
    const integrated = Object.keys(coverage.repositories).length;
    const statusRows = [...archiveStatus]
      .map(([n, status]) => `<li>${esc(n)} · ${esc(status)}</li>`)
      .join("");
    $("#online").insertAdjacentHTML(
      "afterbegin",
      `<div class="federationBar">${names.length ? `<label>المصدر <select id="sourceFilter"><option value="">كل النتائج</option>${names.map(([n, c]) => `<option value="${esc(n)}">${esc(n)} (${c})</option>`).join("")}</select></label>` : ""}<details><summary>نطاق البحث وحالة المصادر</summary><p>يشمل الفهرس المحلي ${coverage.agda} سجلًا من AGDA و${coverage.british} سجلًا مختارًا من المكتبة البريطانية و${coverage.holdings} رابطًا لمقتنيات من ${integrated} مؤسسة في الدليل. قد تتداخل المجموعات. يبحث التطبيق في الفهارس المفعّلة، ولا يبحث داخل كل موقع خارجي أو كل صفحة ممسوحة.</p>${statusRows ? `<h4>آخر دفعة من الطلبات</h4><ul>${statusRows}</ul>` : ""}</details></div>`,
    );
    if (expanded) $(".federationBar details").open = true;
    const selector = $("#sourceFilter");
    if (selector) {
      selector.value = sourceFilter;
      selector.onchange = () => {
        sourceFilter = selector.value;
        limit = 30;
        render();
      };
    }
  }
  const contextNotes = new Map();
  if (!sort && page === "نتائج البحث" && q) {
    const query = terms(lookup);
    const ranked = rankResults(
      list,
      meaning,
      (book) => (intent ? intentRank(book, intent) : relevance(book, query)),
      !!intent?.kind,
    );
    list = ranked.map(({ book, note }) => {
      if (note) contextNotes.set(book, note);
      return book;
    });
  }
  if (reading) list.sort((a, b) => a.readingRank - b.readingRank);
  if (family && !sort && !reading) {
    const score = familyMatcher(q, {
      ...advanced,
      familyRequest: family,
      lookups: meaning?.aliases,
    });
    const ranks = new Map(
      list.map((b) => [b, (b.familyKind === "mention" ? -20 : 0) + score(b)]),
    );
    list.sort((a, b) => ranks.get(b) - ranks.get(a));
  }
  if (sort)
    list.sort((a, b) =>
      sort === "name"
        ? a.title.localeCompare(b.title, "ar")
        : compare(first(a), first(b), sort === "low" ? 1 : -1),
    );
  results = list;
  if (sourceFilter && !usedOnly)
    list = list.filter((b) => b.refs?.some((r) => r[0] === sourceFilter));
  if (
    page === "نتائج البحث" &&
    q &&
    !usedOnly &&
    (reading?.mode === "literature" ||
      reading?.formats ||
      referencesFor(lookup).length ||
      ["book", "journal", "report", "thesis", "reference", "ebook"].includes(
        scope,
      ))
  ) {
    list = referenceControls(list);
  }
  const searching = page === "نتائج البحث" && updating;
  const partial = [...archiveStatus.values()].some((status) =>
    status.includes("تعذّر"),
  );
  const isSearch = page === "نتائج البحث";
  const isSaved = page === "المحفوظات";
  const browse =
    isSaved ||
    (isSearch &&
      (!q ||
        family?.browse ||
        (scope === "community" && foldIntent(q) === "اخبار المجتمع")));
  const checking = isSearch || isSaved;
  renderCrossCheck(
    $("#resultCrossCheck"),
    checking && !browse ? q : "",
    checking
      ? crossCheckRows(list, {
          source: isSearch && !usedOnly ? sourceFilter : "",
          accept: (b) =>
            isSaved ||
            (matchesFilters(b, { ...advanced, language }) &&
              (!intent?.phrase || includeRelated || titleMatches(b, intent)) &&
              (!usedOnly ||
                (!gradeFilter && !sellerFilter) ||
                b.offers?.some(
                  (o) =>
                    (!gradeFilter || o[6] === gradeFilter) &&
                    (!sellerFilter || o[0] === sellerFilter),
                ))),
          protectMerged: true,
        })
      : [],
    {
      browse,
      sessionKey: checking ? [page, scope, q, usedOnly].join("|") : "",
      event: meaning?.event,
      providers: prefs.engines
        .filter((e) => e.enabled && ["archive", "agda", "qdl"].includes(e.kind))
        .map((e) => e.kind),
      groups: browse
        ? [{ term: "" }]
        : searchSubjects({
            lookup,
            meaning,
            intent,
            reading,
            context,
            spellings:
              family && !family.exact && !meaning?.manual
                ? [...familySpellings(lookup), ...localFamilyNames()]
                : [],
          }),
      loading: searching,
      partial:
        isSearch &&
        (partial ||
          !!unavailable.size ||
          !!partialSources.size ||
          (!snapshot && nextPages.length > 0)),
    },
  );
  const passages = list.reduce(
    (n, item) => n + (item.passages?.length || 0),
    0,
  );
  const fileCount = list.filter((item) => item.passages?.length).length;
  if (page === "نتائج البحث" && passages)
    $("#online").insertAdjacentHTML(
      "afterbegin",
      `<p class="hitSummary"><b>الصفحات المطابقة (${passages})</b> · الملفات (${fileCount}) · افتح التفاصيل للانتقال إلى مواضع المطابقة.</p>`,
    );
  $("main h2").innerHTML = home
    ? icon("sparkles") + "مختارات الأرشيف"
    : (usedOnly ? "كتب مستعملة" : page) +
      (searching && !list.length
        ? " <small>جارٍ البحث…</small>"
        : " <small>(" + list.length + ")</small>");
  $("#controls").innerHTML = home
    ? `<button id="uaeTitles" data-page="إصدارات الإمارات">إصدارات الإمارات</button><button data-step="-1" aria-label="السابق">${icon("arrow-right")}</button><button data-step="1" aria-label="التالي">${icon("arrow-left")}</button>`
    : `<select aria-label="ترتيب النتائج"><option value="">الترتيب الافتراضي</option><option value="low">الأقل سعرًا</option><option value="high">الأعلى سعرًا</option><option value="name">العنوان</option></select>`;
  if (home)
    list = [...shelf.slice(offset), ...shelf.slice(0, offset)].slice(0, 5);
  else {
    $("#controls select").value = sort;
    $("#controls select").onchange = (e) => {
      sort = e.target.value;
      render();
    };
  }
  $("#more").hidden =
    list.length <= limit && (!nextPages.length || updating || !!snapshot);
  $("#more").dataset.fetch = String(list.length <= limit);
  $("#more").textContent =
    list.length > limit ? "عرض المزيد" : "جلب نتائج إضافية من المصادر";
  list = list.slice(0, limit);
  visible = list;
  const priced =
    list.length && page === "نتائج البحث"
      ? results.filter((b) => b.offers.length)
      : [];
  const action = (b) =>
    b.type === "الكتب" &&
    (money(b).length > 1 || priced.some((x) => x.id !== b.id && sameBook(b, x)))
      ? "قارن الأسعار"
      : b.brief
        ? "نبذة الكتاب"
        : "التفاصيل";
  grid.innerHTML =
    list
      .map(
        (b) => `<article${b.passages ? ' class="archivalHit"' : ""}>
 <button class="item" data-id="${esc(b.id)}">
 <span class="shelf">${b.condition === "used" ? '<span class="usedTag">مستعمل</span>' : ""}<span class="book${b.format === "genealogy" ? " familyBook" : ""}">${cover(b)}</span></span>
 ${family && (b.format !== "genealogy" || b.cover) ? `<small class="familyLabel">${esc(familyLabel(b))}</small>` : ""}<strong dir="auto">${esc(b.title)}</strong>${family && b.alternate ? `<small dir="auto">${esc(b.alternate)}</small>` : ""}${b.passages && b.excerpt ? `<span class="resultQuote" dir="auto">${esc(b.excerpt)}</span>` : ""}${b.refs && !home ? "<small>" + esc([b.proof || (b.fullTextQuery ? "تطابق في النص أو الوصف" : ""), b.type, ...new Set(b.refs.map((r) => r[0])), b.year || b.dateRange, b.language?.slice(0, 35)].filter(Boolean).join(" · ")) + "</small>" : ""}${contextNotes.has(b) ? `<small class="contextNote">${esc(contextNotes.get(b))}</small>` : ""}<span class="author">${esc(b.author)}</span>
 <span class="cost"><b>${!b.offers.length && b.brief ? esc(b.language || "") : !b.offers.length && b.type !== "الكتب" ? "" : price(first(b)[1], first(b)[3])}</b><span>${action(b)} ${icon("arrow-left")}</span></span>
 </button>${save(b)}${!home && b.refs?.length && !b.offers.length ? `<a class="recordLink" target="_blank" rel="noopener noreferrer" href="${esc(safe(b.refs[0][1]))}">فتح السجل الأصلي ↗</a>` : ""}</article>`,
      )
      .join("") ||
    `<div class="empty">${
      searching
        ? "ما زال البحث جارياً. ستظهر النتائج عند وصولها."
        : page === "المحفوظات"
          ? "لم تحفظ أي عنوان بعد."
          : sourceFilter || usedOnly || language || Object.keys(advanced).length
            ? "لا توجد نتائج ضمن التصفية الحالية. جرّب توسيع النطاق أو مراجعة اللغة والتاريخ والمصدر."
            : partial || !navigator.onLine
              ? "لم يظهر تطابق في المصادر المتاحة. لم يكتمل فحص جميع المصادر. راجع حالة المصادر أو حدّث النتائج."
              : "لم يظهر تطابق في الصفحات التي فُحصت. جرّب تعديل الموضوع والتسميات أو جلب المزيد إن توفر."
    }<button data-page="الرئيسة">العودة للرئيسة</button></div>`;
  // The rotating home shelf links to full details. Only result lists and
  // saved records need compact summaries alongside the other card metadata.
  if (!home)
    grid.querySelectorAll(".item .cost").forEach((priceRow, i) => {
      priceRow.before(resultSummary(summaryRecord(list[i])));
    });
  icons();
}
const appURL = "https://earchive.ae/";
async function shareArchive() {
  const feedback = $("#shareFeedback");
  if (navigator.share) {
    try {
      await navigator.share({ title: "أرشيف عيسى", url: appURL });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(appURL);
    feedback.textContent = "تم نسخ رابط أرشيف عيسى";
  } catch {
    feedback.textContent = "يمكنك نسخ رابط الموقع أعلاه يدوياً.";
  }
}
function guideLinks(lang, title) {
  return `<section class="aboutGuide guide-row" lang="${lang}" translate="no">
    <strong>${title}</strong>
    <div class="formats" dir="ltr">
      <a href="./guides/guide.${lang}.pdf" target="_blank" rel="noopener noreferrer">PDF</a>
      <a href="./guides/guide.${lang}.docx" download>Word</a>
      <a href="https://github.com/eisaShamsi/eArchive/blob/main/docs/guide.${lang}.md" target="_blank" rel="noopener noreferrer">Markdown</a>
    </div>
  </section>`;
}
function about() {
  current = null;
  dialog.setAttribute("aria-labelledby", "aboutTitle");
  const arabic = document.documentElement.matches(":lang(ar)");
  const { version, build, builtAt } = __EARCHIVE_BUILD__;
  dialog.innerHTML = `<div class="row"><h2 id="aboutTitle">حول التطبيق</h2><button id="close" aria-label="إغلاق">${icon("x")}</button></div>
 <section class="about" id="aboutPanel">
 <h3 class="aboutBrand" dir="rtl" lang="ar" translate="no">${brandMarkup}</h3>
 <a class="publisher" translate="no" href="https://edevelopment.ae/" target="_blank" rel="noopener">
   <img src="${publisherLogo}" alt="">
   <span>${arabic ? "أحد تطبيقات عيسى للتطوير · eDevelopment" : "An app by eDevelopment · عيسى للتطوير"}</span>
   <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 18 18 6M6 6h12v12"/></svg>
 </a>
 <details class="buildLabel" title="${esc(buildLabel())}">
   <summary>الإصدار <bdi dir="ltr">${esc(version)}</bdi> · ${arabic ? "تفاصيل الإصدار" : "Details"}</summary>
   البناء <bdi dir="ltr">${esc(build)}</bdi> · <time dir="ltr" datetime="${esc(builtAt)}">${esc(builtAt.slice(0, 10))}</time>
 </details>
 <div class="actions">
   <button id="shareArchive" type="button"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="M9 10.5l6-4M9 13.5l6 4"/></svg>مشاركة رابط أرشيف عيسى</button>
   <a dir="ltr" href="${appURL}" target="_blank" rel="noopener noreferrer">earchive.ae</a>
 </div>
 <div id="shareFeedback" role="status"></div>
 <h3 class="guide-title"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20"/></svg>${arabic ? "دليل المستخدم" : "User guide"}</h3>
 ${guideLinks("ar", "العربية")}
 ${guideLinks("en", "English")}
 <div class="credits">
   <div class="origin"><img class="uae" src="./uae.png" width="108" height="54" alt="علم دولة الإمارات العربية المتحدة" data-darkreader-ignore>
   ${arabic ? "طُوِّر في دولة الإمارات العربية المتحدة بواسطة" : "Developed in the United Arab Emirates by"}</div>
   <strong>${arabic ? "عيسى بن راشد الحصان الشامسي" : "Eisa Rashid ALSHAMSI"}</strong>
   <small><bdi dir="ltr">© 2026 Eisa ALSHAMSI</bdi> · ${arabic ? "جميع الحقوق محفوظة" : "All rights reserved"}</small>
 </div>
 </section>`;
  $("#shareArchive").onclick = shareArchive;
  icons();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
dialog.addEventListener("close", () => {
  if (location.hash === "#about")
    history.replaceState(null, "", location.pathname + location.search);
});
let comparisonRun,
  extra = [],
  comparisonStatus = "";
function stopComparison() {
  comparisonRun?.abort();
  comparisonRun = null;
  extra = [];
  comparisonStatus = "";
}
dialog.addEventListener("close", stopComparison);
dialog.addEventListener("close", () => clearSummaries(dialog));
async function compareTitle(book) {
  stopComparison();
  const run = (comparisonRun = new AbortController());
  const engines = prefs.engines
    .filter(
      (e) =>
        e.enabled &&
        (Object.hasOwn(shops, e.kind) ||
          ["google", "apple", "json"].includes(e.kind)),
    )
    .flatMap((e) =>
      e.kind === "apple"
        ? storefronts.slice(0, batchSize).map((country) => ({ ...e, country }))
        : [e],
    );
  if (!navigator.onLine || !engines.length) {
    comparisonStatus = "تحقق من الاتصال وتفعيل المتاجر في التضبيطات.";
    comparisonRun = null;
    detail(book);
    return;
  }
  comparisonStatus = "جارٍ التحقق من أسعار النسخ الورقية والإلكترونية…";
  detail(book);
  const timeout = setTimeout(() => run.abort(), 15000);
  const responses = await Promise.allSettled(
    engines.map((e) =>
      search(
        e,
        lookupTitle(book),
        run.signal,
        e.kind === "google" ? localStorage.getItem("books-key") : "",
        { scope: "all", page: 1, country: e.country, code: book.code },
      ),
    ),
  );
  clearTimeout(timeout);
  if (run !== comparisonRun || !dialog.open) return;
  comparisonRun = null;
  extra = responses
    .flatMap((r) => r.value?.items || [])
    .filter((x) => sameBook(book, x) && x.offers.length);
  const failed = responses.flatMap((r, i) =>
    r.status === "rejected" ? [engines[i].name] : [],
  );
  comparisonStatus =
    (extra.length ? "اكتمل البحث عن العروض." : "لم تصل أسعار مطابقة جديدة.") +
    (failed.length ? " تعذّر التحقق من " + [...new Set(failed)].join("، ") : "");
  detail(book);
}
const labels = { new: "ورقي جديد", used: "ورقي مستعمل", ebook: "إلكتروني" };
const plotDescription =
  "يوقع بخل إشحفان من حوله في مواقف كوميدية. كتب سلطان الشاعر القصة والحوار، وكتب محمد الجناحي السيناريو.";
function summaryRecord(b) {
  // Page hits already carry the original quotations and their coordinates.
  // Keep these next to the highlighting controls in every interface language.
  if (b.passages?.length) return b;
  return b.refs?.some(([, url]) =>
    url.startsWith("https://www.dubaiplus.net/web/ar-AE/s/series/703121448448_"),
  )
    ? {
        ...b,
        summary: plotDescription,
        summaryNotice: b.summaryKind === "notice" ? b.summary : undefined,
        summaryKind: "description",
        publicSummary: false,
      }
    : b;
}
function detail(b) {
  const record = summaryRecord(b);
  clearSummaries(dialog);
  const context = searchContext();
  const highlightTerms = sourceLabels(b, context);
  dialog.setAttribute("aria-labelledby", "recordTitle");
  current = b;
  const isBook = b.type === "الكتب";
  const groups = groupOffers(
    b,
    isBook ? [...extra, ...web, ...inventory, ...catalog, ...results] : [],
  );
  const sections = Object.entries(groups);
  for (const [, items] of sections)
    items.sort((a, b) => compare(a.offer, b.offer));
  const offers = sections.flatMap(([, items]) => items.map((x) => x.offer)),
    available = offers.filter((o) => o[1] != null);
  const linkFor = (
    { offer: [name, p, url, c, time, failed, grade], item },
    peers,
  ) =>
    `<a target="_blank" rel="noopener noreferrer" href="${esc(b.id === 720 ? "./reading.html" : safe(url))}"><span>${esc(name)}${item.code ? `<time>${esc(item.code)}</time>` : ""}${grade ? " · " + esc(grade) : ""}${p !== 0 ? `<time>${stamp(time)}${failed ? " · تعذّر آخر تحديث" : ""}</time>` : ""}</span>${best([name, p, url, c, time, failed, grade], peers) ? "<small>أفضل سعر</small>" : ""}<span class="quote"><b>${p == null ? "نفد المخزون" : price(p, c)}</b>${p && c !== prefs.currency && convert(p, c, prefs.currency) != null ? `<time>${esc(display(p, c))}</time>` : ""}</span>${icon("external-link")}</a>`;
  const blocks = sections
    .map(([type, items]) => {
      const peers = items.map((x) => x.offer).filter((o) => o[1] != null);
      return (
        (isBook
          ? `<h4 class="offerType">${labels[type]} · ${peers.length}</h4>`
          : "") +
        (items.length
          ? items.map((x) => linkFor(x, peers)).join("")
          : isBook
            ? '<p class="unquoted">لم يصل عرض مطابق حتى الآن.</p>'
            : "")
      );
    })
    .join("");
  const refs = (b.refs || []).filter((r) => !offers.some((o) => o[2] === r[1]));
  const stores = links(b.code || b.title);
  dialog.innerHTML = `<div class="row"><button aria-label="إغلاق" id="close">${icon("x")}</button>${save(b)}</div>
 ${searchHeading(context.query)}
 <div class="info"><div class="book${b.format === "genealogy" ? " familyBook" : ""}">${cover(b)}</div><div><small>${b.condition === "used" ? "مستعمل · " : ""}${esc(b.type)}${b.category === b.type ? "" : " / " + esc(b.category)}</small><h2 id="recordTitle" dir="auto">${esc(b.title)}</h2><span translate="no" dir="auto">${esc(b.author)}</span>${b.translator ? `<div><span>ترجمة</span> <bdi translate="no">${esc(b.translator)}</bdi></div>` : ""}<p>${esc([b.publisher, b.year, b.language || (!b.refs ? "العربية" : "")].filter(Boolean).join(" · "))}<br><bdi>${b.code ? (b.code.startsWith("97") ? "ISBN " : "GTIN ") + esc(b.code) : ""}</bdi></p></div></div>
 ${b.alternate ? `<p dir="auto">${esc(b.alternate)}</p>` : ""}
 <div id="recordSummary" aria-live="polite" translate="no"></div>
 ${record.summary === plotDescription ? '<a href="https://elcinema.com/work/1391608/" target="_blank" rel="noopener noreferrer">ملخص القصة وفريق العمل على السينما.كوم ↗</a>' : ""}
 ${b.proof ? `<p><b>${esc(b.proof)}</b></p>` : ""}
 ${b.passages ? pageLinks(b.passages) : b.excerpt ? `<p class="recordExcerpt" dir="auto">${esc(b.excerpt)}</p>` : ""}
 ${b.matchedPage && !b.passages ? `<p>أول صفحة مطابقة بحسب الفهرس · ${b.matchedPage}</p>` : ""}
 <h3>${icon("scale")}${available.length > 1 ? "مقارنة الأسعار" : offers.length ? "العروض والروابط" : "روابط المصادر"}</h3>
 ${isBook ? `<button id="compareTitle" ${comparisonRun ? "disabled" : ""}>بحث عن جميع النسخ والأسعار</button><p role="status">${esc(comparisonStatus || (updating ? "جارٍ البحث في المصادر…" : ""))}</p>` : ""}
 ${blocks}
 ${anchors(refs)}
 ${b.id !== 720 && (b.offers.length || refs.length) ? '<button id="copyLink">نسخ رابط المصدر</button>' : ""}
 ${!isBook && !offers.length ? "<p>يفتح الرابط سجلّ المصدر مباشرة. قد يتطلب الاطلاع على الأصل تصريحًا.</p>" : ""}
 ${available.some((o) => o[1]) ? `<p>${b.condition === "used" ? "تُقارن الأسعار داخل كل نوع ودرجة حالة. تحقّق من حالة النسخة والشحن والتوفر لدى البائع." : b.refs ? "قد تختلف الطبعات والإتاحة حسب البلد والمتجر. تُقارن الأسعار داخل كل نوع وحالة، ولا تشمل الشحن." : "تُراجع الأسعار يوميًا عند توفر بيانات المتجر، ولا تشمل الشحن."} التحويل تقريبي حسب أسعار Frankfurter بتاريخ ${rateDate()}. تحقّق من السعر عند الشراء.</p>` : ""}
 ${b.refs ? '<button class="retry">بحث جديد عن العنوان</button>' : ""}
 ${stores.length ? '<h3>روابطك المخصصة</h3><div class="links">' + anchors(stores) + "</div>" : ""}
 ${b.work ? '<button id="editions">عرض الطبعات بكل اللغات</button>' : b.type === "الكتب" ? '<button id="translations">البحث عن ترجمات</button>' : ""}
 ${marketplace(b.code || b.title, b.condition === "used")}`;
  dialog
    .querySelector(".row")
    .insertBefore(libraryActions(b), dialog.querySelector(".row .save"));
  if (b.citation) {
    const button = referenceButton([b]);
    button.id = "exportRecord";
    button.textContent = "تنزيل المرجع (RIS)";
    button.removeAttribute("title");
    dialog.querySelector("#compareTitle")?.before(button);
  }
  const summaryRoot = dialog.querySelector("#recordSummary");
  const online = () => prefs.onlineSummaries;
  attachSummary(summaryRoot, record, online);
  offerSummaryLookup(summaryRoot, record, online);
  const scan = attachSourceViewer(
    dialog,
    b,
    prefs.sourcePreview,
    context.query,
    context.groups,
  );
  if (prefs.sourcePreview) attachSourcePreview(dialog, b, scan, highlightTerms);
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
  if (btn.id === "editMeaning" && meaning) {
    $("#subject").value = meaning.subject;
    $("#synonyms").value = [
      ...new Set([...meaning.aliases, ...localFamilyNames()]),
    ].join(" | ");
    $("#focus").value = meaning.focus.join(" | ");
    expand(true);
    $("#advanced").scrollIntoView({ block: "start" });
    $("#subject").focus({ preventScroll: true });
    return;
  }
  if (btn.id === "retrySources") {
    if (
      !updating &&
      !snapshot &&
      navigator.onLine &&
      retryState().ready.length
    ) {
      online(null, "retry");
      render();
    }
    return;
  }
  if (btn.id === "loadPages" && !updating && nextPages.length) {
    online(null, "more");
    render();
    return;
  }
  if (btn.id === "more") {
    if (btn.dataset.fetch === "true" && !updating && nextPages.length)
      online(null, "more");
    limit += 30;
    render();
  }
  if (btn.id === "compareTitle") return compareTitle(current);
  if (btn.id === "copyLink") {
    const url = safe(
      money(current)[0]?.[2] ||
        current.offers[0]?.[2] ||
        current.refs?.[0]?.[1],
    );
    if (url)
      navigator.clipboard
        ?.writeText(url)
        .then(() => (btn.textContent = "تم نسخ الرابط"))
        .catch(() => prompt(ui("رابط المصدر"), url)) ??
        prompt(ui("رابط المصدر"), url);
    return;
  }
  if (btn.id === "editions" || btn.id === "translations") {
    dialog.close();
    go("نتائج البحث", current.title, false, null, false, {
      scope: "translations",
      work: current.work,
      language: "",
    });
    $("main").scrollIntoView();
    return;
  }
  if (btn.id === "remember") {
    rememberWhenDone = updating;
    return remember();
  }
  if (btn.dataset.openSearch != null)
    return recall(records[+btn.dataset.openSearch], false);
  if (btn.dataset.updateSearch != null)
    return recall(records[+btn.dataset.updateSearch], true);
  if (btn.dataset.deleteSearch != null) {
    const r = records[+btn.dataset.deleteSearch];
    if (confirm(ui("حذف البحث المحفوظ «" + r.q + "»؟")))
      forgetSearch(r)
        .then(render)
        .catch(() => alert(ui("تعذّر حذف البحث.")));
    return;
  }
  if (btn.dataset.condition) {
    if (snapshot)
      return go(
        page,
        q,
        btn.dataset.condition === "used",
        null,
        false,
        searchState(),
      );
    historyMessage = "";
    rememberWhenDone = false;
    gradeFilter = sellerFilter = "";
    usedOnly = btn.dataset.condition === "used";
    limit = 30;
    render();
  }
  if (btn.id === "matchTitle" || btn.id === "matchRelated") {
    includeRelated = btn.id === "matchRelated";
    sourceFilter = "";
    limit = 30;
    render();
    return;
  }
  if (btn.dataset.domain) {
    scopeMenu.value = btn.dataset.domain;
    scopeMenu.dispatchEvent(new Event("change", { bubbles: true }));
    input.focus({ preventScroll: true });
    $("#searchForm").scrollIntoView({ block: "center", behavior: "smooth" });
    return;
  }
  if (btn.id === "used") {
    go("نتائج البحث", "", true);
    $("main").scrollIntoView({ behavior: "smooth" });
  } else if (btn.dataset.query) {
    clearMeaningFields();
    input.value = btn.dataset.query;
    $("#searchForm").requestSubmit();
  }
  if (step) {
    offset = (offset + Number(step) + shelf.length) % shelf.length;
    render();
  }
  if (btn.id === "navAbout" || btn.id === "about" || btn.id === "aboutPrefs")
    return about();
  if (btn.id === "settings") location.hash = "settings";
  if (btn.classList.contains("retry")) {
    if (!dialog.open) {
      const r = savedQuery();
      if (r) return recall(r, true);
      refresh();
      return go(page, q, usedOnly, null, false, searchState());
    }
    const title = dialog.open ? current.title : q;
    const used = dialog.open ? current.condition === "used" : usedOnly;
    dialog.close();
    go("نتائج البحث", title, used);
  }
  const book = dialog.open
    ? current
    : visible.find((b) => String(b.id) === (s || id));
  if (id && book) {
    detail(book);
    if (
      book.type === "الكتب" &&
      !snapshot &&
      navigator.onLine &&
      (scope !== "all" || terms(lookupTitle(book)) !== terms(q))
    )
      compareTitle(book);
  }
  if (s && book) {
    saved = saved.includes(book.id)
      ? saved.filter((x) => x !== book.id)
      : [...saved, book.id];
    stored = stored.filter((x) => x.id !== book.id);
    if (typeof book.id === "string" && saved.includes(book.id))
      stored.push(inventory.find((b) => b.id === book.id) || book);
    try {
      localStorage.webSaved = JSON.stringify(stored);
      localStorage.saved = JSON.stringify(saved);
    } catch {
      alert(ui("تعذّر حفظ القائمة على هذا الجهاز."));
    }
    render();
    if (dialog.open) detail(book);
  }
};
$("#hero form").onsubmit = (e) => {
  e.preventDefault();
  if (input.value.trim() !== q) clearInferred();
  const raw = Object.fromEntries(
    fields.map((k) => [k, $("#" + k).value.trim()]),
  );
  if (scopeMenu.value !== "genealogy")
    for (const k of familyFields) delete raw[k];
  const selected = readFilters({ ...raw, ...targets.read() });
  let error = targets.validate();
  if ((raw.from && !selected.from) || (raw.to && !selected.to))
    error = "أدخل السنة بالأرقام من ١ إلى ٩٩٩٩.";
  else if (selected.from && selected.to && +selected.from > +selected.to)
    error = "سنة البداية يجب أن تسبق سنة النهاية أو تساويها.";
  const phrase =
    input.value.trim() ||
    selected.subject ||
    selected.title ||
    selected.author ||
    selected.publisher ||
    selected.familyPlace ||
    (selected.familyType &&
      selected.familyType !== "mention" &&
      familyTypes[selected.familyType]) ||
    (scopeMenu.value === "community" ? "أخبار المجتمع" : "");
  if (!phrase && !error) error = "أدخل عبارة بحث أو عنوانًا أو مؤلفًا أو ناشرًا.";
  if (error) {
    expand(true);
    $("#filterError").textContent = error;
    $("#advanced").scrollIntoView({ block: "nearest" });
    return;
  }
  recentQueries.record(phrase);
  go(
    "نتائج البحث",
    phrase,
    usedOnly && ["book", "all"].includes(scopeMenu.value),
    null,
    false,
    {
      submitted: true,
      scope: scopeMenu.value,
      language: languageMenu.value,
      advanced: selected,
    },
  );
  $("main").scrollIntoView({ behavior: "smooth" });
};
input.oninput = () => {
  if (input.value.trim() !== q) clearInferred();
  syncPilotLink();
  if (
    meaning &&
    input.value.trim() !== q &&
    ($("#subject").value === meaning.subject ||
      (meaning.manual && !$("#subject").value))
  )
    clearMeaningFields();
  if (
    !input.value &&
    page === "نتائج البحث" &&
    !language &&
    !Object.keys(advanced).length &&
    scope === "all"
  )
    go(types[0]);
};
document.onkeydown = (e) => {
  if (e.key === "Escape") {
    menu.hidden = true;
    $("#cats").setAttribute("aria-expanded", false);
  }
};
setupArchives();
setupAcademic((source) => {
  const record = normalize(source, "openalex");
  if (record) detail(record);
});
setupIndexing();
setup();
setupLibrary({
  bookmarks: () => [
    ...catalog.filter((book) => saved.includes(book.id)),
    ...stored.filter((book) => saved.includes(book.id)),
  ],
  localBook: (id) => catalog.find((book) => book.id === id),
  openBook: (book) => detail(book),
});
initializeHistory().then(() => {
  if (page === "المحفوظات" || q) render();
});
if (location.hash === "#about") about();
const requested = new URLSearchParams(location.search)
  .get("q")
  ?.trim()
  .slice(0, 240);
if (requested && !onPanel()) {
  const params = new URLSearchParams(location.search);
  const target = params.get("scope");
  go("نتائج البحث", requested, false, null, false, {
    scope: Object.hasOwn(scopes, target) ? target : "all",
    language: /^[a-z]{3}$/.test(params.get("language") || "")
      ? params.get("language")
      : "",
    advanced: readFilters(Object.fromEntries(params)),
  });
  $("main").scrollIntoView();
} else render();
refresh();
window.addEventListener("hashchange", () => {
  if (location.hash === "#about") return about();
  if (dialog.open && !current) dialog.close();
  if (onPanel()) controller?.abort();
  else if (page === "نتائج البحث")
    go(page, q, usedOnly, snapshot, false, searchState());
  else render();
});
setInterval(refresh, 3600000);
window.addEventListener("online", refresh);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .catch(console.warn);
}

setupUILanguage();
setupSummaries();
