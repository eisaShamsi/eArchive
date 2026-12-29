const prefix = "earchive:" + self.registration.scope + ":";
const cacheName = prefix + version;
const root = self.registration.scope;
const assets = new Set(files.map((path) => new URL(path, root).href));
// Download name and page indexes only as needed. A subsequent offline search
// can use the same shards, and a new build invalidates both keys and values.
const lazy = [
  "world-places",
  "pilot",
  "gulf-layout",
  "semantic",
  "name-authority",
].map((name) => new URL("indices/" + name + "/", root).href);
lazy.push(
  new URL("indices/academic-journals.bin", root).href,
  new URL("guides/", root).href,
  new URL("pdf-support/", root).href,
  // Both the reader and the reference importer load the shared PDF.js chunk.
  new URL("assets/pdf-", root).href,
);
const onDemand = (url) => lazy.some((prefix) => url.startsWith(prefix));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll(
          [...assets]
            .filter((url) => !onDemand(url))
            .map((url) => new Request(url, { cache: "reload" })),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  url.search = "";
  url.hash = "";
  const key = url.href === root ? root + "index.html" : url.href;
  if (!assets.has(key)) return;
  if (event.request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(event.request, { cache: "no-cache" });
          if (response.ok) return response;
        } catch {}
        const cache = await caches.open(cacheName);
        return (await cache.match(key)) || Response.error();
      })(),
    );
    return;
  }
  event.respondWith(
    caches.open(cacheName).then(async (cache) => {
      const hit = await cache.match(key);
      if (hit) return hit;
      const response = await fetch(event.request);
      if (response.ok && onDemand(key))
        await cache.put(key, response.clone()).catch(() => {});
      return response;
    }),
  );
});
