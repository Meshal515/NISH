// node tools/shapes.mjs <out dir> <t> [name ...]: any moment of NISH's shapes, as a person would see it.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
const { chromium } = createRequire(execSync("npm root -g").toString().trim() + "/")("playwright");
const [, , out, t, ...names] = process.argv, b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
p.on("pageerror", (e) => console.log("error", e.message)); p.on("console", (m) => m.type() === "error" && console.log(m.text()));
for (const n of names) { await p.goto(`file://${import.meta.dirname}/../nish/${n}.html#still`); await p.waitForFunction("window.ready"); await p.evaluate((t) => { window.requestAnimationFrame = () => 0; seek(t); }, +t); await p.screenshot({ path: `${out}/s_${n}.png` }); }
await b.close();
