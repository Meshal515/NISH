// node tools/shoot-page.mjs chat|chat-30 [from to]: photographs the page through Blender's camera.
// Every frame is several real moments across the shutter, averaged: more of them the faster the lens moves.
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { execSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { ROOT } from "./host.mjs";
import { SHOTS } from "../films/freedom/shots.js";
const { chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright");
const [, , name, a, z, part] = process.argv, JOBS = 4, shot = SHOTS[name], cam = JSON.parse(readFileSync(`${ROOT}/films/freedom/${shot.camera}`)), FPS = 60, SHUTTER = 0.7, W = 1920, H = 1080, dir = `${ROOT}/cache/${name}`;
mkdirSync(dir, { recursive: true });
const at = (t) => { const x = Math.max(0, Math.min(cam.n - 1.001, t * cam.fps)), i = Math.floor(x), f = x - i; return cam.data[i].map((v, k) => v * (1 - f) + cam.data[i + 1][k] * f); };
const moved = (p, q) => Math.hypot((q[0] - p[0]) * p[2], (q[1] - p[1]) * p[2]) + (Math.abs(q[2] - p[2]) / p[2]) * 900 + (Math.abs(q[3] - p[3]) + Math.abs(q[4] - p[4])) * 9 + Math.abs(q[5] - p[5]) * 16;
const clock = shot.pace ?? ((t) => t), count = (t) => Math.max(1, Math.min(30, Math.round(moved(at(clock(t - SHUTTER / 120)), at(clock(t + SHUTTER / 120))) / 3.2)), ...shot.quick.map(([s, e, n]) => (t > s && t < e ? n : 1)));
// A frame is kept only while it is newer than everything it was made from.
const made = (f) => statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0, born = Math.max(...["nish/chat.html", "nish/nish.js", "nish/nish.css", `films/freedom/${shot.camera}`].map((f) => made(`${ROOT}/${f}`))), fresh = (f) => made(f) > born;
const from = Math.round((a ?? 0) * FPS), to = Math.round((z ?? shot.end) * FPS), todo = []; for (let f = from; f < to; f++) if (!fresh(`${dir}/${String(f).padStart(5, "0")}.png`)) todo.push(f);
if (part === undefined) { // one browser and one process each, so no two of them wait for the same compositor
  const t0 = Date.now(); console.log(`${name}: ${todo.length} frames to take`);
  await Promise.all(Array.from({ length: JOBS }, (_, k) => new Promise((ok, no) => spawn(process.execPath, [process.argv[1], name, a ?? 0, z ?? shot.end, k], { stdio: "inherit" }).on("exit", (c) => (c ? no(new Error("part " + k)) : ok())))));
  console.log(`${name}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} else {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: W, height: H } }); p.on("pageerror", (e) => { throw e; }); await p.goto(`file://${ROOT}/nish/chat.html#still`); await p.waitForFunction("window.ready");
  await p.evaluate(([d, plan]) => { setPlan(plan); setCam((t) => { const x = Math.max(0, Math.min(d.n - 1.001, t * d.fps)), i = Math.floor(x), f = x - i; return Object.fromEntries(d.names.map((n, k) => [n, d.data[i][k] * (1 - f) + d.data[i + 1][k] * f])); }); }, [cam, shot.plan]);
  const c = createCanvas(W, H), x = c.getContext("2d", { willReadFrequently: true }), sum = new Float32Array(W * H * 4), id = x.createImageData(W, H);
  for (const [i, f] of todo.entries()) {
    if (i % JOBS !== +part) continue;
    const t = f / FPS, n = count(t); sum.fill(0);
    for (let k = 0; k < n; k++) { await p.evaluate((t) => seek(t), clock(Math.max(0, n === 1 ? t : t + ((k + 0.5) / n - 0.5) * (SHUTTER / FPS)))); x.drawImage(await loadImage(await p.screenshot({ type: "jpeg", quality: 98 })), 0, 0); const px = x.getImageData(0, 0, W, H).data; for (let i = 0; i < sum.length; i++) sum[i] += px[i]; }
    for (let i = 0; i < sum.length; i++) id.data[i] = sum[i] / n + 0.5; x.putImageData(id, 0, 0); writeFileSync(`${dir}/${String(f).padStart(5, "0")}.png`, c.toBuffer("image/png"));
  }
  await b.close();
}
