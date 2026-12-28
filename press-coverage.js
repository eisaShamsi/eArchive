import librarySources from "./library_sources.json" with { type: "json" };
import collections from "./collections.json" with { type: "json" };
import { outlets } from "./community.js";
import { esc } from "./sources.js";
import globalDocs from "./globalDocs.json" with { type: "json" };

// Same country set as the UN General Debate index, including both observers.
const reference = Object.keys(globalDocs)
  .filter((k) => /^un[A-Z]{2}$/.test(k))
  .map((k) => k.slice(2));
const regions = new Intl.DisplayNames(["ar"], { type: "region" });

export function regionLabel(code) {
  return `<span data-region="${esc(code)}">${esc(regions.of(code))}</span>`;
}
function regionList(codes) {
  return [...codes]
    .sort((a, b) => regions.of(a).localeCompare(regions.of(b), "ar"))
    .map(regionLabel)
    .join("، ");
}

export function coverage(items) {
  const countries = new Map();
  const urls = new Set();
  for (const a of items) {
    const o = outlets[a.source];
    if (!o || !a.url || urls.has(a.url)) continue;
    urls.add(a.url);
    if (!countries.has(o.country))
      countries.set(o.country, {
        newspaper: new Set(),
        magazine: new Set(),
        digital: new Set(),
        count: 0,
        pages: 0,
      });
    const country = countries.get(o.country);
    country[o.digital ? "digital" : o.type].add(a.source);
    country.count++;
    if (a.issue && a.page) country.pages++;
  }
  const missing = reference.filter((code) => !countries.has(code));
  return {
    countries,
    missing,
    total: reference.length,
    covered: reference.length - missing.length,
  };
}

// A catalogue row can describe a whole volume. Keep it separate from
// OCR-supported files and from the editorial selection of clippings.
export function pressInventory(stats, parts) {
  const byCountry = new Map();
  const get = (code) => {
    if (!byCountry.has(code)) byCountry.set(code, { records: 0, texts: 0 });
    return byCountry.get(code);
  };
  const press = new Map();
  for (const [source, [, country, kind]] of Object.entries({
    ...librarySources,
    ...collections,
  })) {
    if (!["newspaper", "magazine"].includes(kind)) continue;
    press.set(source, country);
    get(country).records += stats[source]?.count || 0;
  }
  const seen = new Set();
  for (const part of parts) {
    for (const row of part.volumes) {
      if (!row) continue;
      const [source, id, , , pages] = row;
      const outlet = outlets[source];
      // An international newspaper archive has no country of publication.
      // Count its files only in the overall inventory.
      const country =
        press.get(source) ??
        (outlet?.archiveText === true ? outlet.country : undefined);
      if (country == null || !pages || seen.has(id)) continue;
      seen.add(id);
      const totals = get(country);
      // Standalone editions are absent from the collection manifests.
      if (!press.has(source)) totals.records++;
      totals.texts++;
    }
  }
  return byCountry;
}

export function renderCoverage(panel, press, stats = {}, parts = []) {
  const inventory = pressInventory(stats, parts);
  const withText = reference.filter((id) => inventory.get(id)?.texts).length;
  const fmt = (n) => n.toLocaleString("en-US");
  let records = 0,
    texts = 0;
  for (const item of inventory.values()) {
    records += item.records;
    texts += item.texts;
  }
  const { countries, missing, total, covered } = coverage(press.items);
  const ordered = [...countries.keys()].sort((a, b) =>
    regions.of(a).localeCompare(regions.of(b), "ar"),
  );
  const sum = (fn) => [...countries.values()].reduce((n, c) => n + fn(c), 0);
  const more = countries.size - covered;
  const onlyNews = reference.filter((code) => {
    const c = countries.get(code);
    return c && !c.newspaper.size && !c.magazine.size;
  });
  panel.querySelector("summary").textContent =
    "أخبار المجتمع · " +
    covered +
    " من " +
    total +
    " دولة" +
    (more ? " و" + more + " من الأقاليم والمناطق الأخرى" : "");
  panel.querySelector("div").innerHTML =
    "<p>يُحسب البلد عند توفر مادة محلية قابلة للبحث من صحيفة أو مجلة أو مصدر إخباري محلي. تشمل القائمة الدول الأعضاء في الأمم المتحدة وفلسطين والفاتيكان، وتُعرض المناطق الأخرى على حدة في الحصيلة. يشمل المجموع عناوين الأخبار وصفحات مختارة من الأعداد التاريخية. لا يُحتسب رابط الصحيفة وحده.</p>" +
    "<p>الصحف " +
    sum((c) => c.newspaper.size) +
    " · المجلات " +
    sum((c) => c.magazine.size) +
    " · مصادر إخبارية أخرى " +
    sum((c) => c.digital.size) +
    " · المواد " +
    sum((c) => c.count) +
    " · منها صفحات تاريخية " +
    sum((c) => c.pages) +
    "</p>" +
    "<p>الأعداد والمجلدات الصحفية والنشرات · " +
    fmt(records) +
    " سجلًا بحسب فهرس كل مصدر، وقد يتكرر العدد في أكثر من مصدر · " +
    fmt(texts) +
    " ملفًا بنص قابل للبحث. تتوفر نصوص من " +
    withText +
    " من " +
    total +
    " دولة. قد يضم السجل أكثر من عدد، وقد تخلو بعض الصفحات من نص مقروء. ابحث بالاسم أو العبارة داخل أخبار المجتمع للعثور على الصفحات المطابقة.</p>" +
    (onlyNews.length
      ? "<p>تغطية بنشرات أو مصادر إخبارية أخرى فقط (" +
        onlyNews.length +
        ") · " +
        regionList(onlyNews) +
        "</p>"
      : "") +
    (missing.length
      ? "<p>بانتظار أول مادة محلية (" +
        missing.length +
        ") · " +
        regionList(missing) +
        "</p>"
      : "") +
    "<ul>" +
    ordered
      .map((code) => {
        const c = countries.get(code);
        const stock = inventory.get(code);
        const params = new URLSearchParams({
          scope: "community",
          countries: code,
          q: "أخبار المجتمع",
        });
        return (
          '<li><a href="./search.html?' +
          esc(params.toString()) +
          '">' +
          regionLabel(code) +
          " (" +
          c.count +
          ")</a><small>صحف " +
          c.newspaper.size +
          " · مجلات " +
          c.magazine.size +
          (c.digital.size ? " · مصادر أخرى " + c.digital.size : "") +
          " · صفحات تاريخية " +
          c.pages +
          "</small><small>" +
          (stock?.records
            ? "سجلات الأعداد والمجلدات " +
              fmt(stock.records) +
              " · ملفات بنص " +
              fmt(stock.texts)
            : "لم تُفهرس أعداد كاملة بعد") +
          "</small></li>"
        );
      })
      .join("") +
    "</ul>";
}
