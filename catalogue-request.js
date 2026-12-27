// A search may submit several translated names for the same subject.
// Keep quota state tab-local. Do not store URLs, queries or API keys.
const limits = new Map();
const lanes = new Map([
  ["google", [Promise.resolve()]],
  ["datacite", [Promise.resolve(), Promise.resolve()]],
]);

export function retryTime(header, now, status) {
  const value = header?.trim();
  if (value && /^\d+$/.test(value)) {
    const then = now + Number(value) * 1000;
    if (Number.isSafeInteger(then)) return then;
  } else if (value && /[a-z]/i.test(value)) {
    const then = Date.parse(value);
    if (Number.isFinite(then)) return Math.max(now, then);
  }
  // A cross-origin response may not expose Retry-After to the browser.
  return status === 429 ? now + 60_000 : 0;
}

export function pausedUntil(kind) {
  const until = limits.get(kind)?.until || 0;
  return until > Date.now() ? until : 0;
}

function failure(status, until) {
  return Object.assign(Error(String(status)), { retryAt: until });
}

export function catalogueRequest(kind, url, options) {
  const queue = lanes.get(kind);
  async function fetchData() {
    options.signal?.throwIfAborted();
    const until = pausedUntil(kind);
    if (until) throw failure(limits.get(kind).status, until);
    const response = await fetch(url, options);
    if (response.ok) return response.json();
    const status = response.status;
    if (status !== 429 && status !== 503) throw Error(String(status));
    const next = retryTime(
      response.headers?.get("Retry-After"),
      Date.now(),
      status,
    );
    // User-configured JSON endpoints are independent of each other.
    if (kind !== "json" && next > pausedUntil(kind))
      limits.set(kind, { status, until: next });
    throw failure(status, Math.max(next, pausedUntil(kind)));
  }
  if (!queue) return fetchData();
  // A rejected request must not reject the entire queue. Each queued
  // alias checks cancellation and any newly announced quota before sending.
  const result = queue.shift().then(fetchData);
  queue.push(
    result.then(
      () => {},
      () => {},
    ),
  );
  return result;
}
