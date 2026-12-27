import { toRIS } from "./bibliography.js";

export function referenceButton(records, label = "تنزيل المراجع") {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "exportReferences";
  button.textContent = label + " (RIS) · " + records.length;
  button.title =
    "المراجع المتاحة بعد التصفية، دون تكرار المعرّف أو عدّ صور الصفحات";
  button.disabled = !records.length;
  button.onclick = () => {
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(
      new Blob([toRIS(records)], {
        type: "application/x-research-info-systems;charset=utf-8",
      }),
    );
    anchor.download = "eArchive-references.ris";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
  };
  return button;
}
