import { addQdlReader } from "./qdl-reader.js";
import { archiveDownloads } from "./archive-downloads.js";
import { textSource } from "./reader-links.js";
import { addTextReader } from "./text-reader.js";
import { highlightTools } from "./highlight-tools.js";
import { locate } from "./page-layout.js";
import { layoutFor, paintMatch, aligned, region } from "./scan-marks.js";
import { searchHeading } from "./position-links.js";
import { analyze } from "./pilot-intent.js";
import { ui } from "./ui-language.js";
import "./match-viewer.css";

// A viewer instance belongs to one document. Closing cancels all in-flight
// downloads; a later request can never paint over a different page.
let opened;
const number = (n) => n.toLocaleString("en-US");
export async function openPositions(hit, originalGroups, query) {
  opened?.close();
  const groups = originalGroups?.length
    ? originalGroups.map((g) => [g.term, ...g.aliases])
    : hit.labels.map((s) => [s]);
  const controller = new AbortController(),
    { signal } = controller;
  const dlg = document.createElement("dialog");
  opened = dlg;
  dlg.className = "positionView";
  dlg.dir = "rtl";
  dlg.setAttribute("aria-labelledby", "pvTitle");
  dlg.innerHTML = `
  <div class="pvHead"><div><small>معاينة المصدر ومواضع البحث</small><h2 id="pvTitle"></h2></div><button id="pvClose" aria-label="إغلاق عارض المواضع" autofocus>×</button></div>
  <div class="pvBody">
   <div id="pvScope">${searchHeading(query)}</div>
   <div class="pvRow"><b id="pvTitlePage"></b></div>
   <p id="pvStatus" role="status">جارٍ تحميل مواضع الكلمات…</p>
   <section id="pvReader" hidden>
    <div class="pvTools">
     <button id="pvPrev">السابق</button><span dir="ltr" id="pvCursor"></span><button id="pvNext">التالي</button>
     <span class="pvSpacer"></span>
     <button id="pvDraw" aria-pressed="false">تحديد مساحة</button><button id="pvClear" hidden>إلغاء التحديد</button>
     <button id="pvFit">الصفحة كاملة</button><button id="pvFocus">موضع البحث</button>
     <button id="pvMinus" aria-label="تصغير">−</button><button id="pvPlus" aria-label="تكبير">+</button><button id="pvToggle" aria-pressed="true">إخفاء التظليل</button>
    </div>
    <div id="pvOptions"></div>
    <div class="pvLayout">
     <div class="pvCanvas">
      <div id="pvMessage" role="status"></div>
      <div id="pvViewport" dir="ltr" tabindex="0" aria-label="صورة الصفحة ومواضع البحث">
       <div id="pvSheet"><img id="pvScan" draggable="false" referrerpolicy="no-referrer" alt="صورة من المصدر"><div id="pvInk"></div></div>
      </div>
      <p class="pvCaption" id="pvCaption" aria-live="polite"></p>
      <div class="pvPosition">
       <button type="button" id="pvCopy" disabled>نسخ مرجع الموضع</button>
       <span id="pvCopied" aria-live="polite"></span>
       <textarea id="pvCitation" dir="auto" readonly aria-label="مرجع الموضع للنسخ" hidden></textarea>
      </div>
     </div>
     <div class="pvSide">
      <form id="pvFind">
       <label for="pvQuery">البحث داخل المادة</label>
       <div class="pvRow"><input maxlength="220" id="pvQuery" placeholder="كلمة أو عبارة" dir="auto"><button type="submit">بحث</button></div>
       <button type="button" id="pvReset">استعادة البحث الأصلي</button>
       <p id="pvNames"></p>
       <label for="pvChoose">الانتقال إلى صورة مفهرسة</label><select id="pvChoose"></select>
       <div id="pvRange"><b>نطاق الصور</b>
        <div class="pvRow"><input type="number" required min="1" id="pvFrom" aria-label="من الصورة"><span>–</span><input type="number" required min="1" id="pvTo" aria-label="إلى الصورة"><button type="submit">تطبيق</button></div>
       </div>
      </form>
      <p id="pvStats" role="status"></p>
      <label id="pvGo" hidden>انتقل إلى الموضع <input id="pvJump" type="number" dir="ltr" min="1" inputmode="numeric"></label>
      <div id="pvList"></div>
     </div>
    </div>
   </section>
   <div id="pvNote"></div>
  </div>
  <footer class="pvFoot">
    <div class="pvFiles">
      <a id="pvDownloadPage" hidden download>تنزيل صورة الصفحة</a>
      <details id="pvDownloads" hidden>
        <summary>تنزيل المصدر</summary>
        <div id="pvFiles" role="status"></div>
      </details>
      <small id="pvAccess" hidden>التنزيل متروك لشروط الجهة الحافظة.</small>
    </div>
    <a target="_blank" rel="noopener noreferrer" id="pvOriginal">فتح المصدر الأصلي ↗</a>
  </footer>`;
  const $ = (name) => dlg.querySelector("#pv" + name);
  const title = $("TitlePage"),
    link = $("Original"),
    msg = $("Message"),
    status = $("Status");
  link.href = hit.url;
  if (!hit.volume.gulf) link.textContent = "فتح قارئ المجلد ↗";
  title.textContent = !hit.page
    ? ""
    : (hit.folio ? "الورقة " + hit.folio + " · " : "") +
      (hit.volume.gulf && !hit.folio ? "الصفحة " : "الصورة ") +
      hit.page;
  $("Title").textContent = hit.volume.title;
  document.body.append(dlg);
  dlg.addEventListener(
    "close",
    () => {
      controller.abort();
      observer?.disconnect();
      dlg.remove();
      if (opened === dlg) opened = null;
    },
    { once: true },
  );
  dlg.addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.target === dlg) dlg.close();
  });
  $("Close").onclick = () => dlg.close();
  dlg.showModal();
  let observer,
    book,
    hits = [],
    active = -1,
    scan,
    scope = null,
    drawing = false,
    first,
    highlight = true,
    zoom = 1,
    serial = 0,
    focusMode = "hit",
    filter = groups,
    filtered = groups;
  const viewport = $("Viewport"),
    sheet = $("Sheet"),
    ink = $("Ink");
  const tools = highlightTools({
    labels: groups.flat(),
    scan: true,
    custom: false,
    initialMode: /["«»“”]/u.test(query) ? "phrase" : "auto",
    onChange: ({ selected, labels }) => {
      filtered = selected ? [labels] : filter;
      const current = scan?.page;
      search(
        current,
        false,
        current >= $("From").valueAsNumber && current <= $("To").valueAsNumber,
      );
    },
  });
  $("Options").append(tools.element);
  const note = $("Note");
  const downloadPage = $("DownloadPage");
  const showPageDownload = (page) => {
    downloadPage.hidden = true;
    downloadPage.removeAttribute("href");
    if (!page?.image?.startsWith("./indices/gulf-layout/") || !page.license)
      return;
    downloadPage.href = page.image;
    downloadPage.download =
      "eArchive-" +
      hit.volume.id.replace(/[^a-z0-9.-]/gi, "-") +
      "-" +
      page.page +
      ".jpg";
    downloadPage.hidden = false;
  };
  if (!hit.volume.gulf) {
    const downloads = $("Downloads");
    downloads.hidden = false;
    downloads.ontoggle = async () => {
      if (!downloads.open) return;
      downloads.ontoggle = null;
      const container = $("Files");
      container.textContent = "جارٍ التحقق من النسخ المتاحة…";
      try {
        const files = await archiveDownloads(
          hit.volume.id,
          AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        );
        if (signal.aborted) return;
        container.replaceChildren();
        for (const file of files) {
          const a = document.createElement("a");
          a.href = file.url;
          a.download = "";
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent =
            file.label +
            (file.size ? " · " + (file.size / 1048576).toFixed(1) + " MB" : "");
          container.append(a);
        }
        container.append(
          files.length
            ? "إذا فُتح الملف في المتصفح، اختر «تنزيل» من شريط العارض."
            : "لم يُتح المصدر رابطاً مباشراً لنسخة قابلة للتنزيل.",
        );
      } catch {
        if (!signal.aborted)
          container.textContent = "تعذّر فحص ملفات التنزيل. راجع المصدر الأصلي.";
      }
    };
  } else {
    $("Access").hidden = false;
    $("Access").textContent = "التنزيل من الجهة الحافظة وفق شروطها.";
  }
  // Viewing the archive's original page does not require an OCR download.
  function withoutPositions(reason) {
    if (signal.aborted) return;
    $("Reader").hidden = true;
    status.textContent = reason;
    if (
      hit.volume.gulf ||
      !/^[a-zA-Z0-9][\w.-]*$/.test(hit.volume.id) ||
      !Number.isSafeInteger(hit.page) ||
      hit.page < 1
    )
      return;
    const fallback = document.createElement("img");
    fallback.className = "pvUnmarked";
    fallback.alt = "الصورة " + hit.page + " دون تأشير";
    fallback.referrerPolicy = "no-referrer";
    fallback.onerror = () => {
      fallback.remove();
      status.textContent = reason + " تعذّر فتح الصورة هنا. راجع المصدر الأصلي.";
    };
    fallback.src =
      "https://archive.org/download/" +
      hit.volume.id +
      "/page/n" +
      (hit.page - 1) +
      "_w1600.jpg";
    note.replaceChildren(fallback);
  }
  let image = $("Scan");
  if (hit.volume.gulf && !hit.folio) {
    status.textContent =
      "يتوافر ترتيب الكلمات في النص المستخرج دون إحداثيات على الصورة.";
    const source = textSource(hit.url);
    if (source)
      addTextReader(
        note,
        source,
        [...hit.labels, ...groups.flat()],
        signal,
        hit.page,
      );
    if (hit.excerpt) {
      const el = document.createElement("p");
      el.dir = "auto";
      el.textContent = hit.excerpt;
      note.append(el);
    }
    for (const m of hit.wordMatches || []) {
      const line = document.createElement("p"),
        term = document.createElement("bdi");
      term.textContent = m.term;
      line.append(
        term,
        " · " +
          (m.start === m.end
            ? "الكلمة " + m.start
            : "الكلمات من " + m.start + " إلى " + m.end),
      );
      note.append(line);
    }
    if (hit.wordMatchesTruncated) note.append("يُعرض أول 300 موضع فقط.");
    return;
  }
  function drawMode(on) {
    drawing = on;
    first = null;
    sheet.classList.toggle("pvDrawing", on);
    $("Draw").setAttribute("aria-pressed", String(on));
    $("Draw").textContent = on ? "إلغاء الرسم" : "تحديد مساحة";
    $("Clear").hidden = !scope;
    msg.textContent = on
      ? "اسحب على الصورة لتحديد فقرة أو عمود."
      : scope
        ? "البحث محصور داخل المستطيل الأخضر."
        : "";
  }
  function paint(temp) {
    ink.replaceChildren();
    if (temp || scope) region(ink, scan, temp || scope, "pvArea");
    if (!highlight) return;
    // Limit overlay DOM size for pathological OCR pages. Always show the selection.
    let count = 0;
    for (let i = 0; i < hits.length && count < 500; i++) {
      const h = hits[i];
      if (h.page !== scan || i === active) continue;
      paintMatch(ink, h, false);
      count++;
    }
    if (hits[active]?.page === scan) paintMatch(ink, hits[active], true);
  }
  function resize(w) {
    sheet.style.width = w + "px";
    sheet.style.height = (w * scan.h) / scan.w + "px";
    zoom = w / viewport.clientWidth;
    $("Plus").disabled = zoom >= 20;
    $("Minus").disabled =
      zoom <=
      Math.min(
        1,
        ((viewport.clientHeight - 3) * scan.w) /
          (viewport.clientWidth * scan.h),
      ) +
        0.001;
  }
  function full() {
    if (!scan || !viewport.clientWidth) return;
    focusMode = "full";
    resize(
      Math.min(
        viewport.clientWidth,
        ((viewport.clientHeight - 3) * scan.w) / scan.h,
      ),
    );
    viewport.scrollTo(0, 0);
  }
  function center(x, y, z) {
    const w = viewport.clientWidth,
      h = viewport.clientHeight;
    resize(w * Math.min(20, Math.max(1, z)));
    viewport.scrollLeft = (x / scan.w) * sheet.offsetWidth - w / 2;
    viewport.scrollTop = (y / scan.h) * sheet.offsetHeight - h / 2;
  }
  function focus() {
    const r = hits[active]?.box || scope;
    if (!r || !scan || !viewport.clientWidth) return full();
    focusMode = "hit";
    const w = viewport.clientWidth;
    center(
      r.x + r.width / 2,
      r.y + r.height / 2,
      Math.min(
        (0.75 * scan.w) / r.width,
        (Math.min(30, w * 0.064) * scan.w) / (r.height * w),
      ),
    );
  }
  function adjust(mult) {
    if (mult < 1 && zoom * mult < 1) return full();
    focusMode = "manual";
    const r = hits[active]?.box;
    if (zoom < 1 && r) return center(r.x + r.width / 2, r.y + r.height / 2, 1);
    center(
      ((viewport.scrollLeft + viewport.clientWidth / 2) * scan.w) /
        sheet.clientWidth,
      ((viewport.scrollTop + viewport.clientHeight / 2) * scan.h) /
        sheet.clientHeight,
      zoom * mult,
    );
  }
  function clearReference() {
    $("Copied").textContent = "";
    $("Citation").hidden = true;
    $("Citation").value = "";
  }
  $("Copy").onclick = async () => {
    const found = hits[active];
    if (!found || ink.hidden) return;
    const ref = [
      hit.volume.title,
      ui(pageLabel(found.page)),
      ui(found.split ? "كلمة منفردة" : "تسمية البحث") + " · " + found.label,
      ui(
        "الموضع " +
          hits.slice(0, active + 1).filter((h) => h.page === found.page)
            .length +
          " في الصورة ضمن البحث الحالي",
      ),
      found.page.url,
    ].join("\n");
    clearReference();
    try {
      await navigator.clipboard.writeText(ref);
      if (hits[active] === found)
        $("Copied").textContent = "نُسخ المرجع مع رابط الصفحة الأصلية.";
    } catch {
      if (hits[active] !== found) return;
      $("Copied").textContent = "انسخ المرجع من الحقل.";
      const field = $("Citation");
      field.value = ref;
      field.hidden = false;
      field.focus();
      field.select();
    }
  };
  function summary() {
    clearReference();
    const f = hits[active],
      cap = $("Caption");
    cap.replaceChildren();
    if (f) {
      const term = document.createElement("bdi");
      term.dir = "auto";
      term.textContent = f.label;
      cap.append(
        f.split ? "كلمة متفرقة من التسمية · " : "التسمية المطابقة · ",
        term,
      );
      if (f.split) cap.append(" · لم نتحقّق من تجاور كلمات العبارة.");
      if (f.wrapped) cap.append(" · موضع واحد يمتد على أكثر من سطر.");
      if (hits.length > 500 && hits.filter((h) => h.page === scan).length > 500)
        cap.append(" · تظهر أول 500 علامة والموضع المحدد.");
    } else
      cap.textContent = "لا يوجد موضع محدد على هذه الصورة ضمن النطاق الحالي.";
    if (scan?.partial) cap.append(" · التغطية مقتصرة على المقتطف المتاح.");
    $("Cursor").textContent = active + 1 + " / " + number(hits.length);
    $("Go").hidden = hits.length < 2;
    $("Jump").max = hits.length;
    $("Jump").value = f ? active + 1 : "";
    $("Next").disabled = !hits.length || active === hits.length - 1;
    $("Prev").disabled = active <= 0;
    $("Focus").disabled = !f;
    $("Copy").disabled = !f || ink.hidden;
    const list = $("List");
    list.replaceChildren();
    const first = Math.max(0, Math.min(active - 3, hits.length - 10));
    for (let i = first; i < Math.min(first + 10, hits.length); i++) {
      const h = hits[i],
        btn = document.createElement("button"),
        term = document.createElement("bdi");
      btn.type = "button";
      term.textContent = h.label;
      btn.append("ص " + h.page.page + " · ", term);
      btn.setAttribute("aria-current", String(i === active));
      btn.onclick = () => navigate(i);
      list.append(btn);
    }
  }
  function pageLabel(p) {
    return (p.folio ? "الورقة " + p.folio + " · " : "") + "الصورة " + p.page;
  }
  function navigate(i, page = hits[i]?.page, preserve = false) {
    if (!page) return;
    drawMode(false);
    const changed = page !== scan;
    scan = page;
    active = i;
    title.textContent = pageLabel(page);
    link.href = page.url;
    showPageDownload(page);
    if (hit.volume.gulf) $("Access").hidden = !downloadPage.hidden;
    $("Choose").value = page.page;
    summary();
    if (changed) {
      const next = document.createElement("img");
      next.alt = pageLabel(page);
      next.draggable = false;
      next.id = "pvScan";
      next.referrerPolicy = "no-referrer";
      image.replaceWith(next);
      image = next;
      ink.hidden = true;
      $("Copy").disabled = true;
      status.textContent = "جارٍ فتح صورة المصدر…";
      $("Draw").disabled = true;
      const fail = () => {
        if (next !== image || signal.aborted) return;
        status.textContent =
          "تعذّر فتح صورة مطابقة للأبعاد. راجع الصفحة عبر «فتح الأصل».";
        next.hidden = true;
        ink.hidden = true;
      };
      next.onerror = fail;
      next.onload = () => {
        if (next !== image || signal.aborted) return;
        if (!aligned(next, page)) return fail();
        status.textContent = "";
        ink.hidden = false;
        $("Copy").disabled = !hits[active];
        $("Draw").disabled = false;
      };
      next.src = page.image;
    }
    paint();
    if (!preserve || changed) focus();
  }
  function findIndex(page) {
    return hits.findIndex((h) => h.page === page);
  }
  async function search(
    startPage = scan?.page || hit.page,
    keep = false,
    stayOnPage = false,
  ) {
    const ticket = ++serial;
    const from = $("From").valueAsNumber,
      to = $("To").valueAsNumber;
    if (!from || !to || from > to) {
      msg.textContent = "راجع حدود نطاق الصور.";
      return;
    }
    drawMode(false);
    try {
      const next = await locate(book, filtered, {
        mode: tools.mode,
        from,
        to,
        area: scope,
        signal,
      });
      if (signal.aborted || ticket !== serial) return;
      hits = next;
      $("Names").textContent = filtered.map((g) => g[0]).join(" + ");
      const shown = book.pages.filter(
        (p) =>
          p.page >= from && p.page <= to && (!scope || scope.page === p.page),
      );
      const pages = new Map();
      let fragments = 0;
      for (const hit of hits) {
        pages.set(hit.page, (pages.get(hit.page) || 0) + 1);
        if (hit.split) fragments++;
      }
      for (const [i, p] of book.pages.entries()) {
        const n = pages.get(p);
        const text = pageLabel(p) + (n ? " · " + number(n) + " موضع" : "");
        if ($("Choose").options[i].text !== text)
          $("Choose").options[i].text = text;
      }
      $("Stats").textContent =
        "المواضع " +
        number(hits.length) +
        " · الصور المطابقة " +
        number(pages.size) +
        " من " +
        number(shown.length) +
        (fragments ? " · منها كلمات منفردة " + number(fragments) : "");
      const target = shown.find((p) => p.page === startPage);
      const same = findIndex(target);
      // Keep the clicked image visible even if a new filter excludes its hits.
      if (stayOnPage && (!target || same < 0)) {
        if (target) navigate(-1, target);
        else {
          link.href = hit.url;
          $("Reader").hidden = true;
        }
        msg.textContent = hits.length
          ? "لا مطابقة بهذه الخيارات على الصورة المحددة. اختر موضعًا من القائمة لعرضه في صورة أخرى."
          : "تعذّر تحديد موضع مطابق على هذه الصورة. تحقّق من الأصل أو جرّب صيغة أخرى.";
        if (!target) withoutPositions("لم تتوفر إحداثيات للصورة المطلوبة.");
        return;
      }
      if (!shown.length) {
        hits = [];
        active = -1;
        paint();
        summary();
        msg.textContent = "لا توجد صور مفهرسة ضمن النطاق المحدد.";
        return;
      }
      const index = same >= 0 ? same : hits.length ? 0 : -1;
      navigate(index, hits[index]?.page || target || shown[0], keep);
      if (!hits.length)
        msg.textContent =
          "لم تظهر مطابقة ضمن النطاق المحدد. وسّع النطاق أو غيّر العبارة.";
    } catch (err) {
      if (signal.aborted || ticket !== serial) return;
      hits = [];
      active = -1;
      ink.replaceChildren();
      $("Stats").textContent = "";
      if (scan) summary();
      msg.textContent = "تعذّر مطابقة الإحداثيات. يمكنك فتح الأصل.";
    }
  }
  function point(e) {
    const r = sheet.getBoundingClientRect();
    return [
      Math.max(0, Math.min(scan.w, (scan.w * (e.clientX - r.left)) / r.width)),
      Math.max(0, Math.min(scan.h, (scan.h * (e.clientY - r.top)) / r.height)),
    ];
  }
  function rect(e) {
    const [x, y] = point(e);
    return {
      x: Math.min(first[0], x),
      y: Math.min(first[1], y),
      width: Math.abs(first[0] - x),
      height: Math.abs(first[1] - y),
      page: scan.page,
    };
  }
  sheet.onpointerdown = (e) => {
    if (!drawing || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    first = point(e);
    sheet.setPointerCapture(e.pointerId);
  };
  sheet.onpointermove = (e) => {
    if (first && e.isPrimary) paint(rect(e));
  };
  sheet.onpointerup = (e) => {
    if (!first || !e.isPrimary) return;
    const r = rect(e);
    first = null;
    if (r.width < 5 || r.height < 5) {
      paint();
      return;
    }
    scope = r;
    $("From").value = $("To").value = scan.page;
    search(scan.page, true);
  };
  sheet.onpointercancel = () => {
    first = null;
    paint();
  };
  $("Draw").onclick = () => {
    drawMode(!drawing);
    paint();
  };
  $("Clear").onclick = () => {
    scope = null;
    search();
  };
  $("Fit").onclick = full;
  $("Focus").onclick = focus;
  $("Prev").onclick = () => navigate(active - 1);
  $("Next").onclick = () => navigate(active + 1);
  const jump = $("Jump");
  jump.onchange = () => {
    const index = jump.valueAsNumber - 1;
    if (Number.isInteger(index) && hits[index]) navigate(index);
    else jump.value = active < 0 ? "" : active + 1;
  };
  jump.onkeydown = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    e.stopPropagation();
    jump.blur();
  };
  // Keyboard navigation is local to the focused page, never the search box.
  viewport.onkeydown = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.key !== "Enter") return;
    e.preventDefault();
    $(e.shiftKey ? "Prev" : "Next").click();
  };
  viewport.setAttribute("aria-keyshortcuts", "Enter Shift+Enter");
  viewport.title =
    "انتقال إلى الموضع التالي بمفتاح Enter وإلى السابق بمفتاح Shift + Enter";
  $("Minus").onclick = () => adjust(0.7);
  $("Plus").onclick = () => adjust(1.4);
  $("Toggle").onclick = () => {
    highlight = !highlight;
    paint();
    summary();
    $("Toggle").textContent = highlight ? "إخفاء التظليل" : "إظهار التظليل";
    $("Toggle").setAttribute("aria-pressed", String(highlight));
  };
  $("Choose").onchange = () => {
    const p = book.pages.find((p) => p.page === Number($("Choose").value));
    if (scope || p.page < +$("From").value || p.page > +$("To").value) {
      scope = null;
      $("From").value = $("To").value = p.page;
      search(p.page);
    } else navigate(findIndex(p), p);
  };
  function resetScope() {
    scope = null;
    $("From").value = book.pages[0].page;
    $("To").value = book.pages.at(-1).page;
  }
  $("Reset").onclick = () => {
    filter = filtered = groups;
    tools.setLabels(groups.flat());
    tools.reset(false);
    $("Scope").innerHTML = searchHeading(query);
    $("Query").value = "";
    resetScope();
    search(hit.page, false, !!hit.page);
  };
  $("Find").onsubmit = async (e) => {
    e.preventDefault();
    const q = $("Query").value.trim();
    const ticket = ++serial;
    try {
      let next = groups;
      if (q) {
        const plan = await analyze(q, signal);
        if (ticket !== serial || signal.aborted) return;
        next = plan.groups.length
          ? plan.groups.map((g) => [g.term, ...g.aliases])
          : [[q]];
      }
      if (
        scope &&
        (+$("From").value !== scope.page || +$("To").value !== scope.page)
      )
        scope = null;
      filter = filtered = next;
      if (/["«»“”]/u.test(q))
        tools.element.querySelector(".hlMode").value = "phrase";
      tools.setLabels(filter.flat());
      $("Scope").innerHTML = searchHeading(q || query);
      search();
    } catch {
      if (!signal.aborted) msg.textContent = "تعذّر تحليل العبارة.";
    }
  };
  try {
    book = await layoutFor(
      hit.volume,
      AbortSignal.any([signal, AbortSignal.timeout(35000)]),
    );
    if (signal.aborted) return;
    if (!book.pages.length)
      return withoutPositions("لم تتوفر إحداثيات لهذه المادة بعد.");
    const select = $("Choose");
    for (const p of book.pages) select.add(new Option(pageLabel(p), p.page));
    for (const control of [$("From"), $("To")])
      control.max = book.pages.at(-1).page;
    resetScope();
    $("Range").hidden = book.pages.length <= 1;
    $("Reader").hidden = false;
    note.textContent =
      (book.partial ? "تعذّر تحميل بعض صفحات الملف. " : "") +
      "المطابقة داخل الصور ذات الإحداثيات المتاحة في هذه المادة. اسحب لتحديد مساحة بعد اختيار «تحديد مساحة». قد تخطئ القراءة الآلية أو يختلف رقم الصورة عن الصفحة المطبوعة.";
    if (book.live)
      note.append(
        " استُخرجت الإحداثيات من ملف النص العام في أرشيف الإنترنت عند فتح المجلد.",
      );
    if (book.gulf)
      note.append(
        " · المكتبة البريطانية، سجلات مكتب الهند عبر مكتبة قطر الرقمية. تراعي كل صورة شروط الاستخدام الموضّحة في مصدرها.",
      );
    if (hit.volume.gulf && hit.folio)
      addQdlReader(note, hit.url, [...hit.labels, ...groups.flat()], signal);
    observer = new ResizeObserver(() => {
      if (scan) {
        if (focusMode === "full") full();
        else if (focusMode === "hit") focus();
      }
    });
    observer.observe(viewport);
    await search(hit.page, false, !!hit.page);
  } catch {
    withoutPositions(
      "تعذّر تحميل فهرس الإحداثيات. يمكنك إعادة المحاولة أو فتح الأصل.",
    );
  }
}
