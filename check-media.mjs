import assert from "node:assert/strict";
import { mediaScopes, mediaExamples } from "./media.js";
import { supports, endpoint } from "./research.js";
import { search } from "./sources.js";
for (const scope of Object.keys(mediaScopes)) {
  assert.ok(mediaExamples[scope].length && supports("archive", scope));
  const query = new URL(
    endpoint("archive", "test", "test", {
      scope,
      page: 1,
      from: 1980,
      to: 1990,
    }),
  ).searchParams.get("q");
  assert.ok(query.includes("year:[1980 TO 1990]"));
  assert.ok(
    query.includes(
      "mediatype:" +
        ({
          audio: "audio",
          radio: "audio",
          television: "movies",
          video: "movies",
          photograph: "image",
        }[scope] || "texts"),
    ),
  );
}
assert.ok(!supports("agda", "radio") && supports("agda", "audio"));
assert.ok(!supports("nasa", "television") && supports("commons", "plans"));
const realFetch = globalThis.fetch;
try {
  const run = (kind, scope) =>
    search({ kind, name: kind }, "طائرة", new AbortController().signal, "", {
      scope,
      page: 2,
    });
  globalThis.fetch = async (url) => {
    const { hostname, searchParams: p } = new URL(url);
    if (hostname === "commons.wikimedia.org") {
      assert.equal(p.get("sroffset"), "20");
      assert.match(p.get("srsearch"), /aircraft.*blueprint/);
      return Response.json({
        query: { search: [{ title: "File:Plane drawing.svg" }] },
        continue: { sroffset: 40 },
      });
    }
    if (hostname === "images-api.nasa.gov") {
      assert.equal(p.get("media_type"), "video");
      return Response.json({
        collection: {
          items: [
            {
              data: [{ media_type: "video", title: "Flight", nasa_id: "ABC" }],
            },
          ],
          metadata: { total_hits: 21 },
        },
      });
    }
    assert.match(p.get("q"), /mediatype:audio.*طائرة.*aircraft.*oldtimeradio/);
    return Response.json({
      response: {
        docs: [{ identifier: "radio-test", title: "BBC" }],
        numFound: 50,
      },
    });
  };
  for (const [kind, scope, url, more] of [
    [
      "commons",
      "plans",
      "https://commons.wikimedia.org/wiki/File%3APlane_drawing.svg",
      true,
    ],
    ["nasa", "video", "https://images.nasa.gov/details/ABC", false],
    ["archive", "radio", "https://archive.org/details/radio-test", true],
  ]) {
    const result = await run(kind, scope);
    assert.equal(result.items[0].refs[0][1], url);
    assert.equal(result.items[0].format, scope);
    assert.equal(result.more, more);
  }
} finally {
  globalThis.fetch = realFetch;
}
