import { validLocatorValue } from "./locator-value.js";
// The index is always the position in the linked document. A project can
// contain extra items and may have been reordered since export.
export function locatorEditor({ el, t, text, onChange }) {
  const editor = el("locatorEditor"),
    ref = el("locatorRef"),
    kind = el("locatorKind"),
    value = el("locatorValue"),
    reset = el("resetMarks");
  let originals = [],
    marks = [];
  kind.replaceChildren(
    ...Array.from(el("label").options, (option) => option.cloneNode(true)),
  );
  function changed(i) {
    return (
      marks[i].label !== originals[i].label ||
      marks[i].value !== originals[i].value
    );
  }
  function select() {
    const i = ref.selectedIndex;
    if (i < 0) return;
    const original = originals[i];
    value.setCustomValidity("");
    kind.value = marks[i].label;
    value.value = marks[i].value;
    el("originalMark").textContent =
      text("originalMark") +
      " · " +
      t(original.label) +
      " " +
      (original.value || "—");
  }
  function update() {
    const i = ref.selectedIndex;
    if (i < 0) return;
    value.setCustomValidity("");
    marks[i] = { label: kind.value, value: value.value.trim() };
    ref.options[i].textContent = optionTitle(i);
    reset.disabled = !marks.some((_, index) => changed(index));
    onChange();
  }
  function optionTitle(i) {
    return (changed(i) ? "• " : "") + (i + 1) + " · " + originals[i].title;
  }
  function populate() {
    const i = ref.selectedIndex;
    marks = originals.map(({ label, value }) => ({ label, value }));
    ref.replaceChildren(
      ...originals.map(
        (_, index) => new Option(optionTitle(index), String(index)),
      ),
    );
    ref.selectedIndex = i >= 0 && i < marks.length ? i : 0;
    reset.disabled = true;
    select();
  }
  function clear() {
    originals = [];
    marks = [];
    editor.hidden = true;
    editor.open = false;
    ref.replaceChildren();
    value.value = "";
    el("originalMark").textContent = "";
  }
  function show(locators) {
    if (!locators?.length) {
      clear();
      return;
    }
    if (editor.hidden) {
      originals = locators;
      populate();
      editor.hidden = false;
    }
  }
  function valid() {
    const invalid = marks.findIndex((m) => !validLocatorValue(m.value));
    if (invalid < 0) return true;
    editor.open = true;
    ref.selectedIndex = invalid;
    select();
    value.setCustomValidity(text("invalidMark"));
    value.reportValidity();
    return false;
  }
  ref.onchange = select;
  kind.onchange = value.oninput = update;
  reset.onclick = () => {
    populate();
    onChange();
  };
  return {
    clear,
    show,
    select,
    valid,
    edits: () => (reset.disabled || editor.hidden ? undefined : marks),
  };
}
