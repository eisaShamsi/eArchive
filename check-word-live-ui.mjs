import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { liveLabels } from "./ui-locales/word-live.js";
for (const set of Object.values(liveLabels))
  assert(set.length === 5 && set.every((s) => s.trim()));
const root = (process.env.APP_URL || "http://127.0.0.1:4690").replace(
  /\/$/,
  "",
);
const sdk = "https://appsforoffice.microsoft.com/lib/1/hosted/office.js";

// Only the Office process is mocked. The actual task pane, RIS loader,
// formatter workers, source matching, controls and preview are exercised.
function setup(web) {
  const state = (window.harness = {
    bookmarks: {},
    settings: {},
    notes: 0,
    log: [],
    aligned: [],
    boundedReads: 0,
    track: "Off",
    protected: false,
  });
  const empty = () => ({ items: [], load() {} });
  const body = { type: "MainDoc", load() {} };
  // Word on the web can report MainDoc for the note's content range.
  // The reference is in the main body, distinct from the native note text.
  function nativeNote(ref) {
    const note = ref.note;
    const content = () => frame(note, body);
    return {
      type: "Footnote",
      load() {},
      reference: frame(ref),
      body: {
        ...content(),
        type: "MainDoc", // Inconsistent Body.type observed in Word web.
        get text() {
          return "\u0002 " + note.text + "\r";
        },
        getRange(kind = "Content") {
          if (kind !== "Content") throw Error("includes note number");
          return content();
        },
        insertText(text, pos) {
          if (pos !== "Replace") throw Error("unsafe note replacement");
          state.log.push([pos, "Footnote", text]);
          note.text = text;
          return content();
        },
      },
    };
  }
  const frame = (item, where = body) => ({
    isNullObject: false,
    load() {},
    select() {
      state.selected = item.id;
    },
    get text() {
      // A web range can report concatenated text even though the document
      // and the bookmark still contain distinct paragraphs.
      const text = item?.text || "";
      return web ? text.replaceAll("\r", "") : text;
    },
    get paragraphs() {
      const range = this;
      const lines = item?.note
        ? ["الإحالة في حاشية سفلية"]
        : (item?.text || "").split(/\r|\v/);
      return {
        items: lines.map((text, index) => ({
          text,
          alignment: "Left",
          getRange(kind) {
            if (kind !== "Content") throw Error("includes paragraph mark");
            return {
              intersectWith(boundary) {
                if (boundary !== range) throw Error("wrong bookmark boundary");
                state.boundedReads++;
                return {
                  text,
                  index,
                  load() {},
                  insertText(value, where) {
                    if (where !== "Replace" || /[\r\n]/.test(value))
                      throw Error("unsafe paragraph replacement");
                    lines[index] = value;
                    item.text = lines.join("\r");
                    state.log.push([where, "Entry", value]);
                    return this;
                  },
                  expandTo(last) {
                    if (index !== 0 || last.index !== lines.length - 1)
                      throw Error("partial bibliography");
                    return range;
                  },
                };
              },
            };
          },
        })),
        load(properties) {
          if (!properties?.includes("alignment")) return;
          if (state.fault === "noAlignment") throw Error("format unavailable");
          state.aligned.push(...this.items);
        },
      };
    },
    get footnotes() {
      const result = empty();
      if (item?.note && state.fault !== "missingNote") {
        result.items.push(nativeNote(item));
        if (state.fault === "ambiguousNote")
          result.items.push(nativeNote(item));
      }
      return result;
    },
    getBookmarks() {
      return { value: item?.id ? [item.id] : [] };
    },
    parentBody: where,
    parentContentControlOrNullObject: { isNullObject: true, load() {} },
    inlinePictures: empty(),
    contentControls: empty(),
    fields: empty(),
    getComments: () => ({
      ...empty(),
      items: state.protected || item?.protected ? [{}] : [],
    }),
    getTrackedChanges: empty,
    insertBookmark(id) {
      if (!item || (item.id && item.id !== id)) throw Error("wrong bookmark");
      if (item.note && item.id) throw Error("recreated note anchor");
      state.bookmarks[id] = {
        id,
        text: state.fault === "collapsed" ? "" : item.text,
        type: where.type,
        ...(item.note && { note: item.note }),
      };
    },
    insertFootnote(text) {
      state.notes++;
      const note = { type: "Footnote", load() {} };
      if (!web) return { body: frame(undefined, note) };
      if (!text) throw Error("missing native note text");
      return nativeNote({ text: "", note: { text } });
    },
    insertText(text, pos) {
      if (!web || item?.note || pos !== (item ? "Replace" : "End"))
        throw Error("unsafe text insertion");
      state.log.push([pos, where.type, text]);
      return frame({ id: item?.id, text }, where);
    },
    insertHtml(html, pos) {
      if (web) throw Error("unreliable web HTML range");
      if (pos !== (item ? "Replace" : "End")) throw Error("unsafe insertion");
      const body = new DOMParser().parseFromString(html, "text/html").body;
      const text =
        body.firstElementChild?.tagName === "P"
          ? Array.from(body.children, (p) => p.textContent).join("\r")
          : body.textContent;
      state.log.push([pos, where.type, html]);
      return frame({ id: item?.id, text }, where);
    },
  });
  const doc = {
    load() {},
    get changeTrackingMode() {
      return state.track;
    },
    settings: {
      getItemOrNullObject(key) {
        return {
          isNullObject: !(key in state.settings),
          value: state.settings[key],
          load() {},
        };
      },
      add(key, value) {
        state.settings[key] = value;
      },
    },
    getSelection() {
      return {
        paragraphs: {
          getFirst() {
            const rows = state.relinkText.split("\r");
            const paragraph = (index) => ({
              isNullObject: index >= rows.length,
              load() {},
              getNextOrNullObject: () => paragraph(index + 1),
              getRange(kind) {
                if (kind !== "Content" || index >= rows.length)
                  throw Error("invalid relink paragraph");
                return {
                  ...frame({ text: rows[index] }),
                  index,
                  expandTo(last) {
                    return frame({
                      text: rows.slice(index, last.index + 1).join("\r"),
                    });
                  },
                };
              },
            });
            return paragraph(0);
          },
        },
        getRange(end) {
          if (end !== "End") throw Error("overwrites selection");
          return frame();
        },
      };
    },
    getBookmarkRangeOrNullObject(id) {
      const item = state.bookmarks[id];
      return item
        ? frame(item, { type: item.type, load() {} })
        : { isNullObject: true, load() {} };
    },
  };
  window.Office = {
    onReady: async () => ({ host: "Word" }),
    context: {
      platform: web ? "OfficeOnline" : "PC",
      displayLanguage: "en-US",
      requirements: {
        isSetSupported: (api, v) => api === "WordApi" && Number(v) <= 1.6,
      },
    },
  };
  window.Word = {
    run: async (fn) => fn({ document: doc, sync: async () => {} }),
  };
}
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await browser.newPage({
  viewport: { width: 320, height: 825 },
  serviceWorkers: "block",
});
const errors = [];
p.setDefaultTimeout(18000);
await p.routeWebSocket(/.*/, () => {});
p.on("pageerror", (e) => errors.push(e.message));
p.on("request", (req) => {
  if (
    req.url().startsWith("http") &&
    req.url() !== sdk &&
    (!req.url().startsWith(root + "/") || req.method() !== "GET")
  )
    errors.push(req.url());
});
let web = false;
await p.route(sdk, (r) =>
  r.fulfill({
    contentType: "text/javascript",
    body: "(" + setup.toString() + ")(" + web + ")",
  }),
);
const book = (title, year, isbn) =>
  [
    "TY  - BOOK",
    "TI  - " + title,
    "AU  - Smith, Mary",
    "PY  - " + year,
    "SN  - " + isbn,
    "N1  - private note",
    "ER  -",
    "",
  ].join("\n");
const one = (year) => book("سرد الذات", year, "9789948168515"),
  two = book("Harbour Study", 2010, "9780262550420");
const state = () => p.evaluate(() => window.harness);
const load = async (ris) => {
  await p.setInputFiles("#file", {
    name: "project.ris",
    mimeType: "text/plain",
    buffer: Buffer.from(ris),
  });
  await p.waitForSelector("#open:enabled");
  await p.waitForSelector("#live");
};
const click = async (s) => {
  await p.click("#" + s);
  await p.waitForSelector("main:not([inert])");
};
const review = () => click("liveReview");
const status = () => p.innerText("#liveStatus");
const fields = async () =>
  Object.values((await state()).bookmarks).map((f) => f.text);
const insert = async (mode) => {
  await p.selectOption("#mode", mode);
  await p.waitForSelector("#insertLive:enabled");
  await click("insertLive");
  assert.match(await p.innerText("#feedback"), /Inserted and linked/);
};
// The task pane and all proxies are rebuilt on open. Only the simulated
// document survives, with its settings, bookmarks and native note count.
async function reopen({ bookmarks, settings, notes }) {
  await p.reload();
  await p.evaluate((doc) => Object.assign(harness, doc), {
    bookmarks,
    settings,
    notes,
  });
}
async function checkWebReopen() {
  web = true;
  await p.reload();
  const arabic = (year) => one(year).replace("Smith, Mary", "القاسمي, سلطان");
  await load(arabic(2008) + two);
  await click("all");
  await p.fill("#location", "٢٥");
  await insert("inline");
  await insert("notes");
  await insert("bibliography");
  const saved = await state();
  const bibliography = Object.values(saved.bookmarks)[2];
  assert.equal(bibliography.text.split("\r").length, 2);
  assert(saved.boundedReads >= 4); // insertion and resolved bookmark
  const edges = (state) =>
    state.aligned.filter((x) => x.alignment === "Right").map((x) => x.text);
  assert.equal(edges(saved).length, 4); // citation, note, its main paragraph and one bibliography entry
  assert(
    saved.aligned.some(
      (x) => x.text.includes("Harbour Study") && x.alignment === "Left",
    ),
  );
  assert.equal(await p.locator("#preview p[dir=rtl]").count(), 1);
  assert.equal(await p.locator("#preview p[dir=ltr]").count(), 1);
  assert.equal(saved.notes, 1);
  assert.deepEqual(
    Object.values(saved.bookmarks).map((b) => b.type),
    ["MainDoc", "MainDoc", "MainDoc"],
  );
  const anchor = Object.values(saved.bookmarks)[1];
  assert.equal(anchor.text, "");
  assert.match(anchor.note.text, /^\u2067.*2008.*٢٥.*\u2069$/);
  await reopen(saved);
  await load(two + arabic(2009));
  await review();
  assert.equal(await p.locator("#liveList article").count(), 3);
  await click("liveApply");
  assert.match(await status(), /Linked fields updated/);
  const applied = await state();
  assert(applied.boundedReads >= 4);
  assert.equal(applied.notes, 1);
  assert.equal(applied.log.filter((item) => item[1] === "Entry").length, 1);
  assert.equal(edges(applied).length, 3);
  assert(edges(applied).every((text) => text.includes("2009")));
  assert(
    applied.aligned.some(
      (x) => x.text.includes("Harbour Study") && x.alignment === "Left",
    ),
  );
  assert.deepEqual(
    Object.keys(applied.bookmarks),
    Object.keys(saved.bookmarks),
  );
  for (const item of Object.values(applied.bookmarks)) {
    assert.equal(item.type, saved.bookmarks[item.id].type);
    assert.match(item.note?.text ?? item.text, /2009/);
  }
  assert.equal(applied.bookmarks[anchor.id].text, "");
  assert.match(applied.bookmarks[anchor.id].note.text, /٢٥/);
  await reopen(applied);
  await load(two + arabic(2009));
  await review();
  assert.match(await status(), /up to date/);

  assert.equal((await state()).aligned.length, 0); // read-only preview
  assert((await state()).boundedReads >= 2);
  // A flattened range must not hide a user edit in the second paragraph.
  const updated = applied.bookmarks[bibliography.id];
  await p.evaluate((id) => {
    const entries = harness.bookmarks[id].text.split("\r");
    entries[1] = "manual " + entries[1];
    harness.bookmarks[id].text = entries.join("\r");
  }, updated.id);
  await review();
  assert.match(await status(), /manually/);
  assert(await p.isHidden("#liveApply"));
  const edited = await state();
  assert.match(edited.bookmarks[updated.id].text, /\rmanual /);
  assert.deepEqual(edited.settings, applied.settings);
  assert.equal(edited.log.length, 0);
  // Word may lose only the bibliography bookmark on reopen. The selected
  // first paragraph and all following entries must match before relinking.
  assert(await p.isHidden("#liveRelink"));
  await p.evaluate((id) => {
    harness.relinkText = harness.bookmarks[id].text;
    delete harness.bookmarks[id];
  }, updated.id);
  const missing = await state();
  await review();
  assert(await p.isVisible("#liveRelink"));
  await click("liveRelink");
  const rejected = await state();
  assert.deepEqual(rejected.bookmarks, missing.bookmarks);
  assert.deepEqual(rejected.settings, applied.settings);
  assert.equal(rejected.relinkText, edited.bookmarks[updated.id].text);
  assert.equal(rejected.log.length, 0);
  await p.evaluate((text) => (harness.relinkText = text), updated.text);
  await review();
  assert(await p.isVisible("#liveRelink"));
  assert.deepEqual((await state()).bookmarks, missing.bookmarks);
  await click("liveRelink");
  const relinked = await state();
  assert.deepEqual(relinked.bookmarks, applied.bookmarks);
  assert.deepEqual(relinked.settings, applied.settings);
  assert.equal(relinked.notes, 1);
  assert.equal(relinked.log.length, 0);
  await review();
  assert.match(await status(), /up to date/);
  assert(await p.isHidden("#liveRelink"));
  // Protect manually edited text and nested content inside the note, even
  // when the main-story bookmark itself is unchanged.
  await p.evaluate(
    (id) => (harness.bookmarks[id].note.text += " manual"),
    anchor.id,
  );
  await review();
  assert.match(await status(), /manually/);
  await p.evaluate(({ id, note }) => {
    harness.bookmarks[id].note = { ...note, protected: true };
  }, applied.bookmarks[anchor.id]);
  await review();
  assert.match(await status(), /protect/);
  await p.evaluate(
    (id) => delete harness.bookmarks[id].note.protected,
    anchor.id,
  );
  for (const fault of ["missingNote", "ambiguousNote"]) {
    await p.evaluate((v) => (harness.fault = v), fault);
    await review();
    assert.doesNotMatch(await status(), /up to date/);
    assert(await p.isHidden("#liveApply"));
    assert.deepEqual((await state()).settings, applied.settings);
  }
  assert.equal((await state()).log.length, 0);
  // A collapsed bookmark or invalid note reference must not poison the index.
  await click("all");
  for (const [mode, fault] of [
    ["inline", "collapsed"],
    ["notes", "missingNote"],
  ]) {
    await p.evaluate((fault) => (harness.fault = fault), fault);
    await p.selectOption("#mode", mode);
    await p.waitForSelector("#insertLive:enabled");
    await click("insertLive");
    assert.equal(
      await p.innerText("#feedback"),
      liveLabels.liveUnconfirmed[1] + (mode === "notes" ? " (W6N)" : " (W6E)"),
    );
    assert.deepEqual((await state()).settings, applied.settings);
  }
  // The host may accept a link and deny formatting. Report the latter
  // without losing the link or suggesting an insertion retry.
  await reopen(applied);
  await load(two + arabic(2009));
  await click("all");
  await p.evaluate(() => (harness.fault = "noAlignment"));
  await insert("inline");
  assert(
    (await p.innerText("#feedback")).includes(liveLabels.checkAlignment[1]),
  );
  assert.equal(Object.keys((await state()).bookmarks).length, 4);
  await review();
  assert.match(await status(), /up to date/);
}
try {
  await p.goto(root + "/word.html?office=1&lang=en");
  await load(one(2008) + two);
  await review();
  assert.match(await status(), /No linked/);
  await click("all");
  await p.fill("#location", "25");
  await insert("inline");
  await insert("notes");
  await insert("bibliography");
  await p.selectOption("#mode", "inline");
  await p.fill("#location", "29");
  await insert("inline");
  const initial = await fields();
  assert.match(initial[0], /2008.*25/);
  assert.match(initial[1], /2008.*25/);
  assert.match(initial[2], /Harbour Study/);
  assert.match(initial[3], /2008.*29/);
  assert.equal((await state()).notes, 1);
  assert.doesNotMatch(
    JSON.stringify((await state()).settings),
    /سرد الذات|Harbour|Smith|private note|978994/,
  );
  await load(two + one(2009));
  await review();
  assert.equal(await p.locator("#liveList article").count(), 4);
  await click("liveApply");
  assert.match(await status(), /Linked fields updated/);
  const corrected = await fields();
  for (const text of corrected) assert.match(text, /2009/);
  assert.equal((await state()).notes, 1);
  await review();
  assert.match(await status(), /up to date/);
  await p.click("#live-locatorEditor summary");
  await p.fill("#live-locatorValue", "٢٨");
  await review();
  assert.equal(await p.locator("#liveList article").count(), 1);
  await p.fill("#live-locatorValue", "٣٠");
  assert(await p.isHidden("#liveApply"));
  await review();
  const writes = (await state()).log.length;
  await p.evaluate(() => {
    Object.values(harness.bookmarks)[1].text += " manual";
  });
  await click("liveApply");
  assert.match(await status(), /manually/);
  await p.click("#liveList .locateLive");
  await p.waitForSelector("main:not([inert])");
  assert.equal(
    (await state()).selected,
    Object.keys((await state()).bookmarks)[1],
  );
  assert.equal((await state()).log.length, writes);
  await p.evaluate(() => {
    Object.values(harness.bookmarks)[1].text = Object.values(
      harness.bookmarks,
    )[1].text.slice(0, -7);
  });
  await review();
  await p.click("#live-locatorEditor summary");
  await p.fill("#live-locatorValue", "30");
  await review();
  await click("liveApply");
  assert.match((await fields())[0], /30/);
  assert.deepEqual((await fields()).slice(1), corrected.slice(1));
  await p.check("#combine");
  await p.selectOption("#liveStyle", "mla");
  await review();
  assert(await p.isVisible("#liveApply"));
  await click("liveApply");
  const combined = await fields();
  assert.doesNotMatch(combined[2], /Harbour/);
  assert.match(combined[2], /سرد الذات/);
  assert.match(combined[0], /30/);
  assert.equal(combined[1], corrected[1]);
  assert.match(combined[3], /29/);
  await p.evaluate(() => (harness.protected = true));
  await review();
  assert.match(await status(), /protect/);
  await p.evaluate(() => {
    harness.protected = false;
    harness.track = "TrackAll";
  });
  await review();
  assert.match(await status(), /Track Changes/);
  await p.evaluate(() => {
    harness.track = "Off";
    delete harness.bookmarks[Object.keys(harness.bookmarks)[3]];
  });
  await review();
  assert.match(await status(), /Missing bookmarks/);
  assert(await p.isHidden("#liveRelink")); // missing inline field
  await click("liveForget");
  assert.match(await status(), /cleared/);
  await review();
  assert.match(await status(), /up to date/);
  await load(two);
  await review();
  assert.match(await status(), /absent|missing/i);
  assert(await p.isHidden("#liveApply"));
  await load(two + one(2011));
  for (const lang of ["fr", "es", "zh", "ar", "en"]) {
    await p.selectOption("#language", lang);
    await review();
    assert(await p.isVisible("#liveApply"), lang);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      lang,
    );
    if (process.env.SHOTS && ["en", "ar"].includes(lang))
      await p
        .locator("#live")
        .screenshot({ path: process.env.SHOTS + "/" + lang + "-live.png" });
  }
  await p.evaluate(() => (harness.settings = {}));
  const old = await fields();
  await click("liveApply");
  assert.deepEqual(await fields(), old);
  assert(await p.isHidden("#liveApply"));
  await checkWebReopen();
  assert.deepEqual(errors, []);
  console.log(
    "Word linked insertions, native notes, reordered sources, style and location edits, missing links, manual changes, stale documents and five languages passed.",
  );
} catch (e) {
  console.error(
    errors,
    await p.locator("#liveStatus,#status,#feedback").allTextContents(),
  );
  throw e;
} finally {
  await browser.close();
}
