// Run against the built Design Lab: node nish-lab/mic.check.mjs <mic.html URL> [screenshot directory]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const [url, shots] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--renderer-process-limit=1"],
});
try {
  for (const [locale, width, theme] of [
    ["ar-SA", 390, "dark"],
    ["en-US", 320, "light"],
    ["ar-SA", 320, "light"],
  ]) {
    const page = await browser.newPage({
      locale,
      isMobile: true,
      hasTouch: true,
      viewport: { width, height: 690 },
      reducedMotion: width === 320 ? "reduce" : "no-preference",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.setDefaultTimeout(12000);
    await page.goto(url + "?theme=" + theme + "&polish=350");
    const field = page.locator("textarea");
    const start = () => page.locator("[data-nish-mic] > button").tap();
    const panel = page.locator("[data-nish-mic-panel]");
    const cancel = () => panel.locator("button").first().tap();
    const accept = () => panel.locator("[data-accept]").tap();
    const say = async (text) => {
      await page.evaluate((value) => window.say(value, 0), text);
      await page.waitForFunction(
        (value) => document.querySelector("textarea").value.includes(value),
        text,
      );
    };
    const ar = locale.startsWith("ar");
    const word = ar ? "أول" : "First";
    const sentence = ar
      ? "أول كلمة وبعدها أكمل فكرتي حتى لو سكتّ شوي"
      : "First word, then I pause and continue dictating.";
    // Regression guard: repeated state flips between running/idle/typing must keep exactly one mic button
    // and never squeeze the composer input beside a sibling keyed by the same thread id.
    for (let i = 0; i < 6; i++) {
      await page.evaluate((on) => window.setRunning(on), i % 2 === 0);
    }
    assert.equal(await page.locator("[data-nish-mic]").count(), 1);
    const bodyBox = await page.locator("[data-chat-composer-body]").boundingBox();
    assert.ok(bodyBox.width >= width - 210, `composer body squeezed: ${bodyBox.width}`);
    if (shots && width === 390) {
      await page.evaluate(() => window.setRunning(true));
      await page.screenshot({ path: shots + "/composer-running-" + locale + "-" + width + ".png" });
    }
    await page.evaluate(() => window.setRunning(false));
    await start();
    await say(word);
    await page.waitForTimeout(1120);
    assert.equal(await panel.getAttribute("data-phase"), "listening");
    await say(sentence);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator("[data-nish-send]").isVisible(), false);
    assert.equal(await page.locator("form [data-nish-mic-panel]").count(), 1);
    assert.equal(await field.inputValue(), sentence);
    const size = await panel.boundingBox();
    assert.ok(size.width >= width - 50);
    for (const button of await panel.locator("button").all()) {
      const box = await button.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (shots) await page.screenshot({ path: shots + "/voice-" + locale + "-" + width + ".png" });
    await accept();
    await panel.waitFor({ state: "hidden" });
    assert.equal(await field.inputValue(), sentence + ".");
    await field.fill("Draft");
    await start();
    await say(word);
    await cancel();
    assert.equal(await field.inputValue(), "Draft");
    await start();
    await say(word);
    await page.evaluate(() =>
      window.dispatchEvent(
        new CustomEvent("nish-mic", { detail: { type: "end", text: "", session: "earlier" } }),
      ),
    );
    assert.ok(await panel.isVisible());
    await field.fill("Manually edited");
    await cancel();
    assert.equal(await field.inputValue(), "Manually edited");
    await start();
    await say(sentence.repeat(20));
    await panel.locator("[aria-pressed]").tap();
    await accept();
    await panel.waitFor({ state: "hidden" });
    assert.equal(await field.inputValue(), "Manually edited " + sentence.repeat(20));
    await field.fill("");
    await start();
    await say("One");
    await accept();
    await cancel();
    await start();
    await say("Two");
    await page.waitForTimeout(300);
    assert.equal(await field.inputValue(), "Two");
    assert.ok(await panel.isVisible());
    await cancel();
    assert.deepEqual(errors, []);
    await page.close();
    console.log("PASS", locale, width, theme);
  }
} finally {
  await browser.close();
}
