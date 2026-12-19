// Photographs the installed Windows app, screen by screen, through its own debugging port. Test-only.
import { execFileSync } from "node:child_process";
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
page.on("pageerror", (error) => console.log("ERR", `after shot ${count}`, (error.stack ?? error.message).slice(0, 600)));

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
// The app keeps its address in the hash: the browser's own history would leave the page where it was.
const open = async (path) => {
  await page.evaluate((to) => { location.hash = to; }, path);
  await wait(2500);
};
// The real window, moved by Windows itself, so its own buttons and the page agree on the size.
const resize = async (size) => {
  const script = new URL("windows-size.ps1", import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, "");
  try {
    console.log("size", size, execFileSync("pwsh", ["-NoProfile", "-File", script, size], { encoding: "utf8" }).trim());
  } catch (error) {
    console.log("size failed", size, String(error.stderr ?? error).slice(0, 300));
  }
  await wait(1800);
  console.log("inner", size, await page.evaluate(() => `${innerWidth}x${innerHeight}`));
};
const click = (name) => page.getByRole("button", { name }).locator("visible=true").first().click();
const press = (selector) => page.locator(selector).locator("visible=true").first().click();

console.log("url", page.url(), await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir, document.documentElement.className, innerWidth, innerHeight, devicePixelRatio].join(" | ")));
await step("welcome", async () => {});
await page.evaluate(() => localStorage.setItem("nish.intro.v1", "1"));
await resize("max");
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
await step("plus", () => press("[data-nish-plus]"));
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
await step("mic", () => press('[data-chat-composer-footer] button:has(.lucide-mic)'));
await page.keyboard.press("Escape");
await wait(800);
// No speech model on this machine, so the recorder's own markup stands in the footer to check how it sits.
await step("recorder-markup", () => page.evaluate(() => {
  const bars = Array.from({ length: 40 }, (_, i) => `<i style="transform:scaleY(${0.15 + 0.8 * Math.abs(Math.sin(i))})"></i>`).join("");
  const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="${d}"/></svg>`;
  document.querySelector('[data-chat-composer-actions="right"]')?.insertAdjacentHTML("beforeend",
    `<span id="shot-recorder" data-nish-mic data-listening="recording" class="inline-flex"><span class="nish-mic-inline"><button>${icon("M18 6 6 18M6 6l12 12")}</button><span class="nish-voice-center"><span class="nish-voice-hint">أستمع إليك</span><span class="nish-voice-level"><span class="nish-voice-wave" style="flex:1">${bars}</span></span><time dir="ltr">0:07</time></span><button data-accept>${icon("M20 6 9 17l-5-5")}</button></span></span>`);
}));
await page.evaluate(() => document.getElementById("shot-recorder")?.remove());
await step("details", () => press("[data-thread-panel-toggle] button"));
await page.keyboard.press("Escape");
await step("terminal", () => page.keyboard.press("Control+j"));
// The shell needs a moment to start; then it must answer what is typed, without a click first.
await step("terminal-typed", async () => {
  await wait(6000);
  await page.keyboard.type("echo nish-ok");
  await page.keyboard.press("Enter");
  await wait(2000);
});
await page.keyboard.press("Control+j");
await press("[data-thread-panel-toggle] button").catch(() => {});
// The speech model downloads on first use; once it is in, the fake microphone records for real.
for (let i = 0; i < 40 && (await page.locator('[data-chat-composer-footer] button:has(.lucide-mic)').count()) === 0; i++) await wait(3000);
await step("mic-recording", async () => {
  await press('[data-chat-composer-footer] button:has(.lucide-mic)');
  await page.locator("[data-nish-mic][data-listening=recording]").waitFor({ timeout: 25000 });
  await wait(2500);
});
await step("mic-accepted", async () => {
  await press("[data-nish-mic] [data-accept]");
  await wait(6000);
});
await page.keyboard.press("Escape");
await step("right-panel", () => press("[data-right-panel-toggle]"));
for (const [id, name] of [["browser", /^المتصفح/], ["terminal", /^الطرفية/], ["files", /^الملفات/], ["device", /^جهاز/], ["team", /^الفريق/], ["side-chat", /^محادثة جانبية/]]) {
  await step(`panel-${id}`, async () => {
    const entry = page.locator("[data-preview-panel-mode], [data-workspace-area=panel]").getByRole("button", { name }).locator("visible=true");
    if (!(await entry.count())) {
      await page.locator("[data-workspace-area=panel] button:has(.lucide-plus)").locator("visible=true").first().click();
      await wait(700);
    }
    const menu = page.getByRole("menuitem", { name }).locator("visible=true");
    await ((await menu.count()) ? menu.first() : entry.first()).click();
    await wait(2500);
  });
  if (id === "device") await page.keyboard.press("Escape");
}
await page.keyboard.press("Escape");
await step("right-panel-closed", () => press("[data-right-panel-toggle]"));
await step("palette", () => page.keyboard.press("Control+k"));
await page.keyboard.press("Escape");
const chat = await page.evaluate(() => location.hash.slice(1));
const places = [
  "/nish/projects", "/nish/library", "/nish/vault", "/nish/canvas", "/nish/devices", "/nish/freedom", "/nish/account",
  "/usage", "/workflows", "/pull-requests", "/issues",
  ..."general appearance chat threads voice keybindings about providers tools secrets projects source-control worktrees diffs scheduled-tasks connections devices browser access maintenance diagnostics labs archived integrations storage beta snap-shot open-source-licenses"
    .split(" ").map((name) => `/settings/${name}`),
];
const named = (path) => path.slice(1).replaceAll("/", "-");
for (const path of places) await step(named(path), () => open(path));
// The same window at the sizes people use, from the smallest it allows.
for (const size of ["min", "900x650", "1280x800", "1600x900"]) {
  await resize(size);
  await step(`chat-${size}`, () => open(chat));
  await step(`details-${size}`, () => press("[data-thread-panel-toggle] button"));
  await press("[data-thread-panel-toggle] button").catch(() => {});
  await page.keyboard.press("Escape");
  await wait(700);
  await step(`model-${size}`, () => press("[data-nish-model]"));
  await page.keyboard.press("Escape");
  await wait(700);
  await step(`plus-${size}`, () => press("[data-nish-plus]"));
  await page.keyboard.press("Escape");
  await step(`panel-${size}`, () => press("[data-right-panel-toggle]"));
  await wait(700);
  // Below 980px the panel is a sheet, which Escape closes; above it, its own button does.
  if (await page.evaluate(() => innerWidth <= 980)) await page.keyboard.press("Escape");
  else await press("[data-right-panel-toggle]").catch(() => {});
  await wait(700);
  for (const path of ["/settings/general", "/nish/canvas", "/nish/vault"]) await step(`${named(path)}-${size}`, () => open(path));
}
await resize("max");
await page.emulateMedia({ colorScheme: "dark" });
for (const path of [chat, "/nish/projects", "/nish/library", "/nish/vault", "/nish/canvas", "/settings/general", "/settings/providers", "/usage"])
  await step(`dark-${path === chat ? "chat" : named(path)}`, () => open(path));
await open(chat);
await step("dark-model", () => press("[data-nish-model]"));
await page.keyboard.press("Escape");
await step("dark-plus", () => press("[data-nish-plus]"));
await page.keyboard.press("Escape");
await page.emulateMedia({ colorScheme: null });
writeFileSync(join(out, "english.json"), JSON.stringify(english, null, 1));
await browser.close();
