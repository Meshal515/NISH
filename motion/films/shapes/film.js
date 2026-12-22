// "Give me a canvas. I'll point, you build." The composer comes to the middle, is written in, and opens: inside it is the canvas, seen from as
// close as the thing that matters. A hand takes the corner of a small number and pulls. The number becomes the poster, the lens is pulled
// back with it, and there are three answers. One is chosen.
import { existsSync, readFileSync } from "node:fs"; import { Image } from "@napi-rs/canvas"; import { bezier, clamp, lerp } from "../../kernel/curve.js"; import { pill } from "../../kernel/shape.js";
import * as UI from "../freedom/app-ui.js"; import { icon, INK, IVORY, ivory, MUTED, pointer, text } from "../freedom/app-ui.js"; import { rr } from "../studio/scene.js"; import { AT, go } from "./move.js"; export { AT };
export const W = 1920, H = 1080, FPS = 60, SHUTTER = 0.5, DUR = AT.out + 0.05, PLATES = { before: "cache/joint/higgsfield.png" }; const E = AT, ASK = "Give me a canvas. I'll point, you build.", root = new URL("../../cache/shapes/design/", import.meta.url), kept = new Map(), HANDS = {};
for (const i of [0, 1, 2, 3]) { const f = new URL(`hands-${i}.json`, root); if (existsSync(f)) Object.assign(HANDS, JSON.parse(readFileSync(f, "utf8"))); }
const page = (i) => { if (!kept.has(i)) { const f = new URL(`${String(i).padStart(4, "0")}.jpg`, root); if (kept.size > 8) kept.delete(kept.keys().next().value); let im = null; if (existsSync(f)) { im = new Image(); im.src = readFileSync(f); } kept.set(i, im); } return kept.get(i); };
let P = {}, soft = null; export function load(a) { P = a.plates; UI.usePath2D(a.Path2D); if (P.before) { soft = a.canvas(W, H); const g = soft.getContext("2d"); g.filter = "blur(26px)"; g.drawImage(P.before, -40, -22, W + 80, H + 44); g.filter = "none"; } }
const OPEN = bezier(0.62, 0, 0.12, 1), at = (t, k) => { const f = clamp(t * 60, Math.floor(E.open * 60) - 2, Math.ceil((E.out + 0.1) * 60)), i = Math.floor(f), a = HANDS[i] ?? [1200, 640, 1400, 900], b = HANDS[i + 1] ?? a; return [lerp(a[k], b[k], f - i), lerp(a[k + 1], b[k + 1], f - i)]; };
function box(t) { const up = go(t, 0.02, 0.56), op = OPEN(clamp((t - E.open) / 0.56)), w = lerp(960, 1560, up), h = lerp(78, 176, up), y = lerp(1180, 540, up); return { x: lerp(960 - w / 2, 0, op), y: lerp(y - h / 2, 0, op), w: lerp(w, W, op), h: lerp(h, H, op), r: lerp(h / 2, 0, op ** 1.6), op, k: h / 78 }; }
// the hand: comes to the corner, holds it, lets go, goes and chooses
const SOFT = bezier(0.5, 0, 0.12, 1); function hand(t) { const corner = at(t, 0), use = at(t, 2), a = SOFT(clamp((t - E.hold + 0.62) / 0.52)), b = SOFT(clamp((t - 4.38) / 0.62)), x = lerp(1560, corner[0], a), y = lerp(1010, corner[1], a ** 1.15); return [lerp(x, use[0] + 26, b), lerp(y, use[1] + 10, b)]; }
const seen = (t) => clamp((t - E.hold + 0.62) / 0.15) * clamp((E.use + 0.62 - t) / 0.2), press = (t) => 1 - 0.13 * clamp((t - E.hold) / 0.08) * clamp((4.25 - t) / 0.12) - 0.18 * Math.exp(-(((t - E.use) / 0.05) ** 2));
export function draw(g, t, label = true) {
  g.fillStyle = INK; g.fillRect(0, 0, W, H); const b = box(t), away = go(t, 0, 0.6);
  if (b.op < 1) {
    if (P.before) { const z = lerp(1, 0.94, away); g.save(); g.translate(960, 540); g.scale(z, z); g.translate(-960, -540); g.globalAlpha = 1 - away; g.drawImage(P.before, 0, 0, W, H); if (soft) { g.globalAlpha = away; g.drawImage(soft, 0, 0, W, H); } g.restore(); g.fillStyle = `rgba(8,8,8,${0.62 * away})`; g.fillRect(0, 0, W, H); }
    g.save(); g.shadowColor = "rgba(0,0,0,.65)"; g.shadowBlur = 80; g.shadowOffsetY = 26; rr(g, b.x, b.y, b.w, b.h, b.r); g.fillStyle = "#1c1c1b"; g.fill(); g.restore();
  }
  if (b.op > 0) { const im = page(Math.min(Math.ceil((E.out + 0.1) * 60), Math.max(Math.floor(E.open * 60) - 2, Math.round(t * 60)))); g.save(); rr(g, b.x, b.y, b.w, b.h, b.r); g.clip(); if (im) { const z = lerp(0.8, 1, b.op); g.translate(960, 540); g.scale(z, z); g.translate(-960, -540); g.globalAlpha = clamp((t - E.open - 0.04) / 0.14); g.drawImage(im, 0, 0, W, H); } g.restore(); }
  if (b.op < 1) {
    const o = 1 - clamp((t - E.send - 0.03) / 0.1), k = b.k, cy = b.y + b.h / 2, n = Math.floor(clamp((t - E.type[0]) / (E.type[1] - E.type[0])) * ASK.length), s = ASK.slice(0, n); if (o > 0) { g.save(); g.globalAlpha = o; rr(g, b.x, b.y, b.w, b.h, b.r); g.strokeStyle = "#3f3f3c"; g.lineWidth = 2.4; g.stroke(); g.clip(); g.fillStyle = ivory(0.065); g.beginPath(); g.arc(b.x + 39 * k, cy, 29 * k, 0, 7); g.fill(); icon(g, "plus", b.x + 39 * k, cy, 28 * k, IVORY);
      text(g, s || "Message Opus", b.x + 80 * k, cy + 9.5 * k, 27 * k, { c: s ? IVORY : MUTED }); g.font = UI.FONT(27 * k); if (n < ASK.length || (t * 1.05) % 1 < 0.6) { g.fillStyle = UI.CORAL; pill(g, b.x + 80 * k + (s ? g.measureText(s).width + 5 : -4), cy - 16 * k, 4, 32 * k); g.fill(); }
      icon(g, "mic", b.x + b.w - 96 * k, cy, 26 * k, ivory(0.6)); const on = clamp((t - E.type[0]) * 6), pr = 1 - 0.18 * Math.exp(-(((t - E.send) / 0.05) ** 2)); g.translate(b.x + b.w - 39 * k, cy); g.scale(pr, pr); g.fillStyle = `rgb(${lerp(56, 232, on)},${lerp(56, 146, on)},${lerp(54, 124, on)})`; g.beginPath(); g.arc(0, 0, 29 * k, 0, 7); g.fill(); g.strokeStyle = on > 0.5 ? "#0b0a08" : "#c9c7c0"; g.lineWidth = 2.7 * k; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(0, 9 * k); g.lineTo(0, -8.5 * k); g.moveTo(-7.8 * k, -0.6 * k); g.lineTo(0, -8.5 * k); g.lineTo(7.8 * k, -0.6 * k); g.stroke(); g.restore(); }
  }
  const o = seen(t); if (o > 0) { const [x, y] = hand(t); g.save(); g.globalAlpha = o; pointer(g, x, y, 1.9, press(t)); g.restore(); }
  if (!label) return; g.fillStyle = "rgba(8,8,8,.86)"; pill(g, 1482, 24, 398, 42); g.fill(); text(g, "FREEDOM CONCEPT · NOT SHIPPED", 1856, 52, 20, { w: 500, c: ivory(0.66), align: "right", track: 1 });
}
export function probe(t) { const b = box(t), h = seen(t) > 0 ? hand(t) : [0, 0]; return b.op < 1 ? [b.x, b.y, b.x + b.w, b.y + b.h, ...h] : [0, 0, W, H, ...h]; }
