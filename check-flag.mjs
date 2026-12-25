import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const expected = ["#ef3340", "#009639", "#ffffff", "#000000"];
try {
  const reader = await browser.newPage();
  for (const mobile of [true, false]) {
    const p = await browser.newPage({
      serviceWorkers: "block",
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 3 : 1,
      viewport: mobile
        ? { width: 375, height: 812 }
        : { width: 1366, height: 820 },
    });
    if (!process.env.LIVE) await p.route(/^https:/, (r) => r.abort());
    await p.goto(process.env.APP_URL || "http://localhost:4190");
    await p.click("#settings");
    const session = await p.context().newCDPSession(p);
    for (const [theme, mode, auto, forced] of [
      ["classic", "light", false, false],
      ["night", "dark", false, false],
      ["blue", "dark", false, false],
      ["classic", "dark", true, false],
      ["night", "dark", true, false],
      ["night", "dark", false, true],
    ]) {
      await p.emulateMedia({
        colorScheme: mode,
        forcedColors: forced ? "active" : "none",
      });
      await session.send("Emulation.setAutoDarkModeOverride", {
        enabled: auto,
      });
      await p.selectOption("#theme", theme);
      await p.click("#aboutPrefs");
      const flag = p.locator("dialog .uae");
      await flag.evaluate(async (el) => {
        await document.fonts.ready;
        if (el.decode) await el.decode();
      });
      if (mobile && theme === "night" && auto && process.env.FLAG_PREVIEW)
        await p
          .locator("dialog")
          .screenshot({ path: process.env.FLAG_PREVIEW, scale: "css" });
      const png = await flag.screenshot();
      const colors = await reader.evaluate(async (data) => {
        const img = new Image();
        img.src = "data:image/png;base64," + data;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        return [
          [0.125, 0.5],
          [0.6, 1 / 6],
          [0.6, 0.5],
          [0.6, 5 / 6],
        ].map(
          ([x, y]) =>
            "#" +
            Array.from(
              ctx
                .getImageData(x * img.width, y * img.height, 1, 1)
                .data.slice(0, 3),
            )
              .map((n) => n.toString(16).padStart(2, "0"))
              .join(""),
        );
      }, png.toString("base64"));
      console.log(
        mobile ? "mobile" : "desktop",
        theme,
        mode,
        auto,
        forced,
        colors.join(" "),
      );
      assert.deepEqual(colors, expected);
      await p.click("#close");
    }
    await p.close();
  }
} finally {
  await browser.close();
}
