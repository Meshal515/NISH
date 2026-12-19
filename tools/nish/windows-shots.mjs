// Photographs the installed Windows app, screen by screen, through its own debugging port. Test-only.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const out = join(process.argv[2], "pc");
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(
  new URL("../../engine/apps/web/package.json", import.meta.url),
)("playwright");
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const pages = () => browser.contexts().flatMap((context) => context.pages());
const page = pages().find((candidate) => !candidate.url().startsWith("devtools")) ?? pages()[0];
page.setDefaultTimeout(6000);
const wait = (ms) => page.waitForTimeout(ms);
const english = {};
let count = 0;
page.on("pageerror", (error) => console.log("ERR", error.message.slice(0, 300)));

async function shot(name) {
  count += 1;
  const id = `${String(count).padStart(2, "0")}-${name}`;
  await page.screenshot({ path: join(out, `${id}.jpg`), type: "jpeg", quality: 75 });
  english[id] = await page.evaluate(() => {
    const seen = new Set();
    const plain = (text) => /[A-Za-z]{3}/.test(text) && !/[\u0600-\u06ff]/.test(text);
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = walk.currentNode.textContent.trim();
      const el = walk.currentNode.parentElement;
      if (el && plain(text) && el.checkVisibility({ checkOpacity: true })) seen.add(text.slice(0, 90));
    }
    for (const el of document.querySelectorAll("[aria-label],[title],[placeholder]"))
      for (const key of ["aria-label", "title", "placeholder"])
        if (plain(el.getAttribute(key) ?? "")) seen.add(`${key}: ${el.getAttribute(key).slice(0, 90)}`);
    return [...seen];
  });
}
async function step(name, act) {
  try {
    await act();
    await wait(1200);
    await shot(name);
  } catch (error) {
    console.log("FAIL", name, String(error).split("\n")[0].slice(0, 200));
    await shot(`${name}-failed`).catch(() => {});
  }
}
const open = async (path) => {
  await page.evaluate((to) => {
    history.pushState(null, "", to);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await wait(3000);
};
const press = (selector) => page.locator(selector).locator("visible=true").first().click();

console.log("url", page.url(), await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir, document.documentElement.className, innerWidth, innerHeight, devicePixelRatio].join(" | ")));
await step("welcome", async () => {});
await page.evaluate(() => localStorage.setItem("nish.intro.v1", "1"));
await page.setViewportSize({ width: 1600, height: 900 }).catch((error) => console.log("size", error.message));
await page.reload();
await wait(9000);
await step("home", () => open("/"));
for (const label of [/^(ابدأ|Start)$/, /^(ابدأ بدون مشروع|ابدأ دون مشروع|Start without a project)$/]) {
  const button = page.getByRole("button", { name: label });
  if (await button.count()) await button.first().click().catch(() => {});
  await wait(1500);
}
await step("model", () => press("[data-nish-model]"));
await page.keyboard.press("Escape");
await step("effort", () => press("[data-nish-effort]"));
await page.keyboard.press("Escape");
await step("plus", () => press("[data-nish-plus], [data-nish-attach]"));
await page.keyboard.press("Escape");
await step("chat", async () => {
  const editor = page.locator('[data-testid="composer-editor"], [contenteditable="true"]').last();
  await editor.click();
  await page.keyboard.type("راجع قائمة الملفات، ثم أصلح اتجاه النص في الطرفية وأخبرني بما تغيّر.");
  await page.keyboard.press("Enter");
  await wait(9000);
});
const approve = page.getByRole("button", { name: /سماح|اسمح|موافق|Allow/ });
if (await approve.count()) await approve.first().click().catch(() => {});
await wait(7000);
await step("chat-done", async () => {});
await step("right-panel", () => press("[data-right-panel-toggle]"));
await step("right-panel-closed", () => press("[data-right-panel-toggle]"));
await step("details", () => press("[data-thread-panel-toggle] button"));
await page.keyboard.press("Escape");
await step("palette", () => page.keyboard.press("Control+k"));
await page.keyboard.press("Escape");
for (const path of [
  "/nish/projects", "/nish/library", "/nish/vault", "/nish/canvas", "/nish/devices", "/nish/freedom", "/nish/account",
  "/usage", "/workflows", "/pull-requests", "/issues", "/settings",
  ..."general appearance chat threads voice keybindings about providers tools secrets projects source-control worktrees diffs scheduled-tasks connections devices browser access maintenance diagnostics labs archived integrations storage"
    .split(" ").map((name) => `/settings/${name}`),
])
  await step(path.slice(1).replaceAll("/", "-"), () => open(path));
writeFileSync(join(out, "english.json"), JSON.stringify(english, null, 1));
await browser.close();
