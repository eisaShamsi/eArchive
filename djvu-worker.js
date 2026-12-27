import { extractLayout } from "./djvu-layout.js";
self.onmessage = async ({ data }) => {
  try {
    const book = await extractLayout(data.stream, data.bytes, data.pages);
    self.postMessage(book, [book.buffer]);
  } catch {
    self.postMessage(null);
  }
};
