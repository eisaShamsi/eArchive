// Every proxy is used within the Word.run which created it. Only plain
// strings and matching data survive between preview and explicit apply.
import { encode, supported } from "./word-adapter.js";
import {
  check,
  createField,
  readLinks,
  expand,
  serialize,
  fingerprint,
} from "./word-live-plan.js";
const setting = "eArchive.live.1";
export const canLink = (host) =>
  !!host?.word?.run && supported(host.office, "1.6");
const markup = (lines) => lines.map(encode).join("<br>");

async function metadata(ctx, expected) {
  const doc = ctx.document;
  doc.load("changeTrackingMode");
  const s = doc.settings.getItemOrNullObject(setting);
  s.load("value");
  await ctx.sync();
  check(doc.changeTrackingMode === "Off", "liveTracking");
  const raw = s.isNullObject ? null : s.value;
  check(s.isNullObject || typeof raw === "string");
  if (expected !== undefined) check(expected === raw, "stale");
  return { raw, data: readLinks(raw) };
}

function inspect(range) {
  const owner = range.parentContentControlOrNullObject;
  owner.load("id");
  const body = range.parentBody;
  body.load("type");
  const bookmarks = range.getBookmarks(true, false);
  const children = [
    range.contentControls,
    range.inlinePictures,
    range.fields,
    range.getComments(),
    range.getTrackedChanges(),
  ];
  for (const child of children) child.load("items");
  return (id, note) => {
    check(body.type === (note ? "Footnote" : "MainDoc"), "protected");
    check(
      owner.isNullObject && children.every((c) => c.items.length === 0),
      "protected",
    );
    check(
      bookmarks.value.every((name) => name === id),
      "protected",
    );
  };
}

async function scan(ctx, expected) {
  const { raw, data } = await metadata(ctx, expected);
  check(data.fields.length, "liveEmpty");
  const ranges = data.fields.map(({ id }) => {
    const r = ctx.document.getBookmarkRangeOrNullObject(id);
    r.load("text");
    return r;
  });
  await ctx.sync();
  const missing = ranges.filter((r) => r.isNullObject);
  if (missing.length) {
    const error = Error("liveMissing");
    error.orphans = {
      raw,
      ids: data.fields
        .filter((_, i) => ranges[i].isNullObject)
        .map((f) => f.id),
    };
    throw error;
  }
  const guards = ranges.map((r) => inspect(r));
  // Reload text in the same batch as the structure checks.
  for (const r of ranges) r.load("text");
  await ctx.sync();
  const texts = ranges.map((r, i) => {
    const f = data.fields[i];
    guards[i](f.id, f.mode === "notes");
    return r.text;
  });
  const hashes = await Promise.all(texts.map(fingerprint));
  const edited = data.fields.findIndex((f, i) => f.digest !== hashes[i]);
  if (edited !== -1) {
    const error = Error("edited");
    error.location = { raw, id: data.fields[edited].id, number: edited + 1 };
    throw error;
  }
  return { raw, texts, ranges, data };
}

// Selecting a passage for inspection is safe even when its text was edited.
export function locateLive(host, raw, id) {
  check(canLink(host), "liveUnsupported");
  return host.word.run(async (ctx) => {
    const { data } = await metadata(ctx, raw);
    check(data.fields.some((f) => f.id === id));
    const range = ctx.document.getBookmarkRangeOrNullObject(id);
    range.load("text");
    await ctx.sync();
    check(!range.isNullObject, "stale");
    range.select();
    await ctx.sync();
  });
}

export function readLive(host, expected) {
  check(canLink(host), "liveUnsupported");
  return host.word.run(async (ctx) => {
    const { raw, texts } = await scan(ctx, expected);
    return { raw, texts };
  });
}

// Removing a citation in Word may also remove the bookmark. Only remove
// settings for markers the user reviewed and Word still reports missing.
export function forgetMissing(host, orphans, active = () => true) {
  check(canLink(host), "liveUnsupported");
  return host.word.run(async (ctx) => {
    const { data } = await metadata(ctx, orphans.raw);
    const fields = expand(data);
    const lost = fields.filter((f) => orphans.ids.includes(f.id));
    check(lost.length && lost.length === orphans.ids.length);
    const ranges = lost.map((f) => {
      const r = ctx.document.getBookmarkRangeOrNullObject(f.id);
      r.load("text");
      return r;
    });
    await ctx.sync();
    check(active() && ranges.every((r) => r.isNullObject), "stale");
    ctx.document.settings.add(
      setting,
      serialize(fields.filter((f) => !lost.includes(f))),
    );
    await ctx.sync();
  });
}

export async function insertLive(host, payload, active = () => true) {
  check(canLink(host), "liveUnsupported");
  const field = await createField(payload);
  await host.word.run(async (ctx) => {
    const { data } = await metadata(ctx);
    const raw = serialize([...expand(data), field]);
    const cursor = ctx.document.getSelection().getRange("End");
    const guard = inspect(cursor);
    await ctx.sync();
    guard(null, false);
    check(active(), "stale");
    // Use the returned text range only. The note number, surrounding prose
    // and paragraph marks never become part of the bookmark.
    const target =
      field.mode === "notes" ? cursor.insertFootnote().body : cursor;
    const range = target.insertHtml(markup(payload.lines), "End");
    range.insertBookmark(field.id);
    ctx.document.settings.add(setting, raw);
    await verifyWrites(ctx, raw, [field.id]);
  });
}

async function verifyWrites(ctx, raw, ids) {
  // A host error can occur after a partial write. Do not retry or undo the
  // user's most recent action automatically if confirmation fails.
  try {
    await ctx.sync();
    const { data } = await metadata(ctx, raw);
    const written = data.fields.filter((f) => ids.includes(f.id));
    const ranges = written.map(({ id }) => {
      const r = ctx.document.getBookmarkRangeOrNullObject(id);
      r.load("text");
      return r;
    });
    await ctx.sync();
    const hashes = await Promise.all(
      ranges.map((r) => (r.isNullObject ? null : fingerprint(r.text))),
    );
    check(
      ids.length === written.length &&
        written.every((f, i) => hashes[i] === f.digest),
    );
  } catch {
    throw Error("liveUnconfirmed");
  }
}
export function applyLive(host, plan, active = () => true) {
  check(canLink(host), "liveUnsupported");
  check(plan?.changes?.length);
  return host.word.run(async (ctx) => {
    const { ranges, data } = await scan(ctx, plan.raw);
    const next = readLinks(plan.next);
    const writes = plan.changes.filter((c) => c.lines);
    const slots = new Map(data.fields.map((f, i) => [f.id, i]));
    check(
      data.fields.length === next.fields.length &&
        next.fields.every((f, i) => slots.get(f.id) === i),
    );
    check(writes.every((c) => slots.has(c.id)));
    check(active(), "stale");
    // Only reviewed bookmarked ranges can be replaced. No whole-document
    // HTML, replace-all, selection overwrite, or note recreation.
    for (const { id, lines } of writes) {
      const range = ranges[slots.get(id)];
      range.insertHtml(markup(lines), "Replace").insertBookmark(id);
    }
    ctx.document.settings.add(setting, plan.next);
    await verifyWrites(
      ctx,
      plan.next,
      writes.map((c) => c.id),
    );
  });
}
