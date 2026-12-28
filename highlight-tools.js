import "./highlight-tools.css";
// Appearance is a local preference. Search terms belong to the current
// source and must never be written to settings or sent to an archive.
const preference = "ear-highlight-color";
export function matchLabels(labels, mode) {
  if (mode !== "words") return labels;
  return [
    ...new Set(
      labels
        .flatMap((label) => label.match(/[\p{L}\p{N}\p{M}]+/gu) || [])
        .filter((t) => /[\p{L}\p{N}]/u.test(t)),
    ),
  ];
}

export function highlightTools({
  labels = [],
  onChange,
  scan = false,
  custom = true,
  initialMode = "auto",
}) {
  const element = document.createElement("details");
  element.dir = "rtl";
  element.className = "hlTools";
  element.innerHTML = `
    <summary>خيارات التأشير</summary>
    <div class="hlFields">
      <label>نوع المطابقة<select class="hlMode">
        <option value="auto">تلقائي</option>
        <option value="phrase">العبارة المتصلة فقط</option>
        <option value="words">أيّ كلمة من العبارة</option>
      </select></label>
      <label>التسمية<select class="hlVariant"></select></label>
      <label>لون التأشير<select class="hlColor">
        <option value="amber">ذهبي</option><option value="cyan">سماوي</option><option value="high">تباين عالٍ</option>
      </select></label>
      <label class="hlCheck"><input type="checkbox" class="hlSingle">إظهار الموضع الحالي فقط</label>
    </div>
    <div class="hlCustom">
      <label>تأشير داخل هذا المصدر<input type="search" dir="auto" class="hlTerm" autocomplete="off" maxlength="180" placeholder="اكتب كلمة أو عبارة"></label>
      <button type="button" class="hlApply">تأشير</button>
    </div>
    <p class="hlHelp" aria-live="polite"></p>
    <button type="button" class="hlReset">استعادة تأشير البحث</button>`;
  const get = (s) => element.querySelector(".hl" + s);
  const variant = get("Variant"),
    mode = get("Mode"),
    color = get("Color"),
    input = get("Term");
  // Keep the source labels before the interface translates the live options.
  const modeNames = Array.from(mode.options, (option) => option.text);
  mode.value = initialMode;
  if (!custom) {
    get("Custom").remove();
    get("Reset").textContent = "إعادة ضبط خيارات التأشير";
  }
  let choices,
    term = "";
  const active = () =>
    term
      ? [term]
      : variant.value === ""
        ? choices.slice()
        : [choices[Number(variant.value)]];
  function setLabels(values) {
    term = input.value = "";
    choices = [
      ...new Set(values.filter((s) => typeof s === "string" && s.trim())),
    ];
    variant.replaceChildren(new Option("كل التسميات", ""));
    choices.forEach((s, i) => variant.add(new Option(s, i)));
    variant.parentElement.hidden = choices.length < 2;
    describe();
  }
  function describe() {
    const summary = ["خيارات التأشير", modeNames[mode.selectedIndex]];
    if (term || variant.value !== "") summary.push(term || active()[0]);
    element.querySelector("summary").textContent = summary.join(" · ");
    const help =
      mode.value === "words"
        ? "تظهر الكلمات المنفردة حتى إن لم تَرِد العبارة كاملة."
        : mode.value === "auto"
          ? scan
            ? "تُفضَّل العبارة المتصلة مع مراعاة اللواصق العربية. تظهر الكلمات متفرقة إذا وُجدت كلها دون تجاور."
            : "تظهر العبارة المتصلة مع مراعاة التشكيل واللواصق العربية مثل الواو والباء."
          : "تظهر الكلمات المتجاورة بالترتيب مع مراعاة التشكيل، دون إضافة حروف في أول العبارة.";
    get("Help").textContent =
      (term ? "التأشير الحالي «" + term + "». " : "") + help;
  }
  function update() {
    describe();
    onChange({
      labels: active(),
      mode: mode.value,
      custom: !!term,
      selected: variant.value !== "",
    });
  }
  function reset(notify = true) {
    term = input.value = variant.value = "";
    mode.value = initialMode;
    get("Single").checked = false;
    element.classList.remove("hlOnly");
    if (notify) update();
    else describe();
  }
  function submit() {
    const text = input.value.trim();
    if (text && !/[\p{L}\p{N}]/u.test(text)) {
      get("Help").textContent = "أدخل كلمة أو رقمًا للبحث في المصدر.";
      input.focus();
      return;
    }
    term = text;
    variant.value = "";
    update();
  }
  if (custom) {
    get("Apply").onclick = submit;
    input.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        submit();
      }
    };
  }
  get("Single").onchange = (e) =>
    element.classList.toggle("hlOnly", e.target.checked);
  get("Reset").onclick = () => reset();
  mode.onchange = update;
  variant.onchange = () => {
    term = input.value = "";
    update();
  };
  try {
    const value = localStorage.getItem(preference);
    if (["amber", "cyan", "high"].includes(value)) color.value = value;
  } catch {}
  element.dataset.color = color.value;
  color.onchange = () => {
    element.dataset.color = color.value;
    try {
      localStorage.setItem(preference, color.value);
    } catch {}
  };
  setLabels(labels);
  return {
    element,
    setLabels,
    reset,
    get labels() {
      return active();
    },
    get mode() {
      return mode.value;
    },
  };
}
