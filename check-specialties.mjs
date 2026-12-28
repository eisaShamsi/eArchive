import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { search } from "./sources.js";
import { specialties, suggestions } from "./specialties.js";
import { endpoint, supports } from "./research.js";
import collections from "./collections.json" with { type: "json" };
const old = globalThis.fetch;
try {
  globalThis.fetch = async (url) => {
    if (url === "./indices/international.bin")
      return new Response(readFileSync("public/indices/international.bin"));
    if (String(url).startsWith("https://archive.org/wayback/available?"))
      return Response.json({
        archived_snapshots: {
          closest: {
            available: true,
            timestamp: "20000229081855",
            url: "http://web.archive.org/web/20000229081855/http://www.uae.gov.ae/",
          },
        },
      });
    throw Error("offline");
  };
  const run = (scope, q, allowed, kind = "international") =>
    search({ kind, name: kind }, q, new AbortController().signal, "", {
      scope,
      page: 1,
      allowed,
    });
  const charts = await run("genealogy", "Dinzenhofer", new Set(["familyhistorylibrary"]));
  assert.ok(charts.items.some(item => item.refs[0][1].endsWith("/28genealogischet00dinz")));
  const familyQuery = new URL(endpoint("archive", "test", "test", { scope: "genealogy", page: 1 })).searchParams.get("q");
  assert.match(familyQuery, /genealogical chart/);
  assert.match(familyQuery, /image/);
  assert.equal(Object.keys(specialties).length, 15);
  for (const scope of Object.keys(specialties)) {
    assert.ok(supports("international", scope) && supports("archive", scope));
    const url = new URL(
      endpoint("archive", "test", "test", { scope, page: 1 }),
    );
    assert.match(url.searchParams.get("q"), /mediatype:/);
    const ids = new Set(
      Object.keys(collections).filter((k) => collections[k][2] === scope),
    );
    assert.ok(ids.size > 0);
    let n = 0;
    for (const q of suggestions[scope]) {
      const { items } = await run(scope, q, ids);
      n += items.length;
      for (const x of items) {
        assert.equal(x.format, scope);
        assert.match(x.refs[0][1], /^https:\/\/archive\.org\/details\//);
      }
    }
    console.log(scope, n);
    assert.ok(n > 0, scope);
  }
  assert.equal(
    (await run("patents", "إديسون", new Set(["usgs_co"]))).items.length,
    0,
  );
  assert.match(
    (await run("webhistory", "uae.gov.ae", null, "wayback")).items[0]
      .refs[0][1],
    /^https:\/\/web.archive.org\/web\/2000/,
  );
} finally {
  globalThis.fetch = old;
}
