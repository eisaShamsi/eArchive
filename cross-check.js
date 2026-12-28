import { evidenceFor, reviewSummary } from "./cross-evidence.js";
const sessions = new WeakMap();
const score = (stats) => stats.level + Number(stats.excerpts > 0);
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
    body,
  );
  host.replaceChildren(details);
  const session = {
    query,
    header,
    details,
    body,
    clear,
    claim: "",
    choices: new Map(),
    limit: 6,
  };
  if (new URLSearchParams(location.search).get("check") === "1")
    details.open = true;
  const apply = (phrase) => {
    if (phrase !== session.claim) {
      session.claim = phrase;
      session.limit = 6;
      session.choices.clear();
    }
    paint(session);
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
  const { claim, records, terms, header, details, partial, loading } = state;
  const stats = (state.stats = evidenceFor(records, claim ? [claim] : terms));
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
  if (loading || partial)
    header.append(el("small", loading ? "جاري جمع الشواهد" : "تغطية جزئية"));
  if (details.open) paintBody(state);
}
function paintBody(state) {
  const { stats, body, claim, terms, choices, limit } = state;
  if (!stats) return;
  const phrase = claim || terms[0] || state.query;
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
  body.replaceChildren(bar, search);
  if (!stats.items.length) {
    body.append(
      el(
        "p",
        "لا تظهر العبارة في النصوص المتاحة للمقارنة. جرّب صيغة أقصر أو ابحث في جميع المواد.",
      ),
    );
    return;
  }
  const quality = el("div", null, "evidenceStats");
  const review = el("div", null, "evidenceStats");
  review.setAttribute("role", "status");
  function updateReview() {
    const { yes, no, conflict } = reviewSummary(stats.items, choices);
    const mismatch = stats.items.some((r) => r.mismatch);
    quality.replaceChildren(el("b", "قوة الإسناد"));
    if (no || mismatch) {
      quality.append(el("strong", "تحتاج إلى مراجعة", "evidenceConflict"));
    } else {
      quality.append(
        el("bdi", String(score(stats)) + " / 5"),
        el(
          "span",
          "نقطة لكل جهة حتى أربع، ونقطة لورود العبارة في مقتطف. ليست نسبة لصحة المعلومة.",
        ),
      );
    }
    review.replaceChildren(
      el("b", "مراجعتك للشواهد"),
      count("أصول مؤيدة", yes),
      count("أصول معارضة", no),
    );
    if (conflict)
      review.append(el("strong", "توجد شواهد متعارضة", "evidenceConflict"));
    else if (yes > 1) review.append(el("strong", "تأييد من أكثر من مصدر"));
  }
  updateReview();
  const list = el("div", null, "evidenceCards");
  body.append(
    quality,
    review,
    el(
      "p",
      "افتح الأصل قبل تقييم الشاهد. تُحفظ اختياراتك مؤقتًا لهذه المقارنة فقط.",
    ),
    list,
  );
  for (const item of stats.items.slice(0, limit)) {
    const card = el("section");
    const title = link(item.url);
    title.append(original("bdi", item.title));
    const byline = [item.source, item.author, item.year, item.reference].filter(
      Boolean,
    );
    card.append(
      original("small", [...new Set(byline)].join(" · ")),
      title,
      el("span", item.label),
    );
    if (item.alternate) card.append(el("span", "تطابق باسم بديل"));
    if (item.weight !== 2) card.append(original("p", item.text));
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
    for (const [value, label] of [
      ["", "لم أراجع"],
      ["supports", "يؤيد"],
      ["disputes", "يعارض"],
      ["unclear", "غير حاسم"],
    ])
      select.add(new Option(label, value));
    select.value = choices.get(item.id) || "";
    select.onchange = () => {
      choices.set(item.id, select.value);
      updateReview();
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
  if (limit < stats.items.length) {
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
  { terms = [], partial = false, loading = false } = {},
) {
  if (!query || !records.length) {
    host.hidden = true;
    host.replaceChildren();
    sessions.delete(host);
    return;
  }
  host.hidden = false;
  let state = sessions.get(host);
  if (!state || state.query !== query || !host.contains(state.details))
    state = createSession(host, query);
  state.terms = terms.filter(Boolean);
  if (!state.terms.length) state.terms = [query];
  Object.assign(state, { records, partial, loading });
  paint(state);
}
