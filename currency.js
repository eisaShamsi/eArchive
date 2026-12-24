import snapshot from "./rates.json";
export const currencies = Object.keys(snapshot.rates);
const labels = new Intl.DisplayNames(["ar"], { type: "currency" });
export const choices = Object.fromEntries(
  currencies.map((c) => [c, labels.of(c) + " · " + c]),
);
let fx = snapshot;
try {
  const cache = JSON.parse(localStorage.earRates);
  if (
    cache.date >= snapshot.date &&
    currencies.every(
      (c) => Number.isFinite(cache.rates[c]) && cache.rates[c] > 0,
    )
  )
    fx = cache;
} catch {}
export const rateDate = () => fx.date;
export async function refreshRates() {
  if (!navigator.onLine || fx.date === new Date().toISOString().slice(0, 10))
    return;
  try {
    const res = await fetch("https://api.frankfurter.dev/v2/rates?base=AED", {
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) return;
    const rows = (await res.json()).filter(
      (r) =>
        r.base === "AED" &&
        currencies.includes(r.quote) &&
        Number.isFinite(r.rate) &&
        r.rate > 0,
    );
    const rates = Object.fromEntries(rows.map((r) => [r.quote, r.rate]));
    const date = rows.find((r) => r.quote === "USD")?.date;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      date < fx.date ||
      !currencies.every((c) => rates[c])
    )
      return;
    fx = { date, rates };
    try {
      localStorage.earRates = JSON.stringify(fx);
    } catch {}
    return true;
  } catch {
    return false;
  }
}
export function convert(amount, from, to) {
  if (
    !currencies.includes(from) ||
    !currencies.includes(to) ||
    !Number.isFinite(amount)
  )
    return null;
  return (amount * fx.rates[to]) / fx.rates[from];
}
export function display(amount, code) {
  const digits = ["OMR", "BHD", "KWD", "JOD", "TND"].includes(code)
    ? 3
    : code === "JPY"
      ? 0
      : 2;
  return Number(amount.toFixed(digits)) + " " + code;
}
