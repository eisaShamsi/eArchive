import { outlets } from "./community.js";
import { esc } from "./sources.js";
import globalDocs from "./globalDocs.json" with { type: "json" };

// Same country set as the UN General Debate index, including both observers.
const reference = Object.keys(globalDocs)
  .filter((k) => /^un[A-Z]{2}$/.test(k))
  .map((k) => k.slice(2));
const regions = new Intl.DisplayNames(["ar"], { type: "region" });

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

export function renderCoverage(panel, press) {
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
    (onlyNews.length
      ? "<p>تغطية بنشرات أو مصادر إخبارية أخرى فقط (" +
        onlyNews.length +
        ") · " +
        esc(
          onlyNews
            .map((code) => regions.of(code))
            .sort((a, b) => a.localeCompare(b, "ar"))
            .join("، "),
        ) +
        "</p>"
      : "") +
    (missing.length
      ? "<p>بانتظار أول مادة محلية (" +
        missing.length +
        ") · " +
        esc(
          missing
            .map((c) => regions.of(c))
            .sort((a, b) => a.localeCompare(b, "ar"))
            .join("، "),
        ) +
        "</p>"
      : "") +
    "<ul>" +
    ordered
      .map((code) => {
        const c = countries.get(code);
        const params = new URLSearchParams({
          scope: "community",
          countries: code,
          q: "أخبار المجتمع",
        });
        return (
          '<li><a href="./search.html?' +
          esc(params.toString()) +
          '">' +
          esc(regions.of(code)) +
          " (" +
          c.count +
          ")</a><small>صحف " +
          c.newspaper.size +
          " · مجلات " +
          c.magazine.size +
          (c.digital.size ? " · مصادر أخرى " + c.digital.size : "") +
          " · صفحات تاريخية " +
          c.pages +
          "</small></li>"
        );
      })
      .join("") +
    "</ul>";
}
