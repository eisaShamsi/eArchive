import { comparisonPanel } from "./comparison-panel.js";
import { ui } from "./ui-language.js";
import { buildLabel } from "./build-info.js";
import { alerts, assessments, assessment } from "./cross-review.js";

// Build a portable, script-free document from the data, not the visible cards.
// Use textContent for all record data, even when a provider sends markup.
export function comparisonReport(state) {
  const { stats, choices, query, claim, terms } = state;
  const review = assessment(stats, choices);
  const doc = document.implementation.createHTMLDocument(
    ui("تقرير التحقّق المتقاطع"),
  );
  doc.documentElement.lang = document.documentElement.lang;
  doc.documentElement.dir = document.documentElement.dir;
  function add(parent, tag, text) {
    const child = doc.createElement(tag);
    if (text != null) child.textContent = text;
    parent.append(child);
    return child;
  }
  const { head, body } = doc;
  add(head, "meta").setAttribute("charset", "utf-8");
  const vp = add(head, "meta");
  vp.name = "viewport";
  vp.content = "width=device-width, initial-scale=1";
  const csp = add(head, "meta");
  csp.httpEquiv = "Content-Security-Policy";
  csp.content =
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
  add(
    head,
    "style",
    `
    body { margin:2em auto; padding:0 5%; max-width:52em; font:17px/1.65 system-ui,sans-serif; color:#163e35; overflow-wrap:anywhere }
    header {border-bottom:4px solid #dda64d} h1,h2,p {margin:.4em 0} h2 {font-size:1.15em}
    section {border-top:1px solid #97ada5;margin-top:1em;padding-top:.6em;break-inside:avoid}
    ul {padding-inline-start:1.25em} a {color:#145e51} aside {color:#8f390e}
    blockquote {margin:.5em 0; padding-inline-start:.8em; border-inline-start:3px solid #dda64d}
    .ccProvenance h2 span {display:block;font-size:1rem;font-weight:400}
    .ccProvenance ul {break-inside:avoid}
    .ccAnalysis {border-block:2px solid #ddb467;margin:1.1rem 0;padding-bottom:.8rem}
    .ccAnalysis span,.ccAnalysis bdi,.ccNumbers a,.ccTimeline small {margin-inline-end:.55rem}
    .ccAnalysis h3 {margin:1rem 0 .4rem}
    .ccTimeline li {padding:.35rem 0}
    .ccTimeline small {display:block}
    .ccPassage {break-inside:avoid;padding:.45rem .8rem;border:1px solid #d2dfd7;border-radius:8px;margin:.4rem 0}
    .ccFinding,.ccFold {break-inside:avoid}
    .ccAnalysis a::after {content:"  (" attr(href) ")";font-size:.78em}
    .ccAnalysis .ccTimeline a::after,.ccAnalysis .ccConnections a::after,.ccAnalysis .ccNumbers a::after {content:""}
    .evidenceConflict {color:#9a3524}
    @media print {body{margin:0;font-size:11pt} a{color:inherit}}
  `,
  );
  const line = (root, label, value) => {
    const row = add(root, "div");
    add(row, "b", ui(label) + " · ");
    add(row, "bdi", value);
  };
  const sourceLink = (parent, url) => {
    const a = add(parent, "a", url);
    a.href = url;
    a.dir = "ltr";
    a.rel = "noopener noreferrer";
    a.referrerPolicy = "no-referrer";
  };
  const header = add(body, "header");
  add(header, "b", "أرشيف عيسى  |  eArchive");
  add(header, "h1", doc.title);
  add(header, "small", ui(buildLabel()) + " · " + new Date().toISOString());
  if (query) line(body, "مجال البحث", query);
  line(body, "العبارة المقارَنة", terms[0] || claim);
  if (terms.length > 1) {
    line(body, "تسميات الشواهد", terms.join(" · "));
    const { basis, linkedTerms } = stats.history;
    if (basis)
      line(
        body,
        basis === "manual"
          ? "تسميات ربطها الباحث"
          : "تسميات مرتبطة بمعرّف أو مرجع موثّق",
        linkedTerms.join(" · "),
      );
    else add(body, "p", ui("تُفحص كل تسمية على حدة"));
  }
  if (state.subject?.ambiguous)
    add(
      body,
      "p",
      ui(
        "لن تُجمع التسميات الملتبسة تلقائيًا. يمكنك ربط الأسماء التي تحققت منها في حقل المقارنة.",
      ),
    );
  if (stats.unlinked) line(body, "مواد بلا رابط مرجعي صالح", stats.unlinked);
  if (stats.unattributed)
    line(body, "سجلات مدمجة تعذّر إسناد مقتطفاتها", stats.unattributed);
  if (!stats.excerpts)
    add(
      body,
      "p",
      ui(
        "لا تتوفر مقتطفات قابلة للمقارنة. قد تفيدك بيانات الفهرس في الوصول إلى الأصل.",
      ),
    );
  add(body, "p", ui("يشمل التقرير كل الشواهد المتاحة وقت التنزيل."));
  if (state.extra)
    add(body, "p", ui("تشمل المقارنة سجلات من خارج مرشّحات البحث."));
  if (state.loading || state.partial || state.failed || state.extra?.partial)
    add(body, "aside", ui("تغطية جزئية"));
  for (const [label, value] of [
    ["مراجع متميزة", stats.items.length],
    ["مصادر مختلفة", stats.sources],
    ["تكرارات مستبعدة", stats.duplicates],
    ["مقتطفات مطابقة", stats.excerpts],
    ["تمت مراجعتها", review.reviewed],
    ["مراجع مؤيدة", review.supporting],
    ["غير حاسم", review.unclear],
    ["جهات مؤيدة", review.yes],
    ["جهات معارضة", review.no],
    [
      "تغطية الشواهد",
      review.coverage === null
        ? ui("تحتاج إلى مراجعة")
        : review.coverage + " / 5",
    ],
    [
      "قوة الإسناد بعد المراجعة",
      review.support === null
        ? ui(review.blocked ? "تحتاج إلى مراجعة" : "بانتظار شاهد مؤيد")
        : review.support + " / 5",
    ],
  ])
    line(body, label, value);
  if (review.conflict) add(body, "aside", ui("توجد شواهد متعارضة"));
  add(
    body,
    "p",
    ui(
      "نقطة لكل جهة حتى أربع، ونقطة لورود العبارة في مقتطف. ليست نسبة لصحة المعلومة.",
    ),
  );
  add(
    body,
    "p",
    ui(
      "بعد المراجعة تُمنح نقطة لكل جهة مؤيدة حتى ثلاث، ونقطة لمقتطف مؤيد، ونقطة لثلاثة مراجع مؤيدة من جهتين على الأقل.",
    ),
  );
  if (review.credit.count < review.supporting)
    line(body, "بعد تجميع المراجع المترابطة", review.credit.count);
  if (review.disagreements)
    add(body, "aside", ui("تعارض في المقتطفات يستدعي المراجعة"));
  add(
    body,
    "p",
    ui(
      "يُحتسب لكل مجموعة مترابطة رصيد واحد فقط. يتوقف التقييم عند تعارض قيم الحدث نفسه حتى استبعاد الشواهد غير الحاسمة من المقارنة.",
    ),
  );
  comparisonPanel(body, state, true);
  stats.items.forEach((item, i) => {
    const section = add(body, "section");
    const h = add(section, "h2", i + 1 + " · ");
    add(h, "bdi", item.title);
    const attr = stats.history.origins.labels.get(item.id);
    add(
      section,
      "p",
      [
        item.source,
        attr?.role !== "creator" && item.author,
        item.year,
        item.reference,
      ]
        .filter(Boolean)
        .join(" · "),
    ).dir = "auto";
    if (attr)
      line(
        section,
        attr.role === "creator" ? "المؤلف أو الجهة المنشئة" : "الناشر",
        attr.name,
      );
    else add(section, "small", ui("المنشأ غير محدّد"));
    if (stats.history.origins.shared.has(item.id))
      add(section, "p", ui("تكرار في اسم المؤلف أو الناشر"));
    if (item.expanded) add(section, "small", ui("شواهد من فهرس الصفحات"));
    line(section, item.label, item.term);
    if (item.indexOnly)
      add(
        section,
        "small",
        ui("موضع مفهرس فقط. راجع ترتيب الكلمات في صورة الصفحة."),
      );
    else if (item.text !== item.title)
      add(
        section,
        item.weight === 3 ? "blockquote" : "p",
        item.sentence || item.text,
      ).dir = "auto";
    sourceLink(section, item.url);
    if (item.warning) {
      const warning = add(section, "aside", ui(alerts[item.warning.kind]));
      if (item.warning.sentence && item.warning.sentence !== item.sentence)
        add(warning, "p", item.warning.sentence).dir = "auto";
      if (item.warning.url !== item.url) sourceLink(warning, item.warning.url);
    }
    if (item.mismatch)
      add(section, "aside", ui("راجِع اختلاف السنوات في بيانات المرجع نفسه"));
    line(
      section,
      "مراجعتك للشواهد",
      ui(assessments[choices.get(item.id) || ""]),
    );
    if (item.copies.length) {
      line(section, "تكرارات مستبعدة", item.copies.length);
      const list = add(section, "ul");
      for (const copy of item.copies) {
        const li = add(list, "li");
        add(
          li,
          "bdi",
          [copy.source, copy.title, copy.year].filter(Boolean).join(" · ") +
            " ",
        );
        sourceLink(li, copy.url);
      }
    }
  });
  if (stats.items.some((i) => /https:\/\/(www\.)?qdl\.qa\//.test(i.url))) {
    const section = add(
      body,
      "section",
      "British Library, India Office Records via Qatar Digital Library. Contains public sector information licensed under the Open Government Licence v2.0. ",
    );
    section.dir = "ltr";
    sourceLink(
      section,
      "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/2/",
    );
  }
  if (stats.items.some((i) => /https:\/\/(www\.)?agda\.ae\//.test(i.url)))
    add(
      body,
      "small",
      "© الأرشيف والمكتبة الوطنية لدولة الإمارات العربية المتحدة، عبر الأرشيف الرقمي للخليج العربي.",
    );
  return "<!doctype html>\n" + doc.documentElement.outerHTML;
}

export function saveComparison(state) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([comparisonReport(state)], { type: "text/html;charset=utf-8" }),
  );
  a.download =
    "eArchive-cross-check-" + new Date().toISOString().slice(0, 10) + ".html";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
