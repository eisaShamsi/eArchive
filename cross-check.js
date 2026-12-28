import { comparisonSubject } from "./comparison-subject.js";
import { historicalLinks } from "./historical-links.js";
import { historicalComparison } from "./historical-comparison.js";
import { comparisonPanel } from "./comparison-panel.js";
import { evidenceFor } from "./cross-evidence.js";
import {
  assessContexts,
  assessment,
  assessments,
  alerts,
} from "./cross-review.js";
import { saveComparison } from "./cross-report.js";
const sessions = new WeakMap();

const levels = [
  "لا توجد شواهد مطابقة",
  "مصدر واحد",
  "مصدران",
  "ثلاثة مصادر",
  "أربعة مصادر أو أكثر",
];
function el(tag, text, style) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = String(text);
  if (style) node.className = style;
  return node;
}
function original(tag, text) {
  const node = el(tag, text);
  node.dir = "auto";
  node.translate = false;
  return node;
}
function link(url, label) {
  const a = el("a", label);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
function count(label, n) {
  const span = el("span");
  span.append(el("span", label), " ", el("bdi", n));
  return span;
}
function button(text, onClick, style) {
  const control = el("button", text, style);
  control.type = "button";
  control.onclick = onClick;
  return control;
}
function resetExpansion(state) {
  state.request?.abort();
  state.request = null;
  state.extra = null;
  state.failed = false;
}
function activeTerms(state) {
  return state.subject.terms;
}
async function expandPages(state) {
  if (state.extra || state.request) {
    resetExpansion(state);
    paint(state);
    return;
  }
  const request = (state.request = new AbortController());
  state.failed = false;
  paintBody(state);
  try {
    const { pageWitnesses } = await import("./cross-pages.js");
    request.signal.throwIfAborted();
    const extra = await pageWitnesses(
      activeTerms(state),
      state.providers,
      request.signal,
      state.claim ? undefined : state.groups,
    );
    if (state.request === request) state.extra = extra;
  } catch {
    if (!request.signal.aborted) state.failed = true;
  } finally {
    if (state.request === request) {
      state.request = null;
      paint(state);
    }
  }
}
function createSession(host, query) {
  const details = el("details", null, "crossCheck");
  const header = el("summary");
  const form = el("form");
  const label = el("label", "قارن عبارة محددة داخل النتائج المحمّلة");
  const input = el("input");
  input.type = "search";
  input.dir = "auto";
  input.maxLength = 240;
  input.autocomplete = "off";
  input.placeholder = "اكتب المعلومة المراد التحقق منها";
  label.append(input);
  const clear = el("button", "العودة إلى موضوع البحث");
  clear.type = "button";
  form.append(label, el("button", "قارن الشواهد"), clear);
  const body = el("div");
  details.append(
    header,
    el(
      "p",
      "كل درجة تمثل جهة مختلفة بعد جمع النسخ المتكررة. قد تنقل جهات مختلفة عن أصل واحد. المقياس يصف تنوع الشواهد ولا يثبت صحة المعلومة.",
    ),
    form,
    el(
      "small",
      "افصل تسميات الموضوع نفسه بعلامة | لمقارنة روايات بلغات مختلفة.",
    ),
    body,
  );
  host.replaceChildren(details);
  const session = {
    query,
    header,
    details,
    body,
    clear,
    group: 0,
    filter: "all",
    claim: "",
    choices: new Map(),
    reviewedText: new Map(),
    limit: 6,
  };
  if (new URLSearchParams(location.search).get("check") === "1")
    details.open = true;
  const apply = (phrase, group = session.group) => {
    if (phrase !== session.claim || group !== session.group) {
      resetExpansion(session);
      session.filter = "all";
      session.showComparison = undefined;
      session.group = group;
      session.separate = false;
      session.claim = phrase;
      session.limit = 6;
      session.choices.clear();
      session.reviewedText.clear();
    }
    paint(session);
  };
  session.selectGroup = (idx) => {
    input.value = "";
    apply("", idx);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    apply(input.value.trim());
  };
  clear.onclick = () => {
    input.value = "";
    apply("");
  };
  details.ontoggle = () => {
    if (details.open) paintBody(session);
  };
  sessions.set(host, session);
  return session;
}
function paint(state) {
  const { records, header, details, partial, loading } = state;
  const model = comparisonSubject(
    state.groups[state.group],
    state.claim,
    state.separate,
  );
  if (
    state.subject &&
    JSON.stringify(state.subject) !== JSON.stringify(model)
  ) {
    // Separating aliases changes the interpretation, not the retrieved pages.
    if (JSON.stringify(state.subject.terms) !== JSON.stringify(model.terms))
      resetExpansion(state);
    state.choices.clear();
    state.reviewedText.clear();
    state.filter = "all";
    state.showComparison = undefined;
  }
  state.subject = model;
  state.terms = model.terms;
  const stats = (state.stats = evidenceFor(
    state.extra ? [...records, ...state.extra.rows] : records,
    activeTerms(state),
    !state.claim && state.groups.length === 2,
  ));
  state.assessed = false;
  const meter = el("span", null, "sourceMeter");
  meter.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 4; i++)
    meter.append(el("i", null, i < stats.level ? "on" : ""));
  header.replaceChildren(
    el("b", "التحقّق المتقاطع"),
    el("span", "تنوع المصادر"),
    meter,
    el("span", levels[stats.level]),
  );
  if (
    loading ||
    state.request ||
    partial ||
    state.extra?.partial ||
    state.failed
  )
    header.append(
      el(
        "small",
        loading || state.request ? "جاري جمع الشواهد" : "تغطية جزئية",
      ),
    );
  if (!state.terms.length)
    header.replaceChildren(
      el("b", "التحقّق المتقاطع"),
      el("span", "تحديد الموضوع"),
    );
  if (details.open) paintBody(state);
}
// A provider refresh may replace the excerpt under the same catalogue ID.
// Do not apply a previous decision to a new page or newly flagged context.
function reviewKey(item) {
  const passage = (p) => [
    p.url,
    p.page,
    p.term,
    p.matchedTerms,
    p.weight,
    p.text,
  ];
  return JSON.stringify([
    item.warning,
    item.mismatch,
    ...[item, ...item.copies].map((record) => [
      record.title,
      record.year,
      record.reference,
      record.author,
      record.publisher,
      record.repository,
      record.origin,
      passage(record),
      record.otherExcerpts?.map(passage),
    ]),
  ]);
}
function paintBody(state) {
  const { stats, body, claim, terms, choices, limit } = state;
  if (!stats) return;
  state.clear.hidden = !claim;
  if (!terms.length) {
    body.replaceChildren(
      el("p", "أدخل اسمًا أو عبارة لفحص ما ورد في المواد المعروضة."),
    );
    return;
  }
  const phrase = terms[0];
  const bar = el("div", null, "evidenceStats");
  bar.append(
    original("bdi", phrase),
    count("مراجع متميزة", stats.items.length),
    count("مصادر مختلفة", stats.sources),
    count("مقتطفات مطابقة", stats.excerpts),
    count("تكرارات مستبعدة", stats.duplicates),
  );
  const search = link(
    "./search.html?" + new URLSearchParams({ q: phrase, check: "1" }),
    "ابحث عن العبارة في جميع المواد",
  );
  state.clear.hidden = !claim;
  const operations = el("div", null, "evidenceActions");
  operations.append(search);
  if (state.providers.length) {
    const expand = button(
      state.request
        ? "إلغاء التوسيع"
        : state.extra
          ? "إزالة نتائج التوسيع"
          : "وسّع المقارنة إلى فهرس الصفحات",
      () => expandPages(state),
      "ccSecondary",
    );
    operations.append(expand);
  }
  if (stats.items.length) {
    const save = button(
      "تنزيل تقرير المقارنة",
      () => saveComparison(state),
      "ccSecondary",
    );
    save.disabled = !!state.request;
    operations.append(save);
  }
  body.replaceChildren(bar, operations);
  const { subject } = state;
  if (terms.length > 1) {
    const names = el("details", null, "ccAliases");
    const summary = el("summary");
    summary.append(
      el("b", "مقارنة التسميات"),
      el(
        "span",
        subject.basis === "authority"
          ? "تسميات مرتبطة بمعرّف أو مرجع موثّق"
          : subject.basis === "manual"
            ? "تسميات ربطها الباحث"
            : "تُفحص كل تسمية على حدة",
      ),
    );
    names.append(summary);
    const tokens = el("div", null, "ccOptions");
    for (const term of terms) {
      const badge = original("bdi", term);
      if (subject.linkedTerms.includes(term)) badge.className = "ccLinked";
      tokens.append(badge);
    }
    names.append(tokens);
    if (subject.eligible) {
      names.append(
        button(
          state.separate ? "استعادة الربط" : "فصل التسميات",
          () => {
            state.separate = !state.separate;
            paint(state);
            state.body.querySelector(".ccAliases").open = true;
          },
          "ccSecondary",
        ),
        el("small", "تُمسح أحكام المراجعة عند تغيير الربط."),
      );
    }
    body.append(names);
  }
  if (subject.ambiguous)
    body.append(
      el(
        "small",
        "لن تُجمع التسميات الملتبسة تلقائيًا. يمكنك ربط الأسماء التي تحققت منها في حقل المقارنة.",
      ),
    );
  if (stats.unlinked || stats.unattributed) {
    if (stats.unlinked)
      bar.append(count("مواد بلا رابط مرجعي صالح", stats.unlinked));
    if (stats.unattributed)
      bar.append(count("سجلات مدمجة تعذّر إسناد مقتطفاتها", stats.unattributed));
    body.append(
      el(
        "small",
        "تُستبعد روابط البيع وحدها والمقتطفات مجهولة المصدر من حساب الشواهد.",
      ),
    );
  }

  if (state.groups.length > 1) {
    const topics = el("div", null, "ccOptions");
    topics.append(el("b", "الموضوع"));
    state.groups.forEach(({ term }, i) => {
      const choose = button(null, () => state.selectGroup(i));
      choose.append(original("bdi", term));
      choose.setAttribute("aria-pressed", String(i === state.group && !claim));
      topics.append(choose);
    });
    bar.before(topics);
  }
  if (state.providers.length) {
    const hint = el(
      "small",
      "يشمل التوسيع فهارس الصفحات المحلية للمصادر المفعّلة خارج مرشّحات البحث.",
    );
    body.append(hint);
  }
  if (state.request) body.append(el("p", "جاري جمع الشواهد"));
  else if (state.failed)
    body.append(
      el("p", "تعذّر توسيع المقارنة. أعد المحاولة.", "evidenceConflict"),
    );
  else if (state.extra) {
    const added = el("div", null, "evidenceStats");
    added.append(
      count("سجلات فهرس الصفحات قبل دمج النسخ", state.extra.rows.length),
    );
    if (state.extra.partial)
      added.append(el("strong", "تغطية جزئية", "evidenceConflict"));
    body.append(added);
  }
  if (!stats.items.length) {
    body.append(
      el(
        "p",
        "لا تظهر العبارة في النصوص المتاحة للمقارنة. جرّب صيغة أقصر أو ابحث في جميع المواد.",
      ),
    );
    return;
  }
  if (!state.assessed) {
    assessContexts(stats.items);
    stats.history = historicalComparison(stats.items, state.subject);
    if (!state.claim && state.groups.length === 2)
      stats.relationship = historicalLinks(
        stats.items,
        state.groups,
        state.event,
      );
    for (const item of stats.items) {
      if (
        choices.has(item.id) &&
        state.reviewedText.get(item.id) !== reviewKey(item)
      ) {
        choices.delete(item.id);
        state.reviewedText.delete(item.id);
      }
    }
    state.assessed = true;
  }
  if (!stats.excerpts)
    body.append(
      el(
        "p",
        "لا تتوفر مقتطفات قابلة للمقارنة. قد تفيدك بيانات الفهرس في الوصول إلى الأصل.",
      ),
    );
  const quality = el("div", null, "ccScores");
  const review = el("div", null, "evidenceStats");
  review.setAttribute("role", "status");
  const point = (label, value, placeholder) => {
    const box = el("div");
    box.append(
      el("b", label),
      value === null
        ? el(
            "strong",
            placeholder,
            placeholder === "تحتاج إلى مراجعة" ? "evidenceConflict" : "",
          )
        : original("bdi", value + " / 5"),
    );
    return box;
  };
  function updateReview() {
    const r = assessment(stats, choices);
    quality.replaceChildren(
      point("تغطية الشواهد", r.coverage, "تحتاج إلى مراجعة"),
      point(
        "قوة الإسناد بعد المراجعة",
        r.support,
        r.blocked ? "تحتاج إلى مراجعة" : "بانتظار شاهد مؤيد",
      ),
    );
    review.replaceChildren(
      count("تمت مراجعتها", r.reviewed),
      count("مراجع مؤيدة", r.supporting),
      count("جهات مؤيدة", r.yes),
      count("جهات معارضة", r.no),
      count("غير حاسم", r.unclear),
    );
    if (r.credit.count < r.supporting)
      review.append(count("بعد تجميع المراجع المترابطة", r.credit.count));
    if (r.disagreements)
      review.append(
        el("strong", "تعارض في المقتطفات يستدعي المراجعة", "evidenceConflict"),
      );
    if (r.pending) review.append(count("تنبيهات للمراجعة", r.pending));
    if (r.conflict)
      review.append(el("strong", "توجد شواهد متعارضة", "evidenceConflict"));
    else if (r.credit.providers > 1 && !r.blocked)
      review.append(el("strong", "تأييد من أكثر من مصدر"));
  }
  updateReview();
  const method = el("details", null, "ccMethod");
  method.append(
    el("summary", "كيف تُحسب الدرجات؟"),
    el(
      "p",
      "نقطة لكل جهة حتى أربع، ونقطة لورود العبارة في مقتطف. ليست نسبة لصحة المعلومة.",
    ),
    el(
      "p",
      "بعد المراجعة تُمنح نقطة لكل جهة مؤيدة حتى ثلاث، ونقطة لمقتطف مؤيد، ونقطة لثلاثة مراجع مؤيدة من جهتين على الأقل.",
    ),
    el(
      "p",
      "النفي والتحفّظ إشارات لغوية محتملة. تتوقف الدرجات حتى مراجعتها، أو عند اعتراض الباحث أو اختلاف سنة المرجع نفسه.",
    ),
  );
  method.append(
    el(
      "p",
      "يُحتسب لكل مجموعة مترابطة رصيد واحد فقط. يتوقف التقييم عند تعارض قيم الحدث نفسه حتى استبعاد الشواهد غير الحاسمة من المقارنة.",
    ),
  );
  const options = el("div", null, "ccOptions");
  const list = el("div", null, "evidenceCards");
  body.append(quality, review, method);
  comparisonPanel(body, state);
  body.append(
    el(
      "p",
      "افتح الأصل قبل تقييم الشاهد. تُحفظ اختياراتك مؤقتًا لهذه المقارنة فقط.",
    ),
    options,
    list,
  );
  const flags = (i) =>
    i.mismatch ||
    i.warning ||
    stats.history.conflicts.has(i.id) ||
    choices.get(i.id) === "disputes";
  const modes = [
    ["all", "كل الشواهد", stats.items],
    ["text", "المقتطفات فقط", stats.items.filter((i) => i.weight === 3)],
    ["flags", "تنبيهات وتعارضات", stats.items.filter(flags)],
  ];
  const { origins } = stats.history;
  if (origins.selected.size > 1)
    modes.push([
      "independent",
      "مرشّحات الاستقلال",
      stats.items.filter((item) => origins.selected.has(item.id)),
    ]);
  if (stats.history.conflicts.size)
    modes.push([
      "different",
      "مواضع اختلاف القيم",
      stats.items.filter((item) => stats.history.conflicts.has(item.id)),
    ]);
  if (stats.history.chronology.length > 1) {
    const order = new Map(stats.history.chronology.map(({ id }, i) => [id, i]));
    modes.push([
      "oldest",
      "الأقدم أولًا",
      stats.items
        .slice()
        .sort(
          (a, b) =>
            (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity),
        ),
    ]);
  }
  if (!modes.some(([id]) => id === state.filter)) state.filter = "all";
  const items = modes.find(([id]) => id === state.filter)[2];
  for (const [id, text] of modes) {
    const control = button(text, () => {
      state.filter = id;
      state.limit = 6;
      paintBody(state);
    });
    control.setAttribute("aria-pressed", String(id === state.filter));
    options.append(control);
  }
  if (!items.length) list.append(el("p", "لا توجد شواهد ضمن هذا العرض."));
  for (const item of items.slice(0, limit)) {
    const card = el("section");
    const title = link(item.url);
    title.append(original("bdi", item.title));
    const attribution = origins.labels.get(item.id);
    const byline = [
      item.source,
      attribution?.role !== "creator" && item.author,
      item.year,
      item.reference,
    ].filter(Boolean);
    card.append(
      original("small", [...new Set(byline)].join(" · ")),
      title,
      el("span", item.label),
    );
    if (attribution) {
      const source = el(
        "small",
        attribution.role === "creator" ? "المؤلف أو الجهة المنشئة" : "الناشر",
        "ccByline",
      );
      source.append(" · ", original("bdi", attribution.name));
      if (origins.shared.has(item.id))
        source.append(" · ", el("strong", "تكرار في اسم المؤلف أو الناشر"));
      card.append(source);
    } else card.append(el("small", "المنشأ غير محدّد", "ccByline"));
    if (item.expanded)
      card.append(el("small", "شواهد من فهرس الصفحات", "ccOrigin"));
    if (item.alternate) {
      const variant = el("span", "تطابق باسم بديل");
      variant.append(" · ", original("bdi", item.term));
      card.append(variant);
    }
    if (item.indexOnly)
      card.append(
        el("small", "موضع مفهرس فقط. راجع ترتيب الكلمات في صورة الصفحة."),
      );
    else if (item.text !== item.title)
      card.append(original("p", item.sentence || item.text));
    if (item.warning) {
      const warning = el("div", null, "evidenceConflict");
      warning.append(link(item.warning.url, alerts[item.warning.kind]));
      if (item.warning.sentence && item.warning.sentence !== item.sentence)
        warning.append(original("p", item.warning.sentence));
      card.append(warning);
    }
    if (stats.history.conflicts.has(item.id))
      card.append(el("strong", "اختلاف محتمل في الروايات", "evidenceConflict"));
    if (item.mismatch)
      card.append(
        el(
          "strong",
          "راجِع اختلاف السنوات في بيانات المرجع نفسه",
          "evidenceConflict",
        ),
      );
    if (item.copies.length) {
      const copies = el("details"),
        summary = el("summary");
      summary.append(count("تكرارات مستبعدة", item.copies.length));
      copies.append(summary);
      for (const copy of item.copies) {
        const a = link(copy.url);
        a.append(
          original(
            "bdi",
            [copy.source, copy.title, copy.year].filter(Boolean).join(" · "),
          ),
        );
        copies.append(a);
      }
      card.append(copies);
    }
    const actions = el("div", null, "evidenceActions");
    const select = el("select");
    select.setAttribute("aria-label", "مراجعتك للشواهد");
    for (const [value, label] of Object.entries(assessments))
      select.add(new Option(label, value));
    select.value = choices.get(item.id) || "";
    select.onchange = () => {
      choices.set(item.id, select.value);
      state.reviewedText.set(item.id, reviewKey(item));
      updateReview();
      if (state.filter === "flags" && !flags(item)) paintBody(state);
    };
    const lookup = item.title.trim().slice(0, 220);
    if (lookup.length >= 3)
      card.append(
        link(
          "./search.html?" + new URLSearchParams({ q: lookup, check: "1" }),
          "ابحث عن هذا العنوان في الفهارس الأخرى",
        ),
      );
    actions.append(link(item.url, "اقرأ المصدر"), select);
    card.append(actions);
    list.append(card);
  }
  if (limit < items.length) {
    const more = el("button", "إظهار مراجع إضافية");
    more.type = "button";
    more.onclick = () => {
      state.limit += 6;
      paintBody(state);
    };
    body.append(more);
  }
}
export function renderCrossCheck(
  host,
  query,
  records,
  {
    terms = [],
    groups,
    providers = [],
    partial = false,
    loading = false,
    browse = false,
    sessionKey = query,
    event,
  } = {},
) {
  let state = sessions.get(host);
  if (
    (!query && !browse) ||
    (!records.length && (!providers.length || loading))
  ) {
    if (state) resetExpansion(state);
    host.hidden = true;
    host.replaceChildren();
    sessions.delete(host);
    return;
  }
  host.hidden = false;
  if (
    !state ||
    state.query !== query ||
    state.sessionKey !== sessionKey ||
    !host.contains(state.details)
  ) {
    if (state) resetExpansion(state);
    state = createSession(host, query);
    state.sessionKey = sessionKey;
  }
  const fallback = terms.filter(Boolean);
  const previousGroups = state.groups;
  state.groups = groups?.length
    ? groups.map((g) =>
        Array.isArray(g) ? { term: g[0], aliases: g.slice(1) } : g,
      )
    : [{ term: fallback[0] || query, aliases: fallback.slice(1) }];
  if (
    !state.claim &&
    previousGroups &&
    (previousGroups.length === 2 || state.groups.length === 2) &&
    JSON.stringify(previousGroups) !== JSON.stringify(state.groups)
  ) {
    resetExpansion(state);
    state.choices.clear();
    state.reviewedText.clear();
    state.showRelations = undefined;
  }
  if (!state.groups[state.group]) state.group = 0;
  if (state.providers && state.providers.join() !== providers.join())
    resetExpansion(state);
  state.providers = providers;
  Object.assign(state, { records, partial, loading, event });
  paint(state);
}
