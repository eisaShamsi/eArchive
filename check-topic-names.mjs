import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { discover } from "./discovery.js";
import { intentRank } from "./search-intent.js";
import { nameStatements, topicIndex } from "./topic-names.js";

const originalFetch = globalThis.fetch;
const originalNavigator = Object.getOwnPropertyDescriptor(
  globalThis,
  "navigator",
);
Object.defineProperty(globalThis, "navigator", {
  value: { onLine: true },
  configurable: true,
});
const statement = (value, rank = "normal", time) => ({
  mainsnak: { datavalue: { value } },
  rank,
  qualifiers: { P582: time ? [{ datavalue: { value: { time } } }] : [] },
});
const names = nameStatements({
  claims: {
    P1448: [
      statement(
        { text: "Former official name" },
        "normal",
        "+1985-00-00T00:00:00Z",
      ),
      statement({ text: "New name" }),
    ],
    P1477: [
      statement({ text: "Birth name" }),
      statement({ text: "Rejected name" }, "deprecated"),
    ],
    P742: [statement("Pen name")],
    P1365: [statement({ text: "Separate predecessor" })],
    P1566: [statement("12345"), statement("../xx")],
  },
});
assert.deepEqual(names, {
  historical: ["Former official name"],
  originals: ["Birth name", "Pen name"],
  official: ["New name"],
  geonames: ["12345"],
});
const index = topicIndex({
  Q1: { en: ["Same"], fr: ["Un"] },
  Q2: { en: ["Same"], fr: ["Deux"] },
});
assert.ok(index("Same").ambiguous);
assert.equal(index("Deux").labels.en, undefined);
assert.ok(
  Number.isFinite(
    intentRank({ title: "北京市新闻" }, { names: ["北京"], entity: "Q956" }),
  ),
);
assert.equal(
  intentRank(
    { title: "Southern", author: "Cross" },
    { names: ["southern cross"], entity: "Q123" },
  ),
  Infinity,
);
try {
  let api = false;
  globalThis.fetch = async (url) => {
    if (String(url).startsWith("./indices/"))
      return new Response(await readFile("public/" + url));
    if (!api) throw Error("offline");
    const u = new URL(url);
    if (u.hostname.endsWith("wikipedia.org"))
      return Response.json({
        query: {
          pages: [
            {
              ns: 0,
              pageprops:
                u.searchParams.get("titles") === "Mercury"
                  ? { disambiguation: "" }
                  : { wikibase_item: "Q123" },
            },
          ],
        },
      });
    return Response.json({
      entities: {
        Q123: {
          labels: {
            en: { value: "Example academy" },
            ar: { value: "أكاديمية تجريبية" },
            zh: { value: "示例学院" },
          },
          aliases: { en: [{ value: "College of examples" }] },
          claims: {
            P1448: [
              statement(
                { text: "First example school" },
                "normal",
                "+1934-01-01T00:00:00Z",
              ),
            ],
          },
        },
      },
    });
  };
  for (const [term, expected] of [
    ["ابن سينا", "Avicenna"],
    ["ماري كوري", "Marie Curie"],
    ["بومباي", "Mumbai"],
    ["京都", "Kyoto"],
    ["خور المدفق", "Khaur al Madfaq"],
  ]) {
    const plan = await discover(term, "", new AbortController().signal);
    assert.ok(plan.aliases.includes(expected), JSON.stringify(plan));
    assert.ok(plan.aliases.length <= 12);
  }
  assert.ok((await discover("عمان")).ambiguous);
  api = true;
  const p = await discover("أكاديمية تجريبية", "chi");
  assert.equal(p.aliases[0], "示例学院");
  assert.ok(p.aliases.includes("College of examples"));
  assert.deepEqual(p.historical, ["First example school"]);
  assert.equal(
    (await discover("تاريخ أكاديمية تجريبية", "")).phrases.includes(
      "history of First example school",
    ),
    true,
  );
  assert.deepEqual((await discover("Mercury")).aliases, []);
} finally {
  globalThis.fetch = originalFetch;
  if (originalNavigator)
    Object.defineProperty(globalThis, "navigator", originalNavigator);
  else delete globalThis.navigator;
}
console.log(
  "Verified multilingual labels, literal historical names, disambiguation and offline lookup",
);
