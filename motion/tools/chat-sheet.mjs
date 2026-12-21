// node csheet.mjs out.png times...  : contact sheet of chat.html, plain camera or baked
import { createRequire } from "node:module"; import { execSync } from "node:child_process"; import { createCanvas, loadImage } from "/home/user/NISH/motion/node_modules/@napi-rs/canvas/index.js"; import { existsSync, readFileSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright"); const [, , out, cols, ...ts] = process.argv;
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on("pageerror", (e) => console.log("error", e.message));
await p.goto("file:///home/user/NISH/motion/nish/chat.html#still"); await p.waitForFunction("window.ready"); const cam = "/home/user/NISH/motion/films/freedom/chat-camera.json"; if (existsSync(cam)) await p.evaluate((d) => setCam((t) => { const x = Math.max(0, Math.min(d.n - 1.001, t * d.fps)), i = Math.floor(x), f = x - i; return Object.fromEntries(d.names.map((n, k) => [n, d.data[i][k] * (1 - f) + d.data[i + 1][k] * f])); }), JSON.parse(readFileSync(cam)));
const n = +cols, w = Math.floor(1960 / n), h = Math.round(w * 9 / 16), c = createCanvas(w * n, h * Math.ceil(ts.length / n)), x = c.getContext("2d");
for (const [i, t] of ts.entries()) { await p.evaluate((t) => seek(t), +t); const im = await loadImage(await p.screenshot()); x.drawImage(im, (i % n) * w, Math.floor(i / n) * h, w - 4, h - 4); }
writeFileSync(out, c.toBuffer("image/png")); await b.close();
