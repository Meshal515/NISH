// node tools/fit.mjs <measured.json> [name]: finds which curve, with which numbers, a measured movement follows.
// Samples are [[seconds, progress 0..1], ...]. The answer is an estimate from pixels, not the original's keys.
import { readFileSync } from "node:fs";
import { bezier, settleTo, spring, strike, whip } from "../kernel/curve.js";
const lim = (v, a, b) => Math.min(b, Math.max(a, v));
// The limits each number is held to while fitting, so that what is printed is what was used.
const HOLD = { strike: [[0.02, 2], [0.1, 1.3], [0.3, 12], [0.03, 0.97]], spring: [[0.3, 12], [0.03, 0.97]], settle: [[0.005, 9]], whip: [[0.05, 0.95], [0.5, 14]], bezier: [[0, 1], null, [0, 1]] };
const lim2 = (n, i, v) => (HOLD[n][i] ? lim(v, ...HOLD[n][i]) : v);
const held = (n, p) => p.map((v, i) => lim2(n, i, v));
export const FAMILIES = {
  strike: { x0: [0.22, 0.95, 2, 0.3], f: (p, t) => strike(t, ...held("strike", p)) },
  spring: { x0: [2, 0.5, 0], f: (p, t) => spring(t, ...held("spring", p)) },
  settle: { x0: [0.08], f: (p, t) => settleTo(t, ...held("settle", p)) },
  whip: { x0: [0.4, 5], f: (p, t, d) => whip(t / d, ...held("whip", p)) },
  bezier: { x0: [0.3, 0, 0.2, 1], f: (p, t, d) => bezier(...held("bezier", p))(t / d) },
};
function minimise(f, x0) { // Nelder-Mead
  let s = [x0, ...x0.map((_, i) => x0.map((v, j) => (i === j ? v * 1.25 + 0.05 : v)))].map((x) => ({ x, y: f(x) }));
  for (let n = 0; n < 1500; n++) {
    s.sort((a, b) => a.y - b.y); const w = s.at(-1), c = x0.map((_, j) => s.slice(0, -1).reduce((a, p) => a + p.x[j], 0) / (s.length - 1));
    const go = (k) => { const x = c.map((v, j) => v + k * (w.x[j] - v)); return { x, y: f(x) }; }, r = go(-1);
    if (r.y < s[0].y) { const e = go(-2); s[s.length - 1] = e.y < r.y ? e : r; } else if (r.y < s.at(-2).y) s[s.length - 1] = r;
    else { const k = go(0.5); if (k.y < w.y) s[s.length - 1] = k; else s = s.map((p) => { const x = p.x.map((v, j) => (v + s[0].x[j]) / 2); return { x, y: f(x) }; }); }
  }
  return s.sort((a, b) => a.y - b.y)[0];
}
export function fit(samples) {
  const d = samples.at(-1)[0];
  return Object.entries(FAMILIES).map(([name, { x0, f }]) => { const b = minimise((p) => Math.sqrt(samples.reduce((a, [t, v]) => a + (f(p, t, d) - v) ** 2, 0) / samples.length), x0); return { name, p: b.x.map((v, i) => +(lim2(name, i, v)).toFixed(3)), rms: b.y }; }).sort((a, b) => a.rms - b.rms);
}
if (process.argv[1] === import.meta.filename) for (const [k, m] of Object.entries(JSON.parse(readFileSync(process.argv[2], "utf8")))) {
  if (process.argv[3] && process.argv[3] !== k) continue;
  console.log(`${k}: ${m.what}`); for (const r of fit(m.samples)) console.log(`   ${r.name.padEnd(7)} off by ${(r.rms * 100).toFixed(1)}%  [${r.p.join(", ")}]`);
}
