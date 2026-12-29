// Read ordinary, single-disk DOCX ZIPs. Nothing is extracted to the filesystem.
// Validate both headers and the actual inflated length before handing XML to
// the reader. A forged uncompressed size must not truncate an existing part.
import { Inflate } from "fflate";

export const maxPacked = 20 * 1024 * 1024;
export const maxExpanded = 64 * 1024 * 1024;

export function check(ok, code = "invalid") {
  if (!ok) throw Error(code);
}

const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let n = i;
  for (let b = 0; b < 8; b++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
function crc(bytes) {
  let n = -1;
  for (const b of bytes) n = table[(n ^ b) & 255] ^ (n >>> 8);
  return ~n >>> 0;
}

function expand(input, size) {
  const data = new Uint8Array(size);
  let offset = 0;
  const inflater = new Inflate((block) => {
    check(offset + block.length <= size);
    data.set(block, offset);
    offset += block.length;
  });
  // Limit each inflation step even for highly compressible streams.
  for (let i = 0; i < input.length; i += 4096) {
    inflater.push(input.subarray(i, i + 4096), i + 4096 >= input.length);
  }
  check(offset === size && input.length);
  return data;
}

export function readParts(input) {
  check(input.length >= 22);
  check(input.length <= maxPacked, "tooLarge");
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const u16 = (i) => view.getUint16(i, true),
    u32 = (i) => view.getUint32(i, true);
  const nameAt = (i, n) =>
    new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      input.subarray(i, i + n),
    );
  check(u32(0) !== 0xe011cfd0, "protected"); // encrypted OOXML in a compound file
  check(u32(0) === 0x04034b50);
  let end = input.length - 22;
  while (end > 0 && input.length - end <= 65557 && u32(end) !== 0x06054b50)
    end--;
  check(
    end > 0 &&
      u32(end) === 0x06054b50 &&
      end + 22 + u16(end + 20) === input.length,
  );
  const count = u16(end + 10),
    start = u32(end + 16);
  check(count <= 4096, "tooLarge");
  check(
    !u32(end + 4) && count === u16(end + 8) && start + u32(end + 12) === end,
  );

  const files = Object.create(null),
    seen = new Set();
  let cursor = start,
    total = 0,
    packed = 0;
  for (let i = 0; i < count; i++) {
    check(u32(cursor) === 0x02014b50 && !u16(cursor + 34));
    const flags = u16(cursor + 8),
      method = u16(cursor + 10),
      checksum = u32(cursor + 16);
    const len = u32(cursor + 20),
      size = u32(cursor + 24),
      n = u16(cursor + 28),
      local = u32(cursor + 42);
    check(!(flags & ~0x080e), "protected");
    check(method === 8 || (method === 0 && size === len));
    total += size;
    packed += len;
    check(total <= maxExpanded && packed <= maxPacked, "tooLarge");
    check(n && n <= 1024);
    const name = nameAt(cursor + 46, n);
    cursor += 46 + n + u16(cursor + 30) + u16(cursor + 32);
    const key = decodeURIComponent(name).normalize("NFC").toLowerCase();
    check(
      !seen.has(key) &&
        !key.startsWith("/") &&
        !key.includes("//") &&
        !/[\\:\p{Cc}]/u.test(key) &&
        !key
          .split("/")
          .some((s) => s === "." || s === ".." || s === "__proto__"),
    );
    seen.add(key);
    check(
      !/(^|\/)(?:_xmlsignatures|activex|vbaproject[^/]*|vbadata\.xml)(?:\/|$)/i.test(
        key,
      ),
      "protected",
    );
    check(
      cursor <= end &&
        u32(local) === 0x04034b50 &&
        u16(local + 6) === flags &&
        u16(local + 8) === method,
    );
    check(u16(local + 26) === n && nameAt(local + 30, n) === name);
    if (!(flags & 8))
      check(
        u32(local + 14) === checksum &&
          u32(local + 18) === len &&
          u32(local + 22) === size,
      );
    const at = local + 30 + n + u16(local + 28);
    check(at + len <= start);
    const compressed = input.subarray(at, at + len);
    const data = method === 0 ? compressed : expand(compressed, size);
    check(crc(data) === checksum);
    files[name] = data;
  }
  check(cursor === end);
  return files;
}
