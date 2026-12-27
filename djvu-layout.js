// Read only the OCR text layer and its own coordinates. The document's URLs,
// page names, entities and XML stylesheets are never followed.
import { SaxesParser } from "saxes";
const letters = /[\p{L}\p{N}]+/gu;
export async function extractLayout(stream, expectedBytes, expectedPages) {
  const parser = new SaxesParser();
  const pages = [],
    vocabulary = new Map();
  const invalid = () => {
    throw Error("Invalid DjVu layout");
  };
  let width = 0,
    height = 0,
    off = 0,
    count = 0,
    word = null,
    initial = true,
    total = 0,
    depth = 0;
  let data = new DataView(new ArrayBuffer(65536));
  parser.on("doctype", (v) => {
    if (v.trim() !== "DjVuXML") invalid();
  });
  parser.on("opentag", ({ name, attributes: a }) => {
    if (++depth > 80) invalid();
    if (name === "OBJECT") {
      if (width || pages.length >= 20000) invalid();
      width = Number(a.width);
      height = Number(a.height);
      if (
        ![width, height].every(
          (v) => Number.isInteger(v) && v > 0 && v <= 65535,
        )
      )
        invalid();
      count = 0;
      initial = true;
    }
    if (name === "LINE") initial = true;
    if (name === "WORD") {
      if (!width || word) invalid();
      word = {
        coords: (a.coords || "").split(",").slice(0, 4).map(Number),
        text: "",
      };
    }
  });
  const append = (s) => {
    if (word) {
      word.text += s;
      if (word.text.length > 65536) invalid();
    }
  };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", ({ name }) => {
    depth--;
    if (name === "OBJECT") {
      if (!width || word) invalid();
      pages.push({
        page: pages.length + 1,
        w: width,
        h: height,
        count,
        off: off - count * 12,
      });
      width = height = 0;
    }
    if (name !== "WORD") return;
    const { coords, text } = word;
    word = null;
    const [x, b, r, y] = coords;
    if (
      coords.length !== 4 ||
      !coords.every(Number.isInteger) ||
      !(x >= 0 && y >= 0 && x < r && y < b && r <= width && b <= height)
    ) {
      initial = true;
      return;
    }
    const terms = text
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\p{M}ـ]/gu, "")
      .replace(/ى/g, "ي")
      .replace(/[٠-٩]/g, (n) => "٠١٢٣٤٥٦٧٨٩".indexOf(n))
      .match(letters);
    for (const t of terms || []) {
      if (t.length > 70) continue;
      if (!vocabulary.has(t)) vocabulary.set(t, vocabulary.size);
      if (vocabulary.size > 250000 || off >= 12000000) invalid();
      if (off + 12 > data.byteLength) {
        const tmp = new Uint8Array(data.byteLength * 2);
        tmp.set(new Uint8Array(data.buffer));
        data = new DataView(tmp.buffer);
      }
      data.setUint32(off, vocabulary.get(t) | (initial ? 0x80000000 : 0), true);
      data.setUint16(off + 4, x, true);
      data.setUint16(off + 6, y, true);
      data.setUint16(off + 8, r - x, true);
      data.setUint16(off + 10, b - y, true);
      off += 12;
      count++;
      initial = false;
    }
  });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const reader = stream.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > expectedBytes || total > 32000000) invalid();
      parser.write(decoder.decode(value, { stream: true }));
    }
    parser.write(decoder.decode()).close();
  } catch (e) {
    await reader.cancel();
    throw e;
  }
  if (
    !off ||
    total !== expectedBytes ||
    (expectedPages && expectedPages !== pages.length)
  )
    invalid();
  return {
    pages: pages.filter((p) => p.count),
    vocabulary,
    buffer: data.buffer.slice(0, off),
  };
}
