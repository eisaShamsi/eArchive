import {
  scanInventory,
  publishedLayouts,
  renderPositions,
} from "./position-coverage.js";
import "./position-coverage.css";
import { regionLabel, renderCoverage } from "./press-coverage.js";
import { outlets, communityURL, pressItems } from "./community.js";
import bundledPress from "./community.json" with { type: "json" };
import access from "./bombay-access.json" with { type: "json" };
import librarySources from "./library_sources.json" with { type: "json" };
import { textParts } from "./local-ocr.js";
import { showActivity } from "./activity.js";
import activityBackup from "./activity.json" with { type: "json" };
import { broadcastGroups, broadcastLink, broadcastMeta } from "./broadcast.js";
import broadcasts from "./broadcasts.json" with { type: "json" };
import collections from "./collections.json" with { type: "json" };
import { specialties } from "./specialties.js";
import { completionLabel, pace } from "./pace.js";
import { providers, countrySources, browseCountry } from "./global.js";
import globalDocs from "./globalDocs.json" with { type: "json" };
import { archives } from "./archives.js";
import { esc, safe } from "./sources.js";
import fallback from "./progress.json" with { type: "json" };
const base =
  "https://raw.githubusercontent.com/eisaShamsi/eArchive/catalogues/";
const fmt = (n) => (Number.isFinite(n) ? n.toLocaleString("en-US") : "—");
const labels = {
  partial: "قيد الفهرسة",
  done: "مكتمل ضمن النطاق",
  subset: "فهرسة جزئية",
  live: "بحث مباشر",
  link: "رابط خارجي",
};
const normalize = (s) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي");
const regions = new Intl.DisplayNames(["ar"], { type: "region" });
function rows(data, world, parts) {
  const bl = data.catalogues.british,
    b = data.catalogues.bombay;
  const list = [];
  function add(name, url, info, meta = {}, kind = "link") {
    const { count, total, updated } = meta;
    if (count != null)
      kind = !total
        ? "subset"
        : count === total
          ? "done"
          : count < total
            ? meta.done
              ? "subset"
              : "partial"
            : "subset";
    list.push({
      scanFinished: meta.done,
      seconds: meta.seconds,
      pages: meta.pages,
      samples: meta.samples,
      incremental: meta.incremental,
      limited: meta.limited,
      region: meta.region,
      name,
      info,
      url,
      count,
      total,
      updated,
      kind,
    });
  }
  for (const [name, url, place, , pattern, engine, country] of archives) {
    const id = url?.split("/").pop();
    if (engine === "international")
      add(
        name,
        url,
        (specialties[collections[id]?.[2]] || "النصوص في المجموعة الرقمية") +
          " · " +
          (country ? regions.of(country) : place),
        {
          ...fallback.collections[id],
          ...data.collections[id],
          region: country,
          seconds:
            data.collections[id]?.seconds ||
            (data.collections[id]?.count === fallback.collections[id]?.count
              ? fallback.collections[id]?.seconds
              : null),
        },
      );
    else if (engine === "blIndex") {
      add(name, url, "فهرس الأرشيف والمخطوطات · بريطانيا", {
        total: bl.total,
        incremental: true,
        samples: bl.samples,
        count: bl.parts.reduce((sum, p) => sum + p.count, 0),
        updated: bl.updated,
      });
      add(
        "المكتبة البريطانية · مختارات الخليج والهند",
        url,
        "مختارات قد تتداخل مع الفهرس المتدرّج",
        data.british,
      );
    } else if (engine === "bombay") {
      add(
        name,
        "https://mahaarchives.org/en/online-services/publications/",
        "إصدارات المديرية المدرجة في القائمة المنشورة",
        {
          count: b.official,
          seconds:
            b.officialSeconds ||
            (b.official === fallback.catalogues.bombay.official
              ? fallback.catalogues.bombay.officialSeconds
              : null),
          updated: b.updated,
        },
      );
      add(
        "بومباي · مواد مرتبطة",
        "https://archive.org/",
        "مواد عن حكومة بومباي في أرشيف الإنترنت",
        {
          count: b.related,
          seconds:
            b.relatedSeconds ||
            (b.related === fallback.catalogues.bombay.related
              ? fallback.catalogues.bombay.relatedSeconds
              : null),
          total:
            b.relatedTotal ||
            (b.related === fallback.catalogues.bombay.related
              ? fallback.catalogues.bombay.relatedTotal
              : null),
          updated: b.updated,
        },
      );
      for (const [key, g] of Object.entries(data.guides))
        add(
          g.title,
          "https://archive.org/details/" + key,
          "بومباي · وحدة العدّ صفحات الدليل",
          {
            count: g.pages,
            seconds: g.seconds,
            pages: true,
            total: g.pages,
            updated: g.updated,
          },
        );
    } else if (engine === "partners") {
      const key = Object.keys(librarySources).find(
        (id) =>
          name === librarySources[id][0] ||
          name.startsWith(librarySources[id][0] + " ·"),
      );
      const details = data.libraries.sources[key] || {};
      const excluded = Number(details.excludedAds);
      add(
        name,
        url,
        "النصوص الرقمية في أرشيف الإنترنت · بحث مباشر وفهرسة تدريجية" +
          (excluded > 0
            ? " · إعلانات خدمات مستبعدة من الفهرس " + fmt(excluded)
            : ""),
        details,
        "live",
      );
    } else if (engine === "agda")
      add(name, url, "الفهرس العام المنشور · بحث حي أيضًا", data.agda);
    else
      add(
        name,
        url,
        place + (engine === "partners" ? " · عبر أرشيف الإنترنت" : ""),
        {},
        engine ? "live" : "link",
      );
  }
  const grouped = new Map();
  for (const a of data.press?.items || bundledPress.items) {
    if (!grouped.has(a.source)) grouped.set(a.source, []);
    grouped.get(a.source).push(a);
  }
  for (const [id, items] of grouped) {
    const check = data.press?.sources?.[id];
    const o = outlets[id];
    if (!o) continue;
    add(
      "أخبار المجتمع · " + o.publisher,
      new URL(communityURL(id), location.href).href,
      regions.of(o.country) +
        " · أخبار منتقاة من " +
        (o.digital
          ? "مصدر إخباري محلي"
          : o.type === "magazine"
            ? "مجلة"
            : "صحيفة") +
        (check
          ? check.ok
            ? " · قُرئت خلاصة الناشر"
            : " · تعذّر التحديث الأخير"
          : o.feed || o.section
            ? " · تحديث دوري"
            : ""),
      {
        count: items.length,
        region: o.country,
        updated: check?.lastSuccess?.slice(0, 10) || bundledPress.updated,
      },
    );
  }
  const feed = data.broadcasts || broadcasts;
  for (const [id, g] of broadcastGroups) {
    add(g.name, new URL(broadcastLink(id), location.href).href, g.info, {
      count: feed.counts[id],
      updated: feed.updated,
    });
  }
  for (const [id, meta] of Object.entries(data.globalDocs)) {
    const [name, url, info] = providers[id.slice(0, 2)] || [];
    if (!name) continue;
    if (id.length === 2)
      add(
        name,
        url,
        info +
          (id === "wh" ? " · دون تكرار المواقع المشتركة" : " · مجموع الدول"),
        {
          ...meta,
          total: meta.total ?? meta.count,
        },
      );
    else if (countrySources.has(id))
      add(
        countrySources.get(id).name,
        new URL(browseCountry(id), location.href).href,
        info,
        meta,
      );
  }
  for (const [code, , name, url, id] of world) {
    const count = data.holdings.repositories[id];
    add(
      name,
      safe(url) || "https://www.wikidata.org/wiki/" + id,
      regions.of(code) +
        (count ? " · روابط مقتنيات من ويكي بيانات" : " · دليل المؤسسات"),
      {
        region: code,
        ...(count ? { count, updated: data.holdings.updated } : {}),
      },
    );
  }
  const coverage = parts.map((p) => ({
    ...p,
    volumes: p.volumes.filter(Boolean),
  }));
  const textSources = new Set(
    coverage.flatMap((p) => p.volumes.map(([id]) => id)),
  );
  for (const [key, label, url, unit] of [
    ...[...textSources]
      .filter(
        (id) =>
          Object.hasOwn(collections, id) ||
          Object.hasOwn(librarySources, id) ||
          outlets[id]?.archiveText,
      )
      .map((id) => [
        id,
        (outlets[id]?.publisher || (collections[id] || librarySources[id])[0]) +
          " · نصوص المجلدات",
        outlets[id]?.url || "https://archive.org/details/" + id,
        "صفحة مصوّرة",
      ]),
    [
      "bombay",
      "بومباي · نصوص المجلدات الإضافية",
      "https://archive.org/",
      "صفحة مصوّرة",
    ],
    [
      "frUS",
      "الوثائق الدبلوماسية الأمريكية · النصوص الكاملة",
      "https://history.state.gov/historicaldocuments/ebooks",
      "وثيقة",
    ],
  ]) {
    const parts = coverage.filter((p) => p.volumes.some(([id]) => id === key));
    const volumes = parts
      .flatMap((p) => p.volumes)
      .filter(([id]) => id === key);
    if (key === "bombay" && Array.isArray(b.relatedIds)) {
      const pages = new Map(volumes.map(([, id, , , n]) => [id, n]));
      for (const [id, guide] of Object.entries(data.guides))
        pages.set(id, guide.pages);
      const ids = new Set(b.relatedIds);
      const indexed = [...ids].filter((id) => pages.has(id));
      const limited = Object.entries(access.restricted).filter(
        ([id]) => ids.has(id) && !pages.has(id),
      );
      add(
        "بومباي · النصوص داخل المجلدات والأدلة",
        url,
        fmt(indexed.reduce((sum, id) => sum + pages.get(id), 0)) +
          " صفحة أو وحدة نصية معالجة · تُحسب كل نسخة مرة واحدة. تشمل التغطية تسميات جزئية للخرائط والمخططات، وقد تخلو بعض الصفحات من كلمات قابلة للبحث.",
        {
          limited,
          count: indexed.length,
          total: ids.size,
          updated: [
            parts.at(-1)?.updated,
            ...Object.values(data.guides).map((g) => g.updated),
          ]
            .filter(Boolean)
            .sort()
            .at(-1),
        },
      );
    } else if (volumes.length)
      add(
        label,
        url,
        fmt(volumes.reduce((sum, v) => sum + v[4], 0)) +
          " " +
          unit +
          " · وحدة العدّ مجلد متاح بالنص",
        { count: volumes.length, updated: parts.at(-1).updated },
      );
  }
  add(
    "Constitute · النصوص الدستورية",
    "https://www.constituteproject.org/constitutions",
    fmt(data.law.sections) + " فقرة · وحدة العدّ نسخة دستورية بالإنجليزية",
    {
      count: data.law.count ?? data.law.parts[0].volumes.length,
      total: data.law.total,
      updated: data.law.updated,
    },
  );
  const order = ["partial", "done", "subset", "live", "link"];
  return list.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
function line(r) {
  // Keep country names separate from translated status text and publisher names.
  const info = r.region
    ? r.info
        .split(" · ")
        .map((part) =>
          part === regions.of(r.region) ? regionLabel(r.region) : esc(part),
        )
        .join("<span> · </span>")
    : esc(r.info);
  const percent =
    r.total > 0 && r.count <= r.total ? (100 * r.count) / r.total : null;
  const href = safe(r.url);
  const { speed, eta } = pace(r);
  const limits = r.limited?.length
    ? `<details class="limitedCopies"><summary>نسخ مقيّدة الوصول · ${r.limited.length}</summary>
  <small>قيّد المصدر الوصول إلى النص عند التحقق في <bdi>${esc(access.checked)}</bdi>. تظل بيانات السجلات متاحة.</small>
  <ul>${r.limited.map(([key, title]) => `<li><a target="_blank" rel="noopener noreferrer" href="https://archive.org/details/${encodeURIComponent(key)}"><bdi>${esc(title)}</bdi></a></li>`).join("")}</ul></details>`
    : "";
  return `<tr><th scope="row">${href ? '<a rel="noopener noreferrer" target="_blank" href="' + esc(href) + '"><bdi>' + esc(r.name) + "</bdi></a>" : esc(r.name)}<small>${info}</small>${limits}</th>
 <td data-key="الحالة"><span class="state ${r.kind}">${labels[r.kind]}</span></td>
 <td data-key="الإجمالي">${fmt(r.total)}</td><td data-key="المفهرس">${fmt(r.count)}</td>
 <td data-key="الإنجاز">${percent === null ? "—" : '<span dir="ltr">' + esc(completionLabel(percent)) + '</span><progress aria-label="نسبة الإنجاز" max="100" value="' + percent + '"></progress>'}</td>
 <td data-key="سرعة الفهرسة"><bdi data-ui-text>${esc(speed)}</bdi>${r.incremental && r.kind !== "done" ? "<small>الهدف اليومي 1,000,000 سجل</small>" : ""}</td>
 <td data-key="الاكتمال المتوقع"><bdi data-ui-text>${esc(eta)}</bdi></td>
 <td data-key="آخر تحديث"><bdi>${esc(r.updated || "—")}</bdi></td></tr>`;
}
export function setupIndexing() {
  const panel = document.querySelector("#indexing");
  panel.innerHTML = `<div class="row"><h2>حالة الفهرسة</h2><button data-page="الرئيسة">العودة للرئيسة</button></div>
 <p>تقيس النسبة السجلات المفهرسة من النطاق المبيّن لكل مصدر. تشير الشرطة (—) إلى بيانات غير متاحة أو مقياس لا ينطبق على البحث المباشر. التاريخ يخص آخر تحديث للفهرس. قد تظهر المؤسسة ضمن أكثر من مجموعة.</p>
 <details class="paceHelp"><summary>كيف تُحسب السرعة وموعد الاكتمال؟</summary><p>لفهرس المكتبة البريطانية نحسب صافي السجلات المضافة خلال آخر 24 ساعة حسب الدفعات المنشورة. لا نحتسب إعادة نشر العدد نفسه زيادةً. التاريخ تقريبي بتوقيت الإمارات. يتوقف التقدير بعد يوم دون قياس جديد. لبقية الفهارس تظهر سرعة معالجة آخر دفعة مقاسة بالثانية أو الدقيقة. يشمل الاكتمال النطاق الموضّح فقط. لا نُقدّر موعدًا عند غياب الإجمالي أو عدم وجود فهرسة متدرّجة. قد تتكرر السجلات بين إجمالي المصدر ومجموعات الدول.</p></details>
 <section id="activity" aria-live="polite">جارٍ جلب حصيلة الفهرسة…</section>
 <section id="positionCoverage" aria-labelledby="positionTitle">
 <h3 id="positionTitle">النصوص وتأشير الكلمات في أرشيف الإنترنت</h3>
 <div id="boxCounts" role="status">جارٍ مطابقة فهرس النصوص مع فهرس الإحداثيات…</div>
 <details class="paceHelp"><summary>كيف تُحسب التغطية؟</summary>
 <p>نحسب كل مادة مصوّرة عامة مرة واحدة بمعرّفها عند فهرسة كلمات من صفحاتها. قد تشمل صورها صفحات بلا نص أو بها أخطاء في القراءة الآلية. تكفي إحداثيات كلمة واحدة لاحتساب الصورة، وصورة واحدة لاحتساب المادة.</p>
 <p>تقتصر المقارنة على الإحداثيات المحفوظة للنسخة نفسها. نستبعد بطاقات الوصف، وملفات الناشرين المستقلة، والمصادر الأخرى، وما يُستخرج عند فتح القارئ. لا تزيد فهرسة النصوص والمواضع حصيلة السجلات الجديدة. <a href="./research.html">البحث في النصوص</a></p></details>
 </section>
 <div id="metrics"></div>
 <details id="pressCoverage" class="paceHelp"><summary>تغطية أخبار المجتمع</summary><div></div></details>
 <div class="indexTools"><label>اسم المصدر أو البلد<input type="search" id="indexQuery" placeholder="المكتبة البريطانية، بومباي، الهند…"></label>
 <label>حالة المصدر<select id="indexMode"><option value="">كل الحالات</option>${Object.entries(
   labels,
 )
   .map(([k, v]) => '<option value="' + k + '">' + v + "</option>")
   .join("")}</select></label>
 <button id="reloadIndex" class="primaryAction">تحديث الحالة</button></div>
 <div class="row"><span id="freshness" role="status"></span><a href="https://github.com/eisaShamsi/eArchive/actions" rel="noopener noreferrer" target="_blank">سجل التحديثات ↗</a></div>
 <table><caption id="indexCount"></caption><thead><tr><th>الأرشيف والنطاق</th><th>الحالة</th><th>إجمالي السجلات</th><th>المفهرس</th><th>الإنجاز</th><th>سرعة الفهرسة</th><th>الاكتمال المتوقع</th><th>آخر تحديث</th></tr></thead><tbody></tbody></table><button id="indexMore">عرض المزيد</button>`;
  const $ = (s) => panel.querySelector(s);
  let list = [],
    limit = 40,
    world = [],
    timer;
  function draw() {
    const q = normalize($("#indexQuery").value.trim()),
      mode = $("#indexMode").value;
    const filtered = list.filter(
      (r) =>
        (!mode || mode === r.kind) &&
        normalize(r.name + " " + r.info).includes(q),
    );
    $("tbody").innerHTML = filtered.slice(0, limit).map(line).join("");
    $("#indexCount").textContent = filtered.length
      ? "عرض " +
        fmt(Math.min(limit, filtered.length)) +
        " من " +
        fmt(filtered.length) +
        " مصدرًا ومجموعة"
      : "لا توجد مصادر مطابقة";
    $("#indexMore").hidden = filtered.length <= limit;
  }
  function display(data) {
    const parts = textParts(data.text.parts);
    list = rows(data, world, parts);
    renderCoverage(
      $("#pressCoverage"),
      data.press || bundledPress,
      { ...data.libraries.sources, ...data.collections },
      parts,
    );
    const cards = [
      ["المصادر والمجموعات", list.length],
      ["لها سجلات مفهرسة", list.filter((r) => r.count != null).length],
      ["بحث مباشر فقط", list.filter((r) => r.kind === "live").length],
      ["روابط خارجية", list.filter((r) => r.kind === "link").length],
    ];
    $("#metrics").innerHTML = cards
      .map(([title, n]) => "<div><b>" + fmt(n) + "</b>" + title + "</div>")
      .join("");
    draw();
  }
  async function positionCoverage() {
    for (const url of [
      base.replace("/catalogues/", "/layout-index/") + "positions.json",
      "./indices/pilot/locations.json",
    ]) {
      try {
        const r = await fetch(url, {
          credentials: "omit",
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) continue;
        return {
          layouts: publishedLayouts(await r.json()),
          sample: url.startsWith("."),
        };
      } catch {}
    }
    return {};
  }
  async function refresh() {
    if ($("#reloadIndex").disabled) return;
    $("#reloadIndex").disabled = true;
    $("#freshness").textContent = "جارٍ التحقق من آخر تحديث…";
    let failed = 0,
      scans;
    const press = pressItems();
    const activity = Promise.all([
      showActivity($("#activity"), activityBackup),
      positionCoverage(),
    ]);
    try {
      if (!world.length)
        try {
          world = (await import("./world.json", { with: { type: "json" } }))
            .default;
        } catch {
          failed++;
        }
      display({ ...fallback, globalDocs });
      const data = { ...fallback, globalDocs };
      await Promise.all(
        Object.keys(data).map(async (key) => {
          try {
            const r = await fetch(
              (key === "libraries"
                ? base.replace("/catalogues/", "/library-index/")
                : key === "text"
                  ? base.replace("/catalogues/", "/text-index/")
                  : key === "globalDocs" || key === "law"
                    ? base.replace("/catalogues/", "/country-index/")
                    : base) +
                (key === "collections" ? "collections/" : "") +
                key +
                ".json",
              {
                cache: "no-store",
                credentials: "omit",
                signal: AbortSignal.timeout(10000),
              },
            );
            if (!r.ok) throw Error();
            const updated = await r.json();
            if (
              !Object.keys(fallback[key] || globalDocs).every((k) =>
                Object.hasOwn(updated, k),
              )
            )
              throw Error();
            if (key === "collections") {
              for (const [id, meta] of Object.entries(fallback.collections)) {
                if (meta.updated > updated[id].updated) updated[id] = meta;
              }
            }
            if (key === "text") scans = scanInventory(textParts(updated.parts));
            data[key] = updated;
          } catch {
            failed++;
          }
        }),
      );
      const [, { layouts, sample }] = await activity;
      if (!layouts || sample) failed++;
      renderPositions($("#boxCounts"), scans, layouts, sample);
      display({
        ...data,
        press: await press,
        broadcasts: await broadcastMeta(),
      });
      $("#freshness").textContent = failed
        ? "تعذّر تحديث بعض البيانات. تظهر آخر نسخة مرفقة عند توفرها."
        : "آخر تحقق " +
          new Date().toLocaleTimeString("ar-AE") +
          " · تتحدّث الحالة كل خمس دقائق";
    } finally {
      $("#reloadIndex").disabled = false;
    }
  }
  $("#indexMore").onclick = () => {
    limit += 40;
    draw();
  };
  $("#indexQuery").oninput = $("#indexMode").onchange = () => {
    limit = 40;
    draw();
  };
  $("#reloadIndex").onclick = refresh;
  function route() {
    clearInterval(timer);
    if (location.hash === "#indexing") {
      window.scrollTo(0, 0);
      refresh();
      timer = setInterval(refresh, 300000);
    }
  }
  window.addEventListener("hashchange", route);
  route();
}
