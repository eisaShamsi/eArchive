// Explicit snapshot and copy operations only. The caller passes the snapshot
// to the same document-validation worker as a user-selected local DOCX.
import { maxPacked } from "./refresh-zip.js";

const docx =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const sliceSize = 64 * 1024; // Office on iPad also accepts this size.

export function canReadDocument(host) {
  try {
    const office = host?.office;
    const context = office?.context;
    return (
      !!office?.FileType?.Compressed &&
      typeof context?.document?.getFileAsync === "function" &&
      context.requirements.isSetSupported("File", "1.1") === true &&
      context.requirements.isSetSupported("CompressedFile", "1.1") === true
    );
  } catch {
    return false;
  }
}

export function canOpenCopy(host) {
  try {
    return (
      typeof host?.word?.run === "function" &&
      host.office.context.requirements.isSetSupported("WordApi", "1.3") === true
    );
  } catch {
    return false;
  }
}

function check(ok) {
  if (!ok) throw Error("readFailed");
}

// Office's callback API has no cancellation token. Stop waiting immediately
// on abort, but still release a file handle arriving after timeout or abort.
function request(host, start, signal, onLate, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const success = host.office.AsyncResultStatus?.Succeeded ?? "succeeded";
    let settled = false,
      discarded = false;
    const finish = (result) => {
      if (settled) {
        if (discarded && result?.status === success) {
          discarded = false;
          onLate?.(result.value);
        }
        return;
      }
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      if (result?.status === success) resolve(result.value);
      else reject(Error("readFailed"));
    };
    const cancel = () => {
      if (settled) return;
      discarded = true;
      finish();
    };
    const timer = setTimeout(cancel, timeout);
    if (signal?.aborted) return cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      start(finish);
    } catch {
      cancel();
    }
  });
}

function checkSize(size) {
  check(Number.isSafeInteger(size) && size > 0);
  if (size > maxPacked) throw Error("tooLarge");
}
function isDocx(bytes) {
  // Reject text, PDF and encrypted compound files before handing off to
  // the worker. ZIP/CRC, package and linked-field checks happen there.
  return bytes[0] === 80 && bytes[1] === 75 && bytes[2] === 3 && bytes[3] === 4;
}

function readSlice(slice, index, remaining) {
  check(slice?.index === index);
  const { size, data } = slice;
  check(
    Number.isSafeInteger(size) &&
      size > 0 &&
      size <= sliceSize &&
      size <= remaining,
  );
  if (Array.isArray(data)) {
    check(data.length === size);
    for (const value of data)
      check(Number.isInteger(value) && value >= 0 && value <= 255);
    return data;
  }
  check(data?.byteLength === size);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  check(
    ArrayBuffer.isView(data) &&
      (data.BYTES_PER_ELEMENT === 1 || data instanceof DataView),
  );
  return new Uint8Array(data.buffer, data.byteOffset, size);
}

export async function readDocument(host, signal) {
  if (!canReadDocument(host)) throw Error("unavailable");
  const office = host.office;
  const close = (file) =>
    request(host, (done) => file.closeAsync(done), undefined, undefined, 5000);
  const file = await request(
    host,
    (done) =>
      office.context.document.getFileAsync(
        office.FileType.Compressed,
        { sliceSize },
        done,
      ),
    signal,
    (late) => {
      close(late).catch(() => {});
    },
  );
  let bytes;
  let failure;
  try {
    const { size, sliceCount } = file;
    checkSize(size);
    check(
      Number.isSafeInteger(sliceCount) &&
        sliceCount >= Math.ceil(size / sliceSize) &&
        sliceCount <= Math.min(size, maxPacked / sliceSize),
    );
    bytes = new Uint8Array(size);
    let offset = 0;
    for (let i = 0; i < sliceCount; i++) {
      const slice = await request(
        host,
        (done) => file.getSliceAsync(i, done),
        signal,
      );
      const data = readSlice(slice, i, size - offset);
      bytes.set(data, offset);
      offset += data.length;
    }
    check(offset === size && isDocx(bytes));
  } catch (error) {
    failure = error?.message === "tooLarge" ? "tooLarge" : "readFailed";
  } finally {
    try {
      await close(file);
    } catch {
      failure ||= "readFailed";
    }
  }
  if (failure) throw Error(failure);
  check(!signal?.aborted);
  // Do not reuse a private filename, URL or OneDrive path.
  return new File([bytes], "eArchive.docx", { type: docx });
}

function encode(bytes) {
  // Encode full groups of three so padding occurs only in the last chunk.
  const chunk = 3 * 4096,
    parts = [];
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + chunk))));
  }
  return parts.join("");
}

export async function openCopy(host, bytes, signal) {
  if (!canOpenCopy(host)) throw Error("unavailable");
  if (signal?.aborted) throw Error("openFailed");
  if (bytes?.byteLength > maxPacked) throw Error("tooLarge");
  if (!(bytes instanceof Uint8Array) || !isDocx(bytes))
    throw Error("openFailed");
  let timer,
    expired = false,
    opened = false;
  try {
    const base64 = encode(bytes);
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        expired = true;
        reject(Error("openFailed"));
      }, 60000);
    });
    await Promise.race([
      host.word.run(async (context) => {
        if (expired || signal?.aborted) return;
        // WordApi 1.3. Do not load or write context.document. Sync creation
        // before attempting to open the new unsaved document.
        const copy = context.application.createDocument(base64);
        await context.sync();
        if (expired || signal?.aborted) return;
        copy.open();
        await context.sync();
        opened = true;
      }),
      timeout,
    ]);
    if (!opened) throw Error("openFailed");
  } catch {
    throw Error("openFailed");
  } finally {
    expired = true;
    clearTimeout(timer);
  }
}
