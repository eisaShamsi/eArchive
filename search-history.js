import { targetNames } from "./targets.js";
import { describe } from "./advanced.js";
import { createStore, set, del, values } from "idb-keyval";
import { scopes } from "./research.js";
import { esc } from "./sources.js";
let db;
export const records = [];
export function keyFor({
  q,
  usedOnly,
  gradeFilter,
  sellerFilter,
  scope,
  language,
  work,
  advanced,
}) {
  return JSON.stringify([
    q.trim().replace(/\s+/g, " ").toLowerCase(),
    usedOnly,
    gradeFilter,
    sellerFilter,
    ...(scope && (scope !== "all" || language)
      ? [scope, language || "", work || ""]
      : []),
    ...(advanced && Object.keys(advanced).length ? [advanced] : []),
  ]);
}
export async function initializeHistory() {
  try {
    db = createStore("eArchive-searches", "saved");
    records.push(
      ...(await values(db)).sort(
        (a, b) => Date.parse(b.time) - Date.parse(a.time),
      ),
    );
  } catch {
    db = null;
  }
}
export async function saveSearch(state, results) {
  const key = keyFor(state);
  const record = {
    ...state,
    time: new Date().toISOString(),
    key,
    results: JSON.parse(JSON.stringify(results)),
  };
  if (!db) throw Error();
  await set(key, record, db);
  const index = records.findIndex((item) => item.key === key);
  if (index >= 0) records.splice(index, 1);
  records.unshift(record);
}
export async function forgetSearch(record) {
  await del(record.key, db);
  records.splice(records.indexOf(record), 1);
}
export function historyPanel(stamp) {
  return `<section class="history"><h3>عمليات البحث المحفوظة (${records.length})</h3>
 ${
   records.length
     ? records
         .map(
           (r, i) => `<div class="historyEntry">
 <button class="openSearch" data-open-search="${i}"><bdi>${esc(r.q)}</bdi>
 <small>${esc([r.usedOnly ? "مستعمل" : scopes[r.scope] || "الكل", r.language, describe(r.advanced), targetNames(r.advanced), r.gradeFilter, r.sellerFilter, r.results.length + " نتيجة", stamp(r.time)].filter(Boolean).join(" · "))}</small></button>
 <div><button data-update-search="${i}">تحديث النتائج</button><button data-delete-search="${i}">حذف</button></div></div>`,
         )
         .join("")
     : "<p>اختر «حفظ البحث» من صفحة النتائج للرجوع إليه هنا.</p>"
 }
 </section><h3>الكتب والمطبوعات المحفوظة</h3>`;
}
