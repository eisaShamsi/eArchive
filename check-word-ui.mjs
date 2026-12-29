import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { reduceLibrary } from "./library-store.js";
const root = (process.env.APP_URL || "http://127.0.0.1:4190").replace(
  /\/$/,
  "",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 320, height: 760 },
});
const errors = [],
  requests = [];
page.setDefaultTimeout(45000);
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (req) => {
  if (req.url().startsWith("http") && !req.url().startsWith(root + "/"))
    requests.push(req.url());
});
const mock = `
window.calls=[];
window.Office={onReady:async()=>({host:"Word"}),context:{displayLanguage:"en-US",requirements:{isSetSupported:(api,v)=>api==="WordApi"&&(v==="1.1"||!window.legacy)}}};
window.Word={run:async fn=>fn({document:{getSelection:()=>({
  insertHtml:(html,pos)=>window.calls.push(["html",html,pos]),
  insertFootnote:text=>window.calls.push(["footnote",text])
})},sync:async()=>{if (window.fail) throw Error("protected");}})};
`;
const url = "https://appsforoffice.microsoft.com/lib/1/hosted/office.js";
await page.route(url, (r) =>
  r.fulfill({ contentType: "application/javascript", body: mock }),
);
const ris = ["Maps", "Books"]
  .map(
    (name, i) =>
      "TY  - BOOK\nTI  - " +
      name +
      "\nAU  - Patel, Sam\nPY  - 201" +
      i +
      "\nUR  - https://example.com/" +
      i +
      "\nER  -\n",
  )
  .join("");
const choose = () =>
  page.setInputFiles("#file", {
    name: "books.ris",
    mimeType: "text/plain",
    buffer: Buffer.from(ris),
  });
const preview = () => page.locator("#preview p").first().waitFor();
const clicks = () => page.evaluate(() => window.calls);
try {
  await page.goto(root + "/word.html?lang=en");
  await page.locator("#install a[download]").waitFor();
  assert.equal(
    await page.getAttribute("#install a[download]", "href"),
    "./word.xml",
  );
  await choose();
  await page.click("#all");
  await preview();
  assert.equal(await page.isVisible("#insert"), false);
  for (const language of ["ar", "fr", "es", "zh", "en"]) {
    await page.selectOption("#language", language);
    await preview();
    assert.equal(
      await page.getAttribute("html", "dir"),
      language === "ar" ? "rtl" : "ltr",
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  assert.deepEqual(requests, []);
  await page.goto(root + "/word.html?office=1");
  await page.locator("#host").filter({ hasText: "cursor" }).waitFor();
  assert(!(await page.isVisible("#install")));
  await page.click("#local");
  await page.locator("#status").filter({ hasText: "No projects" }).waitFor();
  const { state } = reduceLibrary(undefined, {
    type: "createProject",
    name: "Memoirs",
    record: {
      title: "Travel writing",
      url: "https://example.com/original",
      year: "1910",
    },
    note: "secret-note",
  });
  await page.setInputFiles("#file", {
    name: "research.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(state)),
  });
  await page.locator("#results input").first().check();
  await preview();
  assert.doesNotMatch(await page.locator("body").innerText(), /secret-note/);
  await choose();
  await page.fill("#search", "Maps");
  await page.click("#all");
  await page.fill("#location", "43");
  await preview();
  assert.match(await page.locator("#preview").innerText(), /43/);
  await page.click("#insert");
  await page.locator("#feedback").filter({ hasText: "Inserted" }).waitFor();
  assert.equal((await clicks())[0][2], "End");
  await page.selectOption("#mode", "notes");
  await preview();
  await page.click("#insert");
  assert.equal((await clicks())[1][0], "footnote");
  await page.evaluate(() => {
    window.legacy = true;
  });
  await page.fill("#location", "44");
  await preview();
  assert(await page.isDisabled("#insert"));
  assert(await page.isVisible("#compat"));
  await page.fill("#search", "");
  await page.click("#all");
  await page.selectOption("#mode", "bibliography");
  await preview();
  assert.equal(await page.locator("#preview p").count(), 2);
  await page.click("#insert");
  assert.match((await clicks())[2][1], /Books/);
  await page.evaluate(() => {
    window.fail = true;
  });
  await page.click("#insert");
  await page.locator("#feedback").filter({ hasText: "unconfirmed" }).waitFor();
  await page.click("#clear");
  assert(!(await page.isVisible("#format")));
  assert.deepEqual(requests, [url]);
  assert.deepEqual(errors, []);
  console.log(
    "Word task pane, preview mode, language switching, RIS/JSON and mocked Office host passed.",
  );
} catch (err) {
  console.log(
    errors,
    await page.locator("#preview").innerText(),
    await page.locator("#status").innerText(),
  );
  throw err;
} finally {
  await browser.close();
}
