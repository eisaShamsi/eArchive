import { resultSummary } from "./result-summary.js";
import { loadJournals, journalBrief } from "./academic-journals.js";
import journalCounts from "./academic-journal-counts.json" with { type: "json" };
import { openAlexAbstract } from "./federation.js";
import { libraryActions } from "./research-library.js";
import { esc, safe } from "./sources.js";
import { locales } from "./ui-language.js";
import { academic, sectors } from "./ui-locales/academic.js";
import { messages as libraryLabels } from "./ui-locales/library.js";
import {
  affiliationURL,
  entries,
  findAcademic,
  groupWorks,
  loadDirectory,
  loadUniversityArchives,
  selected,
} from "./academic-data.js";

const language = () =>
  Math.max(0, locales.indexOf(document.documentElement.lang.split("-")[0]));
const t = (id) => (academic[id] ?? sectors[id])[language()];
const display = (org) => (language() || !org.ar ? org.en : org.ar);
const isolate = (value) => "<bdi>" + esc(value) + "</bdi>";
const external = (url, label) =>
  safe(url)
    ? `<a target="_blank" rel="noopener noreferrer" href="${esc(safe(url))}">${isolate(label)} <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 19 19 5M7 5h12v12"/></svg></a>`
    : "";
const number = (n) => n.toLocaleString("en-US");
const registered = new Set(entries.map((r) => r.institution));
const countries = locales.map(
  (loc) => new Intl.DisplayNames([loc], { type: "region" }),
);
const region = (code) => countries[language()].of(code);
const resourceTypes = [
  "verified",
  "repository",
  "archive",
  "library",
  "courses",
  "publications",
  "institution",
  "inactive",
];
const relationships = [
  "published",
  "required",
  "recommended",
  "additional",
  "listed",
];
const batch = 18;
const hashFor = (state) => {
  const params = new URLSearchParams(
    Object.entries(state).filter(([, v]) => v),
  );
  return "#academic" + (params.size ? "?" + params : "");
};
function options(values, label, choice, text = t) {
  return (
    `<option value="">${t(label)}</option>` +
    values
      .map(
        (v) =>
          `<option value="${esc(v)}"${String(v) === choice ? " selected" : ""}>${esc(text(v))}</option>`,
      )
      .join("")
  );
}
const byOrg = new Map(selected.map((o) => [o.id, o]));
function filters(materials, rows, state) {
  const byName = (a, b) =>
    region(a).localeCompare(region(b), locales[language()]);
  // Preserve a selected country or sector when changing tabs, even when
  // the current reading-list sample has no evidence in that region.
  const available = new Set(rows.map((r) => r.country));
  if (/^[A-Z]{2}$/.test(state.country || "")) available.add(state.country);
  const nations = [...available].sort(byName);
  const codes = Object.keys(sectors).filter(
    (code) =>
      state.sector === code || rows.some((r) => r.sectors.includes(code)),
  );
  const select = (name, values, label, text) =>
    `<select name="${name}" aria-label="${t(label)}">${options(values, label, state[name], text)}</select>`;
  const archive = state.tab === "archives";
  const journals = state.tab === "journals";
  const placeholder = t(
    journals
      ? "journalsSearch"
      : archive
        ? "archiveSearch"
        : materials
          ? "search"
          : "query",
  );
  let journalFilters = "";
  if (journals) {
    const lang = new Intl.DisplayNames([locales[language()]], {
      type: "language",
    });
    const languages = [...new Set(rows.flatMap((r) => r.languages))].sort(
      (a, b) => lang.of(a).localeCompare(lang.of(b), locales[language()]),
    );
    const publishers = new Map(
      rows.filter((r) => r.ror).map((r) => [r.ror, r.publisher]),
    );
    const ids = [...publishers.keys()].sort((a, b) =>
      publishers.get(a).localeCompare(publishers.get(b)),
    );
    journalFilters =
      select("kind", ["linked", "otherPublisher"], "journalDirectory") +
      select("lang", languages, "journalLang", (v) => lang.of(v)) +
      select("publisher", ids, "academicPublisher", (id) => publishers.get(id));
  }
  return `<form class="academicFilters" role="search">
  <input type="search" name="q" dir="auto" autocomplete="off" maxlength="240" placeholder="${placeholder}" aria-label="${placeholder}" value="${esc(state.q)}">
  ${archive ? "" : select("sector", codes, "sector")}
  ${select("country", nations, "country", region)}
  ${journals ? journalFilters : archive ? "" : select("kind", materials ? relationships : resourceTypes, materials ? "relation" : "kind")}
  ${
    materials
      ? select("org", [...registered], "any", (v) => display(byOrg.get(v))) +
        select(
          "year",
          [...new Set(rows.map((r) => r.year).filter(Boolean))].sort(
            (a, b) => b - a,
          ),
          "yearFilter",
          String,
        ) +
        select("access", ["brief", "pdf"], "access")
      : ""
  }
  <button type="reset">${t("reset")}</button>
 </form>`;
}
const journalUrl = (row) => "https://doaj.org/toc/" + row.uid;
function journalCard(row) {
  const id = language(),
    url = journalUrl(row);
  return `<article class="academicWork journalCard">
  <div><h3>${isolate(row.title)}</h3>${row.alt ? isolate(row.alt) : ""}
  <p class="workSummary" lang="${locales[id]}">${esc(journalBrief(row, id))}</p>
  <small dir="ltr">ISSN ${esc(row.issn.join(" · "))}</small></div>
  <section><strong>${t("publisher")}</strong> · ${isolate(row.publisher)} · ${isolate(region(row.country))}
  ${row.ror ? `<div>${external("https://ror.org/" + row.ror, t("linked") + " · ROR")}</div>` : ""}
  <div class="academicLinks">${external(url, "DOAJ")}${external(row.url, t("sourceJournal"))}</div>
  </section></article>`;
}
function journalRecord(row) {
  return {
    title: row.title,
    aliases: [row.alt],
    format: "serial",
    source: "DOAJ",
    publisher: row.publisher,
    issn: row.issn,
    url: journalUrl(row),
    refs: [[row.publisher, row.url]],
    brief: locales.map((_, i) => journalBrief(row, i)),
  };
}
function orgCard(org) {
  const primary = display(org);
  const alternative = primary === org.en ? org.ar : org.en;
  const info = [
    region(org.country),
    org.year ? t("year") + " " + org.year : null,
    org.inactive ? t("inactive") : null,
  ].filter(Boolean);
  return `<article class="academicOrg" data-org="${esc(org.id)}">
  <small>${esc(info.join(" · "))}</small>
  <h3>${isolate(primary)}</h3>
  ${alternative ? `<div>${isolate(alternative)}</div>` : ""}
  ${org.aliases.length ? `<div class="academicAliases">${org.aliases.slice(0, 4).map(isolate).join(" · ")}</div>` : ""}
  <div class="academicSectors">${org.sectors.map((s) => `<button data-sector="${s}">${t(s)}</button>`).join("")}</div>
  ${org.inferred ? `<small>${t("inferred")}</small>` : ""}
  <div class="academicLinks">
   ${org.url ? external(org.url, t(org.type)) : ""}
   ${registered.has(org.id) ? `<a href="${hashFor({ tab: "works", org: org.id })}">${t("materials")}</a>` : ""}
   ${journalCounts[org.ror] ? `<a href="${hashFor({ tab: "journals", publisher: org.ror })}">${t("journals")} (${journalCounts[org.ror]})</a>` : ""}
   ${org.wikidata ? external("https://www.wikidata.org/wiki/" + org.wikidata, "Wikidata") : ""}
   ${org.ror ? external("https://ror.org/" + org.ror, t("registry")) : ""}
  </div>
  ${
    org.ror
      ? `<details class="academicResearch" data-ror="${org.ror}">
   <summary>${t("affiliation")} · OpenAlex</summary>
   <p>${t("researchHint")}</p>
   <form><input type="search" name="topic" dir="auto" maxlength="150" aria-label="${t("researchQuery")}" placeholder="${t("researchQuery")}"><button>${t("researchGo")}</button></form>
   <div class="affiliationResults" aria-live="polite"></div>
  </details>`
      : ""
  }
 </article>`;
}
function evidence(r) {
  const course = r.course;
  const label = course
    ? [course.course, course.term, language() ? course.title : course.ar]
    : [r.year];
  return `<section>
  <div><strong>${t(r.status)}</strong> · ${isolate(display(r.org))}</div>
  <div>${label.map(isolate).join(" · ")}</div>
  <small>${isolate(r.locator)}${r.isbn ? " · " + isolate("ISBN " + r.isbn) : ""}</small>
  ${Object.values(r.pdf || {}).includes(r.url) ? "" : external(r.url, t(course ? "readingList" : "source"))}
  ${r.pdf ? `<div class="academicDownloads">${r.pdf.ar ? external(r.pdf.ar, t("arabicPdf")) : ""}${r.pdf.en ? external(r.pdf.en, t("englishPdf")) : ""}</div>` : ""}
 </section>`;
}
function workRecord(r) {
  // A syllabus date belongs to the course, not to its assigned reading.
  return {
    title: r.work,
    author: r.author,
    year: r.course ? undefined : r.year,
    format: r.isbn ? "book" : "research",
    isbn: r.isbn,
    source: r.org.en,
    url: r.url,
    locator: [r.course?.course, r.course?.term, r.locator]
      .filter(Boolean)
      .join(" · "),
    refs: [
      ...Object.entries(r.pdf || {}).map(([lang, url]) => [
        "PDF · " + lang,
        url,
      ]),
      [t("summarySource"), r.briefSource],
    ],
    brief: r.brief,
    aliases: [...(r.aliases || []), r.org.ar],
  };
}
function workCard({ items, organizations }) {
  const { author, work } = items[0];
  // A course can assign a chapter. Keep the whole-work summary separate
  // from the evidence for each specific reading and edition.
  const item =
    items.find((r) => r.brief && r.briefSource) || items.find((r) => r.brief);
  const brief = item
    ? `${item.briefKind === "scope" || (item.course && !item.briefSource) ? `<small>${t("scopeBrief")}</small>` : ""}<p class="workSummary" lang="${locales[language()]}">${esc(item.brief[language()])}</p>
    ${item.briefSource ? external(item.briefSource, t("summarySource")) : ""}`
    : "";
  return `<article class="academicWork">
   <div><h3>${isolate(work)}</h3>${author ? isolate(author) : ""}
   ${brief}
   ${items.length > 1 ? `<p>${t("guide")} · ${organizations} &nbsp; ${t("instances")} · ${items.length}</p>` : ""}
   <a class="academicTitle" href="./search.html?q=${encodeURIComponent(work)}">${t("compare")}</a></div>
   <div>${items.map(evidence).join("")}</div>
 </article>`;
}

const pending = new Map();
const abstracts = new WeakMap();
function stop(details) {
  pending.get(details)?.abort();
  pending.delete(details);
}
async function research(details, page = 1) {
  const list = details.querySelector(".affiliationResults");
  const query =
    page === 1
      ? details.querySelector("input").value.trim()
      : details.dataset.term;
  details.dataset.term = query;
  if (page === 1) list.replaceChildren();
  list.querySelector("[data-next]")?.remove();
  const next = document.createElement("div");
  next.textContent = t("loading");
  list.append(next);
  stop(details);
  const request = new AbortController();
  pending.set(details, request);
  const timer = setTimeout(() => request.abort("timeout"), 12000);
  try {
    const resp = await fetch(affiliationURL(details.dataset.ror, query, page), {
      signal: request.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!resp.ok) throw Error("OpenAlex " + resp.status);
    const { results, meta } = await resp.json();
    if (pending.get(details) !== request) return;
    if (!Array.isArray(results)) throw Error("Invalid response");
    next.innerHTML =
      results
        .map((r) => {
          const href = safe(r.doi) || safe(r.id);
          return `<div class="affiliatedWork">${external(href, r.title || r.id) || isolate(r.title)}
      ${isolate(r.publication_year)} ${r.open_access?.is_oa ? external(r.open_access.oa_url, t("open")) : ""}</div>`;
        })
        .join("") || t("noWorks");
    for (const [i, container] of next
      .querySelectorAll(".affiliatedWork")
      .entries()) {
      const item = results[i];
      const summary = openAlexAbstract(item);
      const url = safe(item.doi) || safe(item.id);
      const record = {
        summary,
        summaryKind: "abstract",
        title: item.title,
        url,
        refs: [
          ["OpenAlex", safe(item.id)],
          [t("open"), item.open_access?.is_oa && safe(item.open_access.oa_url)],
        ],
        doi: item.doi,
        year: item.publication_year,
        source: "OpenAlex",
        format: "research",
      };
      container.append(resultSummary(record));
      if (!url || !item.title) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = summary
        ? t("abstract")
        : libraryLabels.abstract[language()];
      abstracts.set(button, record);
      container.append(button, libraryActions(record));
    }
    if (results.length && page * 8 < Math.min(10000, meta?.count || 0))
      next.insertAdjacentHTML(
        "beforeend",
        `<button data-next="${page + 1}">${t("more")}</button>`,
      );
  } catch {
    if (pending.get(details) === request)
      next.innerHTML = `${t("researchError")} <button data-next="${page}">${t("retry")}</button>`;
  } finally {
    clearTimeout(timer);
    if (pending.get(details) === request) pending.delete(details);
  }
}

export function setupAcademic(openRecord) {
  const panel = document.querySelector("#academic");
  const $ = (sel) => panel.querySelector(sel);
  const onPage = () => /^#academic(?:\?|$)/.test(location.hash);
  let directory,
    archives,
    archive,
    journals,
    journalRows,
    rows,
    materials,
    state,
    limit,
    active = 0,
    timer;
  const cancel = () => {
    clearTimeout(timer);
    for (const details of pending.keys()) stop(details);
  };
  function draw(append = false) {
    if (!append) cancel();
    const matches = findAcademic(rows, state);
    const cards = materials ? groupWorks(matches) : matches;
    const count = new Set(matches.map((row) => row.country)).size;
    $("#academicStats").textContent = [
      t(
        journals
          ? "journals"
          : archive
            ? "collections"
            : materials
              ? "refs"
              : "found",
      ),
      number(cards.length),
      t("countries"),
      number(count),
    ].join(" · ");
    const results = $("#academicResults");
    if (!append) results.replaceChildren();
    const start = results.children.length;
    const page = cards.slice(append ? limit - batch : 0, limit);
    results.insertAdjacentHTML(
      "beforeend",
      page
        .map(journals ? journalCard : materials ? workCard : orgCard)
        .join("") || `<p>${t("empty")}</p>`,
    );
    if (journals || materials) {
      page.forEach((card, i) => {
        const el = results.children[start + i];
        if (journals)
          el.querySelector(".academicLinks").append(
            libraryActions(journalRecord(card)),
          );
        else {
          if (!el.querySelector(".workSummary"))
            el.querySelector("h3").after(
              resultSummary(workRecord(card.items[0])),
            );
          el.querySelectorAll("section").forEach((section, j) => {
            section.append(libraryActions(workRecord(card.items[j])));
          });
        }
      });
    }
    $("#academicMore").hidden = limit >= cards.length;
  }
  function update(keepPage = false) {
    const values = Object.fromEntries(new FormData($(".academicFilters")));
    values.q = values.q.trim().slice(0, 240);
    state = {
      tab: journals
        ? "journals"
        : archive
          ? "archives"
          : materials
            ? "works"
            : "",
      ...values,
    };
    history.replaceState(history.state, "", hashFor(state));
    if (!keepPage || !limit) limit = batch;
    draw();
    const common = { sector: state.sector, country: state.country, q: state.q };
    for (const link of panel.querySelectorAll(
      ".academicTabs a:not([aria-current])",
    )) {
      const tab = link.dataset.tab;
      link.href = hashFor({
        ...common,
        tab,
        sector: tab === "archives" ? "" : common.sector,
      });
    }
  }
  async function route(keepPage = false) {
    const token = ++active;
    cancel();
    if (!onPage()) return;
    state = Object.fromEntries(
      new URLSearchParams(location.hash.split("?")[1]),
    );
    archive = state.tab === "archives";
    materials = state.tab === "works";
    journals = state.tab === "journals";
    state.q = (state.q || "").slice(0, 240);
    if (!keepPage) window.scrollTo(0, 0);
    if (archive && !archives) {
      panel.textContent = t("loading");
      try {
        archives = await loadUniversityArchives();
      } catch {
        if (active === token)
          panel.innerHTML = `<p role="alert">${t("archiveFailed")}</p><button data-reload>${t("retry")}</button>`;
        return;
      }
      if (active !== token) return;
    }
    if (journals && !journalRows) {
      panel.textContent = t("loading");
      try {
        journalRows = await loadJournals();
      } catch {
        if (active === token)
          panel.innerHTML = `<p role="alert">${t("journalsFailed")}</p><button data-reload>${t("retry")}</button>`;
        return;
      }
      if (active !== token) return;
    }
    if (!journals && !materials && !archive && !directory) {
      panel.textContent = t("loading");
      const loaded = await loadDirectory();
      if (active !== token) return;
      directory = loaded;
    }
    rows = journals
      ? journalRows
      : archive
        ? archives
        : materials
          ? entries
          : directory.rows;
    const credit = journals
      ? external("https://doaj.org/docs/journal-csv/", "DOAJ · 2026-11-28") +
        " · " +
        external(
          "https://creativecommons.org/licenses/by-sa/4.0/",
          "CC BY-SA 4.0",
        )
      : archive
        ? external("https://www.wikidata.org/wiki/Q27032435", "Wikidata · CC0")
        : materials
          ? ""
          : directory.failed
            ? `<p role="alert">${t("failed")} <button data-reload>${t("retry")}</button></p>`
            : external(
                "https://github.com/ror-community/ror-data",
                "ROR · " + directory.release.split("-ror-data")[0] + " · CC0",
              );
    panel.innerHTML = `<div class="academicHeading"><h2>${t("name")}</h2><p>${t("intro")}</p></div>
   <div class="academicTabs">
    <a href="#academic" data-tab="" ${materials || archive || journals ? "" : 'aria-current="page"'}>${t("guide")}</a>
    <a href="#academic?tab=works" data-tab="works" ${materials ? 'aria-current="page"' : ""}>${t("materials")}</a>
    <a href="#academic?tab=journals" data-tab="journals" ${journals ? 'aria-current="page"' : ""}>${t("journals")}</a>
    <a href="#academic?tab=archives" data-tab="archives" ${archive ? 'aria-current="page"' : ""}>${t("collections")}</a>
   </div>
   ${filters(materials, rows, state)}
   <div class="academicNote">${t(journals ? "journalsNote" : archive ? "archiveNote" : materials ? "evidence" : "note")} ${credit}</div>
   <p id="academicStats" role="status"></p>
   <div id="academicResults" class="${materials || journals ? "academicWorks" : "academicOrgs"}"></div>
   <button id="academicMore">${t("more")}</button>`;
    update(keepPage);
  }
  panel.addEventListener("input", (e) => {
    if (!e.target.closest(".academicFilters")) return;
    clearTimeout(timer);
    if (e.target.matches("select")) update();
    else timer = setTimeout(update, 120);
  });
  panel.addEventListener("reset", (e) => {
    e.preventDefault();
    for (const control of e.target.querySelectorAll("select,input"))
      control.value = "";
    update();
  });
  panel.addEventListener("submit", (e) => {
    e.preventDefault();
    const details = e.target.closest(".academicResearch");
    if (details) research(details);
    else update();
  });
  panel.addEventListener(
    "toggle",
    (e) => {
      const details = e.target;
      if (!details.matches(".academicResearch")) return;
      if (details.open) research(details);
      else stop(details);
    },
    true,
  );
  panel.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    if (abstracts.has(button)) return openRecord(abstracts.get(button));
    if (button.dataset.sector) {
      $(".academicFilters [name=sector]").value = button.dataset.sector;
      update();
      $(".academicTabs").scrollIntoView();
    } else if (button.id === "academicMore") {
      limit += batch;
      draw(true);
    } else if (button.hasAttribute("data-reload")) {
      directory = null;
      route();
    } else if (button.dataset.next)
      research(button.closest("details"), Number(button.dataset.next));
  });
  window.addEventListener("hashchange", () => route());
  const observer = new MutationObserver(() => {
    if (onPage()) route(true);
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"],
  });
  route();
}

// Keep institution matches separate from the bibliographic results and their
// cross-check scores: a directory entry is not independent evidence for a claim.
let lastQuery;
export async function showAcademicMatches(query, scope) {
  const el = document.querySelector("#academicMatches");
  const key = JSON.stringify([scope, query]);
  if (key === lastQuery) return;
  lastQuery = key;
  el.hidden = true;
  el.replaceChildren();
  if (!query || query.length < 2 || query.length > 240) return;
  const { rows } = await loadDirectory();
  if (key !== lastQuery) return;
  const orgs = findAcademic(rows, { q: query });
  const works = groupWorks(findAcademic(entries, { q: query }));
  // Don't download the full serial index on ordinary book searches.
  let journals = [];
  if (
    scope === "journal" ||
    /(?:^(?:ISSN\s*:?\s*)?[0-9٠-٩]{4}[- ]?[0-9٠-٩]{3}[0-9٠-٩X]$|journal|دوري[ةا]|مجل(?:ة|ات)|revue|revista|期刊)/iu.test(
      query,
    )
  ) {
    try {
      journals = findAcademic(await loadJournals(), { q: query });
    } catch {
      /* Directory and course results remain available. */
    }
    if (key !== lastQuery) return;
  }
  if (!orgs.length && !works.length && !journals.length) return;
  el.innerHTML =
    `<strong>${academic.name[0]}</strong> ` +
    (orgs.length
      ? `<a href="${hashFor({ q: query })}"><span>${academic.guide[0]}</span> (${number(orgs.length)}) · ${isolate(orgs[0].ar || orgs[0].en)}</a>`
      : "") +
    (journals.length
      ? `<a href="${hashFor({ tab: "journals", q: query })}"><span>${academic.journals[0]}</span> (${number(journals.length)}) · ${isolate(journals[0].title)}</a>`
      : "") +
    (works.length
      ? `<a href="${hashFor({ tab: "works", q: query })}"><span>${academic.materials[0]}</span> (${number(works.length)}) · ${isolate(works[0].items[0].work)}</a>`
      : "");
  el.hidden = false;
}
