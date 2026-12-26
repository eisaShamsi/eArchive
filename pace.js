// Published BL increments from the catalogues branch, before automatic sampling.
const seed = [
  [1798132798, 0], // Before the first public catalogue (baeaa29).
  [1798132799, 2000],
  [1798132848, 2500],
  [1798133018, 10000],
  [1798133106, 11000],
  [1798135377, 61000],
  [1798139372, 64000],
  [1798141111, 114000],
  [1798147409, 164000],
];
const number = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
// Reserve the endpoints for zero records and a fully matched source total.
export function completionLabel(percent) {
  const rounded = Number(percent.toFixed(2));
  if (rounded === 100 && percent < 100) return ">99.99%";
  if (rounded === 0 && percent > 0) return "<0.01%";
  return rounded + "%";
}

export function pace(r, now = Date.now() / 1000) {
  let speed = "—",
    eta = "—";
  if (r.kind === "live" || r.kind === "link") return { speed, eta };
  const done = r.kind === "done";
  eta = done ? "مكتمل" : !r.total ? "الإجمالي مجهول" : "بانتظار قياسات";
  if (r.seconds > 0 && r.count > 0) {
    const rate = r.count / r.seconds;
    speed =
      number(rate < 1 ? rate * 60 : rate) +
      " " +
      (r.pages ? "صفحة" : "سجل") +
      (rate < 1 ? "/دقيقة" : "/ث");
  }
  if (r.scanFinished && !done) return { speed, eta: "انتهى المسح" };
  if (!r.incremental || done) return { speed, eta };
  const history = r.samples || [];
  const samples = [...seed, ...history.filter((x) => x[0] > seed.at(-1)[0])];
  const [end, count] = samples.at(-1),
    [start, first] = samples.findLast(([t]) => t <= now - 86400) || samples[0];
  if (count !== r.count || now < end - 300) return { speed, eta };
  if (now - end >= 86400) return { speed: "0 سجل/يوم", eta: "القياس قديم" };
  if (end <= start) return { speed, eta };
  const delta = count - first;
  if (delta <= 0) return { speed: "لا تقدّم صافٍ", eta: "غير محدد" };
  // Count published additions only, without extrapolating a partial first day.
  const rate = delta / 86400;
  speed = number(rate * 86400) + " سجل/يوم";
  if (r.total > r.count) {
    const finish = now + (r.total - r.count) / rate;
    eta =
      finish <= now
        ? "بانتظار تحديث"
        : "نحو " +
          new Date(finish * 1000).toLocaleDateString("ar-AE", {
            timeZone: "Asia/Dubai",
            year: "numeric",
            month: "short",
            day: "numeric",
          }) +
          " · " +
          new Intl.NumberFormat("ar-AE", {
            style: "unit",
            unit: finish - now > 86400 ? "day" : "hour",
            unitDisplay: "long",
          }).format(
            Math.ceil((finish - now) / (finish - now > 86400 ? 86400 : 3600)),
          );
  }
  return { speed, eta };
}
