import snapshot from "./rates.json";
export const currencies = Object.keys(snapshot.rates);
const labels = new Intl.DisplayNames(["ar"], { type: "currency" });
// ISO codes remain the keys for rates, saved settings and provider data.
const symbols = {
  AED: "\u20C3",
  SAR: "\u20C1",
  OMR: "\u20C4",
  KWD: "د.ك.",
  BHD: "د.ب.",
  QAR: "ر.ق.",
  USD: "$",
  EUR: "€",
  GBP: "£",
  EGP: "ج.م.",
  MAD: "د.م.",
  JOD: "د.أ.",
  INR: "₹",
  CAD: "CA$",
  AUD: "AU$",
  JPY: "JP¥",
  TRY: "₺",
  CHF: "CHF",
  CNY: "CN¥",
  SEK: "kr",
  MXN: "MX$",
  BRL: "R$",
  SGD: "S$",
  PLN: "zł",
  ZAR: "R",
  PKR: "Rs",
  IQD: "د.ع.",
  DZD: "د.ج.",
  TND: "د.ت.",
  LBP: "ل.ل.",
  MYR: "RM",
};
function symbol(code) {
  if (Object.hasOwn(symbols, code)) return symbols[code];
  if (!/^[A-Z]{3}$/.test(code)) return code;
  return (
    new Intl.NumberFormat("en", { style: "currency", currency: code })
      .formatToParts(1)
      .find((p) => p.type === "currency")?.value || code
  );
}
export const choices = Object.fromEntries(
  currencies.map((c) => [
    c,
    labels.of(c) + " · " + "\u2068" + symbol(c) + "\u2069",
  ]),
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
  const mark = symbol(code);
  const value = Number(amount.toFixed(digits));
  return /[ء-ي]/.test(mark) || ["SEK", "PLN"].includes(code)
    ? value + " " + mark
    : mark + " " + value;
}
