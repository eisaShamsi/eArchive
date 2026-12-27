import assert from "node:assert/strict";
import {
  catalogueRequest,
  pausedUntil,
  retryTime,
} from "./catalogue-request.js";

const initial = Date.UTC(2026, 0, 1);
assert.equal(retryTime("42", initial, 429), initial + 42000);
assert.equal(
  retryTime("Thu, 01 Jan 2026 00:00:03 GMT", initial, 503),
  initial + 3000,
);
assert.equal(retryTime(null, initial, 429), initial + 60000);
assert.equal(retryTime("invalid", initial, 503), 0);
assert.equal(retryTime("0", initial, 429), initial);

const originalFetch = globalThis.fetch,
  now = Date.now;
const sent = [];
try {
  let clock = initial;
  Date.now = () => clock;
  globalThis.fetch = async (name) => {
    sent.push(name);
    if (name === "quota")
      return new Response("", { status: 429, headers: { "Retry-After": "3" } });
    if (name === "maintenance")
      return new Response("", { status: 503, headers: { "Retry-After": "6" } });
    return Response.json({ name });
  };
  const send = (name, kind = "google", signal) =>
    catalogueRequest(kind, name, { signal });
  const failures = await Promise.allSettled(
    ["quota", "alias", "another"].map((name) => send(name)),
  );
  for (const result of failures) {
    assert.equal(result.status, "rejected");
    assert.equal(result.reason.retryAt, initial + 3000);
  }
  assert.deepEqual(sent, ["quota"]);
  assert.deepEqual(await send("available", "crossref"), { name: "available" });
  assert.equal(pausedUntil("google"), initial + 3000);
  clock += 3000;
  assert.equal(pausedUntil("google"), 0);
  const controller = new AbortController();
  const obsolete = send("obsolete", "google", controller.signal);
  controller.abort();
  await assert.rejects(obsolete, { name: "AbortError" });
  assert.deepEqual(await send("later"), { name: "later" });
  assert.deepEqual(sent, ["quota", "available", "later"]);
  await assert.rejects(send("maintenance", "datacite"), /503/);
  await assert.rejects(send("other", "datacite"), /503/);
  assert.equal(sent.at(-1), "maintenance");
  // Independent custom APIs must not share quota failures.
  await assert.rejects(send("quota", "json"), /429/);
  assert.equal((await send("second", "json")).name, "second");
  clock += 6000;
  assert.equal((await send("restored", "datacite")).name, "restored");
} finally {
  Date.now = now;
  globalThis.fetch = originalFetch;
}
console.log(
  "Retry-After, quota isolation, alias pacing and cancellation passed.",
);
