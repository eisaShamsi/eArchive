const day = 86400;
const goal = 1_000_000;
const fmt = (n) => n.toLocaleString("en-US");
const sources = {
  PG: "مشروع غوتنبرغ",
  BL: "المكتبة البريطانية",
  FRUS: "الوثائق الدبلوماسية الأمريكية",
  IA: "أرشيف الإنترنت، بما فيه بومباي",
  AGDA: "الأرشيف الرقمي للخليج العربي",
  shahid: "شاهد",
  link: "روابط المقتنيات والبرامج",
  cc: "الدساتير",
  wh: "التراث العالمي",
  un: "الأمم المتحدة",
};
// Snapshot at the first activity publication (activity branch, commit 586fcb0).
export const baseline = Date.parse("2026-12-25T16:19:56Z") / 1000;
export function measure({ through, batches }, cutoff = baseline) {
  if (
    !Number.isSafeInteger(through) ||
    through <= 0 ||
    !Array.isArray(batches) ||
    !batches.length
  )
    throw Error();
  const totals = Array(7).fill(0),
    current = new Map();
  let excluded = 0;
  for (const [time, counts] of batches) {
    if (!Number.isSafeInteger(time) || time <= 0 || time > through)
      throw Error();

    const period = Math.floor((through - time) / day);
    if (period >= 7) continue;
    for (const [source, count] of Object.entries(counts)) {
      if (!Number.isSafeInteger(count) || count < 0) throw Error();
      if (time <= cutoff) {
        if (period === 0) excluded += count;
        continue;
      }
      totals[period] += count;
      if (!period) current.set(source, (current.get(source) || 0) + count);
    }
  }
  return {
    totals,
    current,
    excluded,
    complete: Math.max(0, Math.min(7, Math.floor((through - cutoff) / day))),
  };
}
export async function showActivity(panel, backup) {
  let data = backup,
    remote = false;
  try {
    const res = await fetch(
      "https://raw.githubusercontent.com/eisaShamsi/eArchive/activity/daily.json",
      {
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!res.ok) throw Error();
    const live = await res.json();
    measure(live);
    if (live.through >= data.through) {
      data = live;
      remote = true;
    }
  } catch {}
  const { totals, current, complete, excluded } = measure(data);
  const n = totals[0],
    remaining = goal - n;
  const date = new Date(data.through * 1000).toLocaleString("ar-AE-u-nu-latn", {
    timeZone: "Asia/Dubai",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const stale = !remote || Date.now() / 1000 - data.through > 5400;
  const rows = [...current]
    .sort((a, b) => b[1] - a[1])
    .map(
      ([id, count]) =>
        "<li>" +
        (Object.hasOwn(sources, id) ? sources[id] : "مصادر أخرى") +
        " <bdi>" +
        fmt(count) +
        "</bdi></li>",
    )
    .join("");
  const open = panel.querySelector("details")?.open;
  panel.innerHTML = `<div class="activityHeader"><h3>السجلات الجديدة خلال آخر 24 ساعة دون التأسيس</h3><small>${stale ? "بيانات سابقة · " : ""}حتى ${date} بتوقيت الإمارات</small></div>
 <div class="activityValue"><bdi>${fmt(n)}</bdi> سجل جديد <span>من هدف يومي قدره 1,000,000</span></div>
 <progress aria-label="نسبة تحقيق الهدف اليومي" max="${goal}" value="${Math.min(goal, n)}"></progress>
 <div class="activityHeader"><strong>${((n * 100) / goal).toFixed(2)}٪ · ${remaining > 0 ? "المتبقي " + fmt(remaining) : remaining === 0 ? "تحقّق الهدف" : "فوق الهدف بـ " + fmt(-remaining)}</strong>
 <span>الـ24 ساعة السابقة · ${complete >= 2 ? fmt(totals[1]) : "القياس غير مكتمل"}</span></div>
 <p>${!complete ? "لم تكتمل أول 24 ساعة منذ بدء القياس في 25 ديسمبر 2026، الساعة 8:19:56 مساءً بتوقيت الإمارات." : "تحقّق الهدف في " + totals.slice(0, complete).filter((x) => x >= goal).length + " من آخر " + complete + " فترات مكتملة، مدة كل منها 24 ساعة."}</p>
 ${excluded ? `<p>إجمالي الفترة <bdi>${fmt(n + excluded)}</bdi> · استُبعد من الهدف <bdi>${fmt(excluded)}</bdi> سجلًا من رصيد التأسيس.</p>` : ""}
 <details ${open ? "open" : ""}><summary>توزيع السجلات وطريقة الحساب</summary><ul>${rows}</ul>
 <p>نحسب أول ظهور لكل معرّف بعد أول لقطة للعدّاد في 25 ديسمبر 2026، الساعة 8:19:56 مساءً بتوقيت الإمارات. يشمل ذلك مجموعات جديدة تُضاف لاحقًا. لا نعدّ تحديثاته أو الصفحات المصوّرة سجلات جديدة. قد يحمل العمل نفسه معرّفات مختلفة لدى أكثر من مصدر. تضم وثائق المجلدات سجلات مستقلة عند وجود معرّف لكل وثيقة.</p></details>`;
}
