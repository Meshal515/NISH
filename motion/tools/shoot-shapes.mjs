// node tools/shoot-shapes.mjs [plan|variants|<id> ...]: the six shapes as the film needs them.
// plan: where every panel and the composer sit, and the bare ground. <id>: its moving frames. variants: the quick ones.
import { execSync } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pieces } from "../films/freedom/cast.js";
import { ROOT } from "./host.mjs";
import { DUR, HOPS, SHAPES, VARIANTS, WALL } from "../films/freedom/shots.js";
const { chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright");
const b = await chromium.launch(), open = async (id, dpr = 1.5) => { const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: dpr }); p.on("pageerror", (e) => { throw e; }); await p.goto(`file://${ROOT}/nish/${id}.html#film`); await p.waitForFunction("window.ready"); return p; };
const made = (f) => statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0, born = (id) => Math.max(...[`${id}.html`, "nish.js", "nish.css"].map((f) => made(`${ROOT}/nish/${f}`)));
for (const job of process.argv.slice(2)) {
  if (job === "plan") {
    const out = {}; mkdirSync(`${ROOT}/cache/ground`, { recursive: true });
    for (const s of SHAPES) { const p = await open(s.id); out[s.id] = await p.evaluate(() => { const r = rects(); r.ph = $("[data-composer] .ph").textContent; r.bg = getComputedStyle(document.body).backgroundColor; return r; }); await p.addStyleTag({ content: "body > *:not(#grid){visibility:hidden!important} body *:not(#grid){visibility:hidden!important}" }); await p.screenshot({ path: `${ROOT}/cache/ground/${s.id}.png` }); await p.close(); }
    writeFileSync(`${ROOT}/films/freedom/shapes.json`, JSON.stringify({ shapes: SHAPES.map((s) => ({ ...s, ...out[s.id] })), hops: HOPS, wall: WALL, dur: DUR, variants: VARIANTS.length, pieces: pieces() }));
  } else if (job === "variants") {
    mkdirSync(`${ROOT}/cache/variants`, { recursive: true });
    for (const [i, v] of VARIANTS.entries()) { const z = v.clip ? 1280 / v.clip[2] : 1, p = await open(v.id, 1.5 * z); await p.evaluate(([t, flip]) => { if (flip) document.body.classList.toggle("light"); document.body.classList.toggle("flip", !!flip); seek(t); }, [v.t ?? 2.6, v.flip]); const [x, y, w] = v.clip ?? [0, 0, 1280]; await p.screenshot({ path: `${ROOT}/cache/variants/${String(i).padStart(2, "0")}.png`, clip: { x, y, width: w, height: (w * 9) / 16 } }); await p.close(); }
  } else {
    const s = SHAPES.find((o) => o.id === job), dir = `${ROOT}/cache/${job}`, p = await open(job); mkdirSync(dir, { recursive: true });
    for (let f = 0; f < Math.round(s.dur * 60); f++) { const file = `${dir}/${String(f).padStart(4, "0")}.jpg`; if (made(file) > born(job)) continue; await p.evaluate((t) => seek(t), f / 60 - 0.12); await p.screenshot({ path: file, type: "jpeg", quality: 97 }); }
    await p.close();
  }
}
await b.close();
