// node tools/shoot-thread.mjs: the finished chat, flat and without its composer, for the moment NISH reloads.
import { execSync } from "node:child_process"; import { mkdirSync } from "node:fs"; import { createRequire } from "node:module"; import { ROOT } from "./host.mjs";
const { chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright"); mkdirSync(`${ROOT}/cache`, { recursive: true });
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 }); await p.goto(`file://${ROOT}/nish/chat.html#still`); await p.waitForFunction("window.ready");
await p.evaluate(() => { setCam(() => ({ x: 960, y: 540, s: 1, yaw: 0, pitch: 0, roll: 0 })); seek(11.4); document.head.insertAdjacentHTML("beforeend", "<style>html,body{background:transparent!important}#comp,#ptr,#pool,#vig,.dof{display:none!important}</style>"); });
await p.screenshot({ path: `${ROOT}/cache/thread.png`, omitBackground: true, clip: { x: 0, y: 0, width: 1440, height: 810 } }); await b.close();
