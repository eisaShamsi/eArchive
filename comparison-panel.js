// Used by the interactive review and by the static, script-free report.
// Insert source wording and catalogue identifiers only as text.
import { ui } from "./ui-language.js";

const events = {
  birth: "سنة الميلاد",
  death: "سنة الوفاة",
  founded: "سنة التأسيس",
  opened: "سنة الافتتاح",
  closed: "سنة الإغلاق",
  published: "سنة النشر",
  population: "عدد السكان",
  distance: "المسافة والاتجاه",
  branch: "عبارات الانتساب في النص",
};
const actions = {
  visit: "زيارة",
  travel: "سفر",
  arrival: "وصول",
  residence: "إقامة",
  meeting: "لقاء",
  signature: "توقيع",
  birth: "ميلاد",
  death: "وفاة",
  role: "منصب أو صفة",
  claim: "مطالبة بالسيادة",
};
const units = { mi: "ميل", km: "كم", m: "متر" };
const reasons = {
  text: "تشابه نصي ممتد",
  reference: "أوراق من الملف نفسه",
  citation: "إحالة إلى أصل مشترك",
  similar: "تشابه نصي مع فروق طفيفة",
};
const cues = {
  negated: "نفي محتمل في السياق",
  uncertain: "سؤال أو تحفّظ محتمل",
};
const labels = { CE: "ميلادي", AH: "هجري" };
const compass = {
  N: "شمال",
  S: "جنوب",
  E: "شرق",
  W: "غرب",
  NE: "شمال شرق",
  NW: "شمال غرب",
  SE: "جنوب شرق",
  SW: "جنوب غرب",
  NNE: "شمال شمال شرق",
  ENE: "شرق شمال شرق",
  ESE: "شرق جنوب شرق",
  SSE: "جنوب جنوب شرق",
  SSW: "جنوب جنوب غرب",
  WSW: "غرب جنوب غرب",
  WNW: "غرب شمال غرب",
  NNW: "شمال شمال غرب",
};

export function comparisonPanel(parent, state, report = false) {
  const { history, items } = state.stats;
  if (!history) return;
  const { findings, groups, chronology } = history;

  const records = new Map(items.map((item) => [item.id, item]));
  const doc = parent.ownerDocument;
  const add = (root, tag, text, style) => {
    const node = doc.createElement(tag);
    if (style) node.className = style;
    if (text != null) node.textContent = report ? ui(text) : text;
    root.append(node);
    return node;
  };
  function original(root, text, tag = "bdi") {
    const node = add(root, tag);
    node.translate = false;
    node.dir = "auto";
    node.textContent = text;
    return node;
  }
  function ref(root, id, url, citation) {
    const item = records.get(id);
    const link = add(root, "a");
    link.href = url || item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    original(
      link,
      citation?.source || item.reference || item.author || item.title,
    );
    if (citation?.page != null) {
      link.append(" · ");
      add(link, "span", "صفحة");
      link.append(" ");
      original(link, citation.page);
    }
    if (citation?.title) link.title = citation.title;
    else if (item.reference || item.author) link.title = item.title;
    return link;
  }
  function count(root, label, value) {
    const text = add(root, "span", label);
    text.append(" ");
    original(text, value);
  }
  function passage(root, id, url, sentence, citation) {
    const box = add(root, "div", null, "ccPassage");
    ref(box, id, url, citation);
    original(box, sentence, "blockquote");
  }
  function fold(root, title, open = false) {
    const node = add(root, report ? "div" : "details", null, "ccFold");
    const head = add(node, report ? "h3" : "summary", title);
    if (!report) node.open = open;
    return [node, head];
  }
  const pair = state.stats.relationship;
  if (pair) {
    const box = add(
      parent,
      report ? "div" : "details",
      null,
      "ccAnalysis ccRelations",
    );
    const head = add(box, report ? "h2" : "summary");
    add(head, "b", "السياق التاريخي للعلاقة");
    const names = add(head, "span");
    original(names, pair.topics[0]);
    names.append(" · ");
    original(names, pair.topics[1]);
    count(head, "مواضع في النص والفهرس", pair.rows.length);
    if (!report) {
      box.open = state.showRelations ?? true;
      box.ontoggle = () => {
        if (box.isConnected) state.showRelations = box.open;
      };
    }
    if (pair.ambiguous)
      add(
        box,
        "p",
        "تحتمل التسمية أكثر من معنى. حدّد المقصود قبل تفسير العلاقة.",
      );
    if (!pair.rows.length)
      add(
        box,
        "p",
        "لم أجد الاسمين معًا في جملة أو صفحة واحدة ضمن الشواهد المتاحة.",
      );
    else {
      add(
        box,
        "p",
        "السنوات من العبارات المعروضة. قد تصف حدثًا آخر في السياق. تاريخ المرجع مستقل، وورود الاسمين معًا لا يثبت العلاقة.",
      );
      const kinds = {
        excerpt: "مقتطف من النص",
        title: "عنوان في الفهرس",
        summary: "وصف في الفهرس",
        index: "ورود في فهرس الصفحة فقط",
      };
      const container = add(box, "div");
      const menu = report ? null : add(container, "div", null, "ccOptions");
      const list = add(container, "div", null, "ccRelationList");
      const modes = [
        ["جميع المواضع", pair.rows],
        ...(pair.requested
          ? [
              [
                actions[pair.requested],
                pair.rows.filter((f) => f.event === pair.requested),
              ],
            ]
          : []),
        ["عبارات تصف العلاقة", pair.rows.filter((f) => f.event)],
        ["مقتطفات من النص", pair.rows.filter((f) => f.kind === "excerpt")],
        ["عبارات مؤرّخة", pair.rows.filter((f) => f.year)],
      ];
      const draw = (mode = 0, limit = 5) => {
        const rows = modes[mode][1];
        if (!report)
          Array.from(menu.children).forEach((btn, i) =>
            btn.setAttribute("aria-pressed", String(mode === i)),
          );
        list.replaceChildren();
        if (!rows.length) add(list, "small", "لا توجد شواهد ضمن هذا العرض.");
        for (const f of rows.slice(0, report ? rows.length : limit)) {
          const card = add(list, "div", null, "ccFinding");
          const info = add(card, "div", null, "ccNumbers");
          if (f.year) {
            const date = add(info, "strong", null, "ccContextYear");
            add(date, "span", "سنة في السياق");
            date.append(" ");
            original(date, f.year);
            date.append(" ");
            add(date, "span", labels[f.calendar]);
          }
          if (f.event) add(info, "b", actions[f.event]);
          else if (f.kind !== "index")
            add(info, "b", "ورود الاسمين في الجملة نفسها");
          add(info, "span", kinds[f.kind]);
          if (cues[f.polarity])
            add(info, "strong", cues[f.polarity], "evidenceConflict");
          if (f.sentence) original(card, f.sentence, "blockquote");
          const cite = add(card, "div", null, "ccNumbers");
          ref(cite, f.id, f.url, f);
          if (f.recordYear) count(cite, "تاريخ المرجع", f.recordYear);
        }
        if (!report && rows.length > limit) {
          const more = add(list, "button", "عرض مواضع إضافية", "ccSecondary");
          more.type = "button";
          more.onclick = () => draw(mode, limit + 10);
        }
      };
      if (!report)
        for (const [i, [label, rows]] of modes.entries()) {
          if (!label) continue;
          const button = add(menu, "button");
          button.type = "button";
          count(button, label, rows.length);
          button.onclick = () => draw(i);
        }
      draw();
    }
  }
  const { origins } = history;
  const provenance = add(
    parent,
    report ? "div" : "details",
    null,
    "ccProvenance",
  );
  const intro = add(provenance, report ? "h2" : "summary");
  add(intro, "b", "فحص استقلال المصادر");
  count(intro, "مراجع مرشّحة للمقارنة المستقلة", origins.selected.size);
  if (origins.shared.size)
    count(intro, "مراجع تتشارك اسم المؤلف أو الناشر", origins.shared.size);
  if (origins.unknown)
    count(intro, "مراجع بلا مؤلف أو ناشر محدّد", origins.unknown);
  add(
    provenance,
    "p",
    "نختار مقتطفًا واحدًا لكل جهة وأصل محتمل، مع اشتراط وجود اسم مؤلف أو ناشر. تحقّق من استقلال الروايات بالرجوع إلى الأصول.",
  );
  add(
    provenance,
    "p",
    "عند تكرار اسم المؤلف، أو الناشر إذا غاب المؤلف، يُحتسب رصيد واحد احتياطًا. تطابق الاسم وحده لا يثبت النقل.",
  );
  if (origins.selected.size) {
    const list = add(provenance, "ul");
    for (const id of origins.selected) {
      const item = records.get(id);
      const row = add(list, "li");
      original(row, origins.labels.get(id).name);
      row.append(" · ");
      const source = ref(row, id, item.url);
      source.querySelector("bdi").textContent = item.source;
    }
  }
  if (!findings.length && !groups.length && chronology.length < 2) return;
  const container = add(parent, report ? "div" : "details", null, "ccAnalysis");
  const title = add(container, report ? "h2" : "summary");
  add(title, "b", "مقارنة الروايات وأصول المصادر");
  if (findings.length) count(title, "مسائل للمقارنة", findings.length);
  if (groups.length) count(title, "مجموعات مترابطة", groups.length);
  if (chronology.length > 1) count(title, "مراجع مؤرّخة", chronology.length);
  if (!report) {
    container.open = state.showComparison ?? history.conflicts.size > 0;
    container.ontoggle = () => {
      if (container.isConnected) state.showComparison = container.open;
    };
  }
  if (findings.length) {
    add(
      container,
      "p",
      "تستند المقارنة إلى ألفاظ المقتطفات المتاحة. راجع هوية الأشخاص والأماكن واحتمال الخطأ في قراءة الأصل.",
    );
    for (const finding of findings) {
      const [block, head] = fold(
        container,
        events[finding.event],
        finding.differs,
      );
      const first = finding.facts[0];
      original(head, finding.term);
      if (finding.event === "population") original(head, first.year);
      if (finding.event === "distance") original(head, first.landmark);
      if (first.calendar) add(head, "span", labels[first.calendar]);
      if (finding.differs)
        add(head, "strong", "اختلاف محتمل في الروايات", "evidenceConflict");
      else if (finding.repeated)
        add(head, "strong", "تتكرر القيمة في أكثر من مرجع", "ccRepeated");
      const numbers = add(block, "div", null, "ccNumbers");
      count(numbers, "مواضع في النص", finding.facts.length);
      count(numbers, "مراجع متميزة", finding.references);
      if (finding.distinct < finding.references)
        count(numbers, "بعد تجميع المراجع المترابطة", finding.distinct);
      if (finding.variants.length > 1) {
        const names = add(block, "div", null, "ccNumbers");
        add(names, "span", "تسميات الشواهد");
        for (const variant of finding.variants) original(names, variant);
      }
      if (finding.event === "population")
        add(
          block,
          "p",
          "تُقارن أعداد السكان للموضع والسنة نفسيهما. راجع اختلاف حدود المكان وطريقة العدّ.",
        );
      if (finding.event === "branch")
        add(
          block,
          "p",
          "هذه عبارات من الوثيقة. لا يكفي تشابه الأسماء أو تكرارها لإثبات النسب.",
        );
      if (finding.event === "distance")
        add(
          block,
          "p",
          "تُقارَن المسافات عند تطابق المعلم والاتجاه والوحدة. قد تختلف كتابة اسم المعلم في النص المستخرج.",
        );
      const grid = add(block, "div", null, "ccFactGrid");
      for (const fact of finding.facts) {
        const card = add(grid, "div", null, "ccFinding");
        const value = add(card, "div", null, "ccNumbers");
        if (cues[fact.polarity])
          add(value, "strong", cues[fact.polarity], "evidenceConflict");
        if (finding.variants.length > 1) original(value, fact.term);
        if (fact.event === "population")
          original(value, Number(fact.value).toLocaleString("en-US"));
        else if (fact.year) original(value, fact.year);
        if (fact.event === "distance") {
          if (fact.approximate) add(value, "span", "نحو");
          original(value, fact.value);
          add(value, "span", units[fact.unit]);
          if (fact.direction)
            add(value, "span", compass[fact.direction] || fact.direction);
          original(value, fact.landmark);
        }
        passage(card, fact.id, fact.url, fact.sentence, fact);
      }
    }
  }
  if (groups.length) {
    add(container, "h3", "صلة المراجع بعضها ببعض");
    add(
      container,
      "p",
      "يُعامل كل ترابط كأصل واحد عند حساب قوة الإسناد احتياطًا. قد تمر الصلة بمرجع وسيط، ولا يثبت التشابه مَن نقل عن مَن.",
    );
    for (const group of groups) {
      const mixed = group.connections?.some(
        (edge) =>
          edge.reason !== group.reason || edge.reference !== group.reference,
      );
      const [block, head] = fold(
        container,
        mixed ? "صلة المراجع بعضها ببعض" : reasons[group.reason],
      );
      if (group.reference && !mixed) original(head, group.reference);
      count(head, "مراجع متميزة", group.ids.length);
      if (group.connections) {
        const list = add(block, "ol", null, "ccConnections");
        for (const edge of group.connections) {
          const row = add(list, "li");
          if (mixed) {
            add(row, "span", reasons[edge.reason]);
            if (edge.reference) original(row, edge.reference);
            row.append(" · ");
          }
          const [a, b] = edge.sample || [null, edge.citedBy];
          ref(row, edge.a, a?.url, a);
          row.append(" ↔ ");
          ref(row, edge.b, b?.url, b);
        }
      } else {
        const links = add(block, "div", null, "ccNumbers");
        for (const id of group.ids) {
          const sample =
            group.sample?.find((s) => s.id === id) ||
            (id === group.citedBy?.id ? group.citedBy : undefined);
          ref(links, id, sample?.url, sample);
        }
      }
      if (group.citedBy) {
        const sample = group.citedBy;
        passage(block, sample.id, sample.url, sample.text, sample);
      }
      if (group.sample) {
        const grid = add(block, "div", null, "ccFactGrid");
        for (const sample of group.sample)
          passage(grid, sample.id, sample.url, sample.text, sample);
      }
    }
  }
  if (chronology.length > 1) {
    const [block] = fold(container, "تسلسل المراجع زمنيًا");
    add(
      block,
      "p",
      "التواريخ تخص السجلات وقد تمتد على سنوات. الأقدمية وحدها لا تثبت الأسبقية في رواية الحدث. تُستبعد التواريخ الملتبسة والتقريبية.",
    );
    const list = add(block, "ol", null, "ccTimeline");
    for (const date of chronology) {
      const row = add(list, "li");
      original(
        row,
        date.from === date.to ? date.from : date.from + "–" + date.to,
      );
      const item = records.get(date.id);
      ref(row, item.id).querySelector("bdi").textContent = item.title;
      original(row, item.reference || item.author || item.source, "small");
    }
  }
}
