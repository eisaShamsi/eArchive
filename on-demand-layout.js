import { archiveLayoutFile } from "./archive-downloads.js";
import { linkImages } from "./page-layout.js";

// Keep parser work off the UI thread, and never send the researcher's words
// to an external search endpoint or even to the XML parser.
export async function liveLayout(volume, signal) {
  const file = await archiveLayoutFile(volume.id, signal);
  if (!file) return;
  const res = await fetch(file.url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (
    !res.ok ||
    !res.body ||
    Number(res.headers.get("content-length")) > 32000000
  ) {
    await res.body?.cancel();
    return;
  }
  signal.throwIfAborted();
  const worker = new Worker(new URL("./djvu-worker.js", import.meta.url), {
    type: "module",
  });
  let abort;
  try {
    const book = await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      worker.onmessage = (e) => resolve(e.data);
      worker.onerror = () => reject(Error("Cannot load OCR"));
      worker.postMessage(
        { stream: res.body, bytes: file.size, pages: volume.images },
        [res.body],
      );
    });
    if (!book) return;
    const { pages, vocabulary, buffer } = book;
    return linkImages(
      {
        pages,
        view: new DataView(buffer),
        live: true,
        lookup: async (terms) =>
          new Map(
            terms
              .filter((t) => vocabulary.has(t))
              .map((t) => [t, vocabulary.get(t)]),
          ),
      },
      volume.id,
    );
  } finally {
    worker.terminate();
    signal.removeEventListener("abort", abort);
  }
}
