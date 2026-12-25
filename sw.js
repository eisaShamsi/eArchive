const version = "2a536284a7df5886";
const files = ["0.jpg","1.jpg","10.jpg","11.jpg","2.jpg","3.jpg","4.jpg","5.jpg","6.jpg","7.jpg","719.webp","8.jpg","9.jpg","app.webmanifest","assets/amiri-arabic-700-normal-D8FrblyB.woff2","assets/amiri-arabic-700-normal-dUd6sHq-.woff","assets/amiri-latin-700-normal-BH9dHmOv.woff","assets/amiri-latin-700-normal-DIjoEGk6.woff2","assets/amiri-latin-ext-700-normal-ByFuOT8o.woff2","assets/amiri-latin-ext-700-normal-Ck-lxu84.woff","assets/dist-C01fYkQH.js","assets/domains-CmqLvYlV.webp","assets/index-D9jO7_0g.js","assets/index-Dzx_ZgZt.css","assets/vazirmatn-arabic-wght-normal-Cafbb7Zc.woff2","assets/vazirmatn-latin-ext-wght-normal-tDTa1Fj6.woff2","assets/vazirmatn-latin-wght-normal-BFexNX-K.woff2","assets/world-sQCLYTLo.js","atlas.webp","fonts/DubaiW23-Bold.woff2","fonts/DubaiW23-Light.woff2","fonts/DubaiW23-Medium.woff2","fonts/DubaiW23-Regular.woff2","fonts/currency.woff2","fonts/dubai.css","hero.webp","icon-180.png","icon-192.png","icon-512.png","index.html","indices/agda.bin","indices/british.bin","indices/globalDocs.bin","indices/holdings.bin","indices/international.bin","indices/ocr-20261225.bin","indices/programmes.bin","indices/reading.bin","indices/shahid.bin","indices/stations.bin","reading.html","redirect.html","search-mark.svg","search.html","uae.png"];
const prefix = "earchive:" + self.registration.scope + ":";
const cacheName = prefix + version;
const root = self.registration.scope;
const assets = new Set(files.map((path) => new URL(path, root).href));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll(
          [...assets].map((url) => new Request(url, { cache: "reload" })),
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
    caches
      .open(cacheName)
      .then(async (cache) => (await cache.match(key)) || fetch(event.request)),
  );
});
