// Every proxy is used within the Word.run which created it. Only plain
// strings and matching data survive between preview and explicit apply.
import { nativeText } from "./word-direction.js";
import {
  alignWordParagraphs,
  wordHtml,
  supported,
  maxSelection,
} from "./word-adapter.js";
import {
  check,
  createField,
  readLinks,
  expand,
  serialize,
  fingerprint,
  plainLines,
} from "./word-live-plan.js";
const setting = "eArchive.live.1";
export const canLink = (host) =>
  !!host?.word?.run && supported(host.office, "1.6");
export const isWordWeb = (host) =>
  host?.office?.context?.platform === "OfficeOnline";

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

function inspect(range, nativeBody = false) {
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
    if (!nativeBody)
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
  return { raw, data, ...(await readBookmarks(ctx, data.fields, raw)) };
}

// Word for the web may return different separators for a multi-paragraph
// Range.text. Recover the actual rows only within the returned range. Never
// extend a bookmark to include neighbouring text or search the document.
async function bibliographyContent(ctx, range, digest) {
  const paragraphs = range.paragraphs;
  paragraphs.load("items");
  await ctx.sync();
  if (!paragraphs.items.length || paragraphs.items.length > maxSelection + 1)
    return null;
  const rows = paragraphs.items.map((p) => {
    const part = p.getRange("Content").intersectWith(range);
    part.load("text");
    return part;
  });
  await ctx.sync();
  // An end point at the start of the next paragraph contributes no text.
  if (rows.length > 1 && rows.at(-1).text === "") rows.pop();
  if (rows.some((row) => !row.text)) return null;
  const text = rows.map((row) => row.text).join("\n");
  if ((await fingerprint(text)) !== digest) return null;
  return {
    text,
    rows,
    range: rows.length === 1 ? rows[0] : rows[0].expandTo(rows.at(-1)),
  };
}

// A visible insertion isn't enough: the same checks must also pass when
// resolving its bookmark, just as they would after reopening the document.
async function readBookmarks(ctx, fields, raw) {
  const ranges = fields.map(({ id }) => {
    const r = ctx.document.getBookmarkRangeOrNullObject(id);
    r.load("text");
    return r;
  });
  await ctx.sync();
  const missing = ranges.filter((r) => r.isNullObject);
  if (missing.length) {
    const error = Error("liveMissing");
    const lost = fields.filter((_, i) => ranges[i].isNullObject);
    error.orphans = {
      raw,
      ids: lost.map((f) => f.id),
      bibliography: lost.length === 1 && lost[0].mode === "bibliography",
    };
    throw error;
  }
  // Bookmarks in the main story identify native footnotes by reference,
  // never by their position in the collection or a search for similar text.
  const notes = ranges.map((r, i) => {
    if (fields[i].anchor !== "reference") return null;
    const collection = r.footnotes;
    collection.load("items/type");
    return collection;
  });
  if (notes.some(Boolean)) await ctx.sync();
  const bodies = notes.map((collection) => {
    if (!collection) return null;
    check(
      collection.items.length === 1 && collection.items[0].type === "Footnote",
      "noteMissing",
    );
    const body = collection.items[0].body;
    // Word for the web can label this Body as MainDoc. Require a single
    // native NoteItem of type Footnote above and its exact text below.
    body.load("text");
    return body;
  });
  const noteGuards = bodies.map(
    (b) => b && inspect(b.getRange("Content"), true),
  );
  const guards = ranges.map((r) => inspect(r));
  for (const r of ranges) r.load("text");
  await ctx.sync();
  const texts = ranges.map((r, i) => {
    const f = fields[i];
    const body = bodies[i];
    guards[i](f.id, f.mode === "notes" && !body);
    if (!body) return r.text;
    noteGuards[i](f.id, true);
    ranges[i] = body;
    return body.text;
  });
  const hashes = await Promise.all(texts.map(fingerprint));
  // A footnote may include the automatic reference and separator. Only
  // accept a normalized form when the entire remaining text is identical.
  for (const [i, body] of bodies.entries()) {
    if (!body || hashes[i] === fields[i].digest) continue;
    const content = texts[i]
      .replace(/^[\u0002\u0001\ufffc]?[ \t\u00a0]?/u, "")
      .replace(/\r$/, "");
    const digest = await fingerprint(content);
    if (digest === fields[i].digest) {
      texts[i] = content;
      hashes[i] = digest;
    }
  }
  // Some hosts include a paragraph terminator in a bookmark at the end of
  // a paragraph. Never replace that terminator, even when its text matches.
  for (const [i, field] of fields.entries()) {
    if (bodies[i] || hashes[i] === field.digest || !texts[i].endsWith("\r"))
      continue;
    const inner = ranges[i].getRange("Content");
    inner.load("text");
    await ctx.sync();
    ranges[i] = inner;
    texts[i] = inner.text;
    hashes[i] = await fingerprint(inner.text);
  }
  const entries = new Map();
  for (const [i, field] of fields.entries()) {
    if (hashes[i] === field.digest || field.mode !== "bibliography") continue;
    const recovered = await bibliographyContent(ctx, ranges[i], field.digest);
    if (!recovered) continue;
    texts[i] = recovered.text;
    ranges[i] = recovered.range;
    entries.set(field.id, recovered.rows);
    hashes[i] = field.digest;
  }
  const edited = fields.findIndex((f, i) => f.digest !== hashes[i]);
  if (edited !== -1) {
    const error = Error("edited");
    error.empty = !texts[edited];
    error.location = { raw, id: fields[edited].id, number: edited + 1 };
    throw error;
  }
  return { texts, ranges, entries };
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
    return { raw, texts, web: isWordWeb(host) };
  });
}

// Explicit repair only: start at the user's cursor and read no more than the
// recorded number of entries. Never search for matches or replace any text.
export function relinkBibliography(host, orphans, active = () => true) {
  check(canLink(host), "liveUnsupported");
  check(orphans?.raw && orphans.ids?.length === 1, "stale");
  return host.word.run(async (ctx) => {
    const { raw, data } = await metadata(ctx, orphans.raw);
    const field = data.fields.find((f) => f.id === orphans.ids[0]);
    check(field?.mode === "bibliography", "stale");
    const count = data.sets[field.set].length;
    const mismatch = "liveRelinkMismatch";
    const rows = [];
    let paragraph = ctx.document.getSelection().paragraphs.getFirst();
    for (let i = 0; i < count; i++) {
      if (i) {
        paragraph = paragraph.getNextOrNullObject();
        paragraph.load("text");
        await ctx.sync();
        check(!paragraph.isNullObject, mismatch);
      }
      const part = paragraph.getRange("Content");
      part.load("text");
      rows.push(part);
    }
    const range = count === 1 ? rows[0] : rows[0].expandTo(rows.at(-1));
    const guard = inspect(range);
    const old = ctx.document.getBookmarkRangeOrNullObject(field.id);
    old.load("text");
    // Re-read all rows in the same batch as the guard and metadata.
    for (const row of rows) row.load("text");
    await metadata(ctx, raw);
    check(old.isNullObject && active(), "stale");
    guard(null, false);
    const text = rows.map((row) => row.text).join("\n");
    check((await fingerprint(text)) === field.digest, mismatch);
    check(active(), "stale");
    range.insertBookmark(field.id);
    await ctx.sync();
    await readBookmarks(ctx, [field], raw);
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
  const field = await createField(payload, isWordWeb(host));
  if (isWordWeb(host) && field.mode === "notes") field.anchor = "reference";
  return host.word.run(async (ctx) => {
    const { raw, data } = await metadata(ctx);
    const next = serialize([...expand(data), field]);
    const cursor = ctx.document.getSelection().getRange("End");
    const guard = inspect(cursor);
    await ctx.sync();
    guard(null, false);
    check(active(), "stale");
    return writeLinks(
      ctx,
      host,
      raw,
      next,
      [{ field, target: cursor, lines: payload.lines }],
      false,
      active,
    );
  });
}

// Word on the web can import HTML at the selection instead of the note
// body and leave an empty bookmark. Use native text ranges in this host.
// A replacement always edits the existing range, including inside a note.
function writeText(target, lines, field, replace, web) {
  const note = field.mode === "notes";
  if (field.anchor === "reference") {
    const text = nativeText(plainLines(lines), field.lang);
    if (!replace) return target.insertFootnote(text).reference;
    target.insertText(text, "Replace");
    return null; // Never replace or recreate the footnote number.
  }
  const where = replace ? "Replace" : "End";
  if (web) {
    const text = nativeText(
      plainLines(lines),
      field.lang,
      field.mode,
    ).replaceAll("\n", "\r");
    return target.insertText(text, where);
  }
  const destination = note && !replace ? target.insertFootnote().body : target;
  return destination.insertHtml(wordHtml(lines, field.mode, field.lang), where);
}

async function writeLinks(ctx, host, before, after, jobs, replace, active) {
  const web = isWordWeb(host);
  const targets = [];
  let stage = "W1"; // Insert or replace text
  try {
    const ranges = jobs.map(({ field, target, lines, entries }) => {
      // Keep paragraph breaks in place on Word web. Replacing an entire
      // multi-paragraph range can discard its bookmark on the next save.
      if (
        web &&
        replace &&
        entries?.length > 1 &&
        entries.length === lines.length
      ) {
        const parts = entries.map((part, i) => {
          const value = nativeText(plainLines([lines[i]]), field.lang);
          return value === part.text ? part : part.insertText(value, "Replace");
        });
        return parts[0].expandTo(parts.at(-1));
      }
      return writeText(target, lines, field, replace, web);
    });
    if (web && jobs.length) {
      stage = "W2"; // Read the range returned by Word
      const bodies = ranges.map((range) => {
        if (!range) return null;
        range.load("text");
        const body = range.parentBody;
        body.load("type");
        return body;
      });
      await ctx.sync();
      const hashes = await Promise.all(
        ranges.map((r) => r && fingerprint(r.text)),
      );
      for (const [i, { field }] of jobs.entries()) {
        if (field.anchor === "reference") continue;
        stage = "W3"; // Verify the body type
        check(
          bodies[i].type === (field.mode === "notes" ? "Footnote" : "MainDoc"),
        );
        stage = "W4"; // Verify inserted text
        if (hashes[i] === field.digest) continue;
        check(field.mode === "bibliography");
        stage = "W4P";
        const recovered = await bibliographyContent(
          ctx,
          ranges[i],
          field.digest,
        );
        stage = "W4T";
        check(recovered);
        ranges[i] = recovered.range;
      }
    }
    if (jobs.length) {
      stage = "W5"; // Create bookmarks
      ranges.forEach((r, i) => r?.insertBookmark(jobs[i].field.id));
      await ctx.sync();
      stage = "W6"; // Resolve and validate bookmarks
      const verified = await readBookmarks(
        ctx,
        jobs.map((j) => j.field),
        after,
      );
      for (const [i, { field, target }] of jobs.entries()) {
        const { lang, mode } = field;
        targets.push({
          range: verified.ranges[i],
          lang,
          inline: mode === "inline" ? verified.texts[i] : undefined,
        });
        if (mode === "notes" && !replace)
          targets.push({
            range: field.anchor === "reference" ? ranges[i] : target,
            lang,
          });
      }
    }
    // Never register an unusable link that would block all future reviews.
    // Do not overwrite settings changed by a different pane during the write.
    stage = "W7"; // Check for concurrent writes
    await metadata(ctx, before);
    check(active(), "stale");
    stage = "W8"; // Persist link metadata and verify it
    ctx.document.settings.add(setting, after);
    await ctx.sync();
    await metadata(ctx, after);
  } catch (err) {
    if (stage === "W6") {
      const reason = {
        protected: "P",
        edited: err.empty ? "E" : "T",
        liveMissing: "B",
        noteMissing: "N",
      }[err.message];
      stage += reason || "X";
    }
    // Word may already have inserted text. Do not retry or undo automatically.
    throw Object.assign(Error("liveUnconfirmed"), { stage });
  }
  return alignWordParagraphs(ctx, targets);
}

export function applyLive(host, plan, active = () => true) {
  check(canLink(host), "liveUnsupported");
  check(plan?.changes?.length);
  return host.word.run(async (ctx) => {
    const { ranges, data, entries } = await scan(ctx, plan.raw);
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
    const jobs = writes.map(({ id, lines }) => {
      const i = slots.get(id);
      return {
        field: next.fields[i],
        target: ranges[i],
        lines,
        entries: entries.get(id),
      };
    });
    return writeLinks(ctx, host, plan.raw, plan.next, jobs, true, active);
  });
}
