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
    track: "Off",
    protected: false,
  });
  const empty = () => ({ items: [], load() {} });
  const body = { type: "MainDoc", load() {} };
  const frame = (item, where = body) => ({
    isNullObject: false,
    load() {},
    select() {
      state.selected = item.id;
    },
    get text() {
      return item?.text || "";
    },
    getBookmarks() {
      return { value: item?.id ? [item.id] : [] };
    },
    parentBody: where,
    parentContentControlOrNullObject: { isNullObject: true, load() {} },
    inlinePictures: empty(),
    contentControls: empty(),
    fields: empty(),
    getComments: () => ({ ...empty(), items: state.protected ? [{}] : [] }),
    getTrackedChanges: empty,
    insertBookmark(id) {
      if (!item || (item.id && item.id !== id)) throw Error("wrong bookmark");
      state.bookmarks[id] = {
        id,
        text: state.fault === "collapsed" ? "" : item.text,
        type: state.fault === "wrongStory" ? "MainDoc" : where.type,
      };
    },
    insertFootnote(text) {
      state.notes++;
      const note = { type: "Footnote", load() {} };
      if (!web) return { body: frame(undefined, note) };
      if (!text) throw Error("missing native note text");
      return {
        body: {
          ...note,
          getRange(kind) {
            if (kind !== "Content") throw Error("includes note number");
            return frame({ text }, note);
          },
        },
      };
    },
    insertText(text, pos) {
      if (!web || pos !== (item ? "Replace" : "End"))
        throw Error("unsafe text insertion");
      state.log.push([pos, where.type, text]);
      return frame({ id: item?.id, text }, where);
    },
    insertHtml(html, pos) {
      if (web) throw Error("unreliable web HTML range");
      if (pos !== (item ? "Replace" : "End")) throw Error("unsafe insertion");
      const stripped = html.replaceAll("<br>", "\v");
      const text = new DOMParser().parseFromString(stripped, "text/html").body
        .textContent;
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
  await load(one(2008) + two);
  await click("all");
  await p.fill("#location", "٢٥");
  await insert("inline");
  await insert("notes");
  await insert("bibliography");
  const saved = await state();
  assert.equal(saved.notes, 1);
  assert.deepEqual(
    Object.values(saved.bookmarks).map((b) => b.type),
    ["MainDoc", "Footnote", "MainDoc"],
  );
  await reopen(saved);
  await load(two + one(2009));
  await review();
  assert.equal(await p.locator("#liveList article").count(), 3);
  await click("liveApply");
  assert.match(await status(), /Linked fields updated/);
  const applied = await state();
  assert.equal(applied.notes, 1);
  assert.deepEqual(
    Object.keys(applied.bookmarks),
    Object.keys(saved.bookmarks),
  );
  for (const item of Object.values(applied.bookmarks)) {
    assert.equal(item.type, saved.bookmarks[item.id].type);
    assert.match(item.text, /2009/);
  }
  assert.match(Object.values(applied.bookmarks)[1].text, /٢٥/);
  await reopen(applied);
  await load(two + one(2009));
  await review();
  assert.match(await status(), /up to date/);

  // Even if Word reports success, a collapsed bookmark or a note pointing
  // into the main story must not poison the existing field index.
  await click("all");
  for (const [mode, fault] of [
    ["inline", "collapsed"],
    ["notes", "wrongStory"],
  ]) {
    await p.evaluate((fault) => (harness.fault = fault), fault);
    await p.selectOption("#mode", mode);
    await p.waitForSelector("#insertLive:enabled");
    await click("insertLive");
    assert.equal(
      await p.innerText("#feedback"),
      liveLabels.liveUnconfirmed[1] + " (W6)",
    );
    assert.deepEqual((await state()).settings, applied.settings);
  }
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
