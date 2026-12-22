// First the page as it is, photographed through a moving lens (nish/chat.html, see tools/shoot-page.mjs): somebody asks for voice, Opus
// thinks, writes, tries a real call, and says when to reload. The reload opens from the button that was pressed, onto the same composer
// with one new button in it, and the studio film goes on from there.
import { existsSync, readFileSync } from "node:fs"; import { Image } from "@napi-rs/canvas"; import { bezier, clamp } from "../../kernel/curve.js"; import { pill } from "../../kernel/shape.js";
import { INK, ivory, text } from "../freedom/app-ui.js"; import * as studio from "../studio/film.js"; import { DUR, LEAD, R } from "./score.js";
export const { W, H, FPS, SHUTTER, PLATES, load } = studio; export { DUR };
const FROM = [1662, 573], LAST = Math.round(R * 60) + 4; // photographed at this pace: node tools/shoot-page.mjs voice
const kept = new Map(), frame = (i) => { if (!kept.has(i)) { const f = new URL(`../../cache/voice/${String(i).padStart(5, "0")}.png`, import.meta.url); if (kept.size > 12) kept.delete(kept.keys().next().value); let im = null; if (existsSync(f)) { im = new Image(); im.src = readFileSync(f); } kept.set(i, im); } return kept.get(i); };
export function draw(g, t) {
  const p = clamp((t - R) / 0.66), ring = bezier(0.35, 0, 0.25, 1)(p); if (ring >= 1) return studio.draw(g, t - R + LEAD); g.fillStyle = INK; g.fillRect(0, 0, W, H);
  const a = frame(Math.min(LAST, Math.round(t * 60))); if (a) g.drawImage(a, 0, 0, W, H); // its blur is already in it
  if (ring > 0) { const rad = ring * 2050, [x, y] = FROM, k = Math.sin(Math.PI * clamp(ring * 1.05)) ** 0.7; g.save(); g.beginPath(); g.arc(x, y, rad, 0, 7); g.clip(); studio.draw(g, t - R + LEAD); g.restore(); g.save(); g.globalCompositeOperation = "lighter"; const e = g.createRadialGradient(x, y, Math.max(0, rad - 260), x, y, rad + 70); for (const [o, v] of [[0, 0], [0.7, 0.1], [0.78, 0.32], [0.8, 0.1], [1, 0]]) e.addColorStop(o, ivory(v * k)); g.fillStyle = e; g.fillRect(0, 0, W, H); g.strokeStyle = ivory(0.95 * k); g.lineWidth = 3; g.beginPath(); g.arc(x, y, rad, 0, 7); g.stroke(); g.restore(); }
  g.fillStyle = "rgba(8,8,8,.86)"; pill(g, 1482, 24, 398, 42); g.fill(); text(g, "FREEDOM CONCEPT · NOT SHIPPED", 1856, 52, 20, { w: 500, c: ivory(0.66), align: "right", track: 1 });
}
export function probe(t) { const a = studio.probe(Math.max(0, t - R + LEAD)); return [...a, clamp((t - R) / 0.66) * (t < R + 0.66 ? 90 : 0), 0]; }
