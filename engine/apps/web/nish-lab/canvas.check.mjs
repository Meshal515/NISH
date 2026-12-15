// Node + Playwright. Exercises only the standalone lab. No agent or microphone is started.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const engineRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const MIME = { ".html": "text/html; charset=utf-8", ".ttf": "font/ttf", ".css": "text/css", ".js": "application/javascript", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url || "/").split("?")[0]);
  const full = path.join(engineRoot, rel);
  if (!full.startsWith(engineRoot) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream" });
  fs.createReadStream(full).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const canvasUrl = `http://127.0.0.1:${server.address().port}/apps/web/nish-lab/canvas/index.html`;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--renderer-process-limit=1", "--no-proxy-server"],
});
try {
  for (const width of [360, 400, 1280]) {
    const mobile = width < 800;
    const page = await browser.newPage({
      locale: "ar-SA",
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
      viewport: { width, height: mobile ? 820 : 800 },
      reducedMotion: width === 360 ? "reduce" : "no-preference",
    });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    const click = (s) => page.locator(s).click();
    const act = (id) => click(`#sheet [data-do="${id}"]`);
    const action = (id) => click(`#vault [data-do="${id}"]`);
    const checkLayout = async () => {
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            (!sheet.open || sheet.scrollWidth <= sheet.clientWidth + 1),
        ),
      );
    };
    await page.goto(canvasUrl, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      clearFlights();
      send(events[0]);
    });
    await page.waitForSelector(".packet");
    assert.ok(
      await page.evaluate(() => {
        const ports = all(".port").map((el) => el.getBoundingClientRect());
        const surface = stage.getBoundingClientRect(),
          ends = all("#trails circle");
        return (
          ends.length === 2 &&
          ends.every((p) =>
            ports.some(
              (r) =>
                Math.abs(r.left + r.width / 2 - surface.left - p.cx.baseVal.value) < 1 &&
                Math.abs(r.top + r.height / 2 - surface.top - p.cy.baseVal.value) < 1,
            ),
          ) &&
          !$(".packet").textContent.trim() &&
          all(".node .provider").length === 6
        );
      }),
    );
    await click(".packet");
    await checkLayout();
    assert.ok((await page.locator("#sheet").textContent()).includes("drafts.ts"));
    await act("close");

    if (mobile) {
      // Mobile gives >= 90% of screen space to the canvas; controls live in the ⋯ menu & long-press.
      const usableRatio = await page.evaluate(
        () => (stage.clientWidth * stage.clientHeight - 48 * 48) / (innerWidth * innerHeight),
      );
      assert.ok(usableRatio > 0.9, `Expected mobile canvas ratio > 0.9, got ${usableRatio}`);
      await click("#more");
      await checkLayout();
      await act("run");
      assert.equal(await page.locator(".packet").count(), 0);
      await click("#quick");
      assert.ok(await page.locator("#send").isDisabled());
      await click("#collapseChat");

      // Tap on the card must open the inspector. A touch drag across it must not.
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, points) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1 })),
        });
      const box = await page.locator('[data-id="c1"]').boundingBox();
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      const old = await page.evaluate(() => get("c1").x);
      await touch("touchStart", [[x, y]]);
      for (let i = 1; i <= 9; i++) await touch("touchMove", [[x - i * 4, y + i]]);
      await touch("touchEnd", []);
      await page.waitForFunction(() => pointers.size === 0);
      assert.ok(await page.evaluate((old) => !sheet.open && get("c1").x < old, old));
      const camera = await page.evaluate(() => ({ ...cam }));
      await touch("touchStart", [
        [80, 380],
        [240, 380],
      ]);
      for (let i = 1; i <= 20; i++)
        await touch("touchMove", [
          [80 - i, 380 + i],
          [240 + i, 380 + i],
        ]);
      await page.waitForFunction((old) => cam.s > old * 1.21, camera.s);
      // Simulate lifting just one contact while the second one keeps panning.
      const handoff = await page.evaluate(() => {
        const [first, remaining] = [...pointers.keys()];
        const anchor = drag.anchor;
        const deviation = Math.hypot(
          screen(anchor).x - 160,
          screen(anchor).y + stage.getBoundingClientRect().top - 400,
        );
        stage.onpointerup({ pointerId: first, pointerType: "touch" });
        const pt = pointers.get(remaining),
          r = stage.getBoundingClientRect(),
          start = cam.x;
        stage.onpointermove({
          pointerId: remaining,
          clientX: r.left + pt.x + 21,
          clientY: r.top + pt.y,
          timeStamp: performance.now(),
        });
        const valid = deviation < 2 && Math.abs(cam.x - start - 21) < 1;
        resetGesture();
        return valid;
      });
      assert.ok(handoff);
      await touch("touchEnd", []);
      await page.evaluate(() => arrange(false));
      assert.ok(await page.evaluate(() => !sheet.open && !drag && !pointers.size));
      await cdp.detach();
    } else {
      await click("#run");
      assert.equal(await page.locator(".packet").count(), 0);
      assert.ok(await page.locator("#send").isDisabled());
    }

    await click('[data-id="c1"]');
    assert.equal(await page.locator(".agentlist button").count(), 9);
    for (let i = 0; i < 9; i++) {
      await act("s" + i);
      await checkLayout();
      await act("back");
    }
    await act("close");
    if (mobile) {
      await click("#more");
      await act("mission");
    }
    const mission = mobile ? "#sheet" : "#mission";
    for (let i = 0; i < 6; i++) {
      await click(`${mission} [data-do="tab${i}"]`);
      await checkLayout();
    }
    if (mobile) await act("close");

    if (mobile) {
      await click("#more");
      await act("add");
    } else {
      await click("#tools [data-do=add]");
    }
    assert.equal(await page.locator("#sheet .grid button").count(), 16);
    await act("note");
    await page.fill("#name", "ملاحظة الاختبار");
    await act("save");
    assert.ok(
      await page.evaluate(() => edges.some((e) => get(e.a).title === "ملاحظة الاختبار" && e.b === "parent")),
    );
    await page.evaluate(() => editLink(edges.at(-1)));
    await act("reverse");
    await act("remove");
    assert.ok(await page.evaluate(() => !edges.some((e) => get(e.b).title === "ملاحظة الاختبار")));

    // Vault: Memory conflict + Knowledge diff + Obsidian path + Kiro Blueprint Map
    await click("#vaultTab");
    await action("mem:1");
    await checkLayout();
    await act("latest");
    assert.equal(await page.locator('[data-do="mem:1"]').count(), 0);
    await action("knowledge");
    assert.ok(await page.locator(".vaultPathBar").isVisible());
    await action("review:colors");
    const original = await page.evaluate(() => layer("colors").md);
    await act("edit");
    await page.fill("#proposal", "تغيير");
    await act("no");
    assert.equal(await page.evaluate(() => layer("colors").md), original);
    await page.evaluate(() => {
      layer("colors").proposal = "نسخة مقترحة";
      drawLibrary();
    });
    await action("review:colors");
    await act("edit");
    await page.fill("#proposal", "تصحيح");
    await act("yes");
    assert.equal(await page.evaluate(() => layer("colors").md), "تصحيح");
    await page.evaluate(() => {
      moveLayer("icons", "project");
      layer("icons").locked = true;
      moveLayer("icons", "design");
    });
    assert.equal(await page.evaluate(() => layer("icons").parent), "project");

    // Kiro Blueprint Map & Obsidian backlinks
    await page.evaluate(() => {
      chooseVault("kiro-blueprint");
      layout = "map";
      drawLibrary();
    });
    assert.ok((await page.locator(".bmapEdge").count()) >= 4);
    assert.equal(await page.locator(".kiroStage").count(), 4);
    await checkLayout();
    await page.locator('#vault [data-do="editor:k-req-1"]').first().click();
    await checkLayout();
    assert.ok((await page.locator(".noteLinks button").count()) >= 2);
    await act("close");

    await action("new");
    await act("blueprint");
    await act("create");
    assert.equal(await page.locator(".column").count(), 4);
    await action("new");
    await act("chat");
    await act("create");
    await page.fill("#suggest", "قرار التصميم");
    await click(".proposalChat button");
    await click(".doc button.wait");
    await act("ok");
    await checkLayout();
    assert.equal(await page.locator(".doc button.wait").count(), 0);
    if (mobile) {
      await click("#more");
      await act("theme");
    } else {
      await click("#theme");
    }
    await click("#canvasTab");
    if (mobile) await click("#quick");
    assert.ok(await page.locator("#send").isDisabled());
    if (mobile) await click("#collapseChat");
    await checkLayout();
    assert.deepEqual(errors, []);
    await page.close();
    console.log("PASS", width);
  }
} finally {
  await browser.close();
  server.close();
}
