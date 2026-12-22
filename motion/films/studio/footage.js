// The video somebody drops into the studio: a real one, if its frames are in cache/clips/duel; the drawn harbour if not.
// One locked camera was filmed, so the shots are cut from it: only its strong moments, and always from far enough to see both swords.
//   mkdir -p cache/clips/duel && ffmpeg -i duel.mp4 -vf "eq=contrast=1.12:brightness=0.035:saturation=1.25:gamma=1.12" -q:v 2 -start_number 0 cache/clips/duel/%04d.jpg && python3 tools/sketch.py
import { clamp, lerp } from "../../kernel/curve.js";
import { FH, FW, harbour, SHOTS, spill } from "./harbour.js";
export { FH, FW };
// from this second, frames a to b, framed from c to d: centre x, centre y, width, in parts of the picture
const CUT = [
  { at: 0, a: 4, b: 52, c: [0.5, 0.5, 0.99], d: [0.5, 0.5, 0.95] }, { at: 3, a: 44, b: 56, c: [0.54, 0.5, 0.88], d: [0.54, 0.5, 0.85] },
  { at: 6, a: 76, b: 82, c: [0.52, 0.5, 0.92], d: [0.5, 0.5, 0.9] }, { at: 7.6, a: 83, b: 90, c: [0.48, 0.5, 0.94], d: [0.48, 0.5, 0.91] }, { at: 9.4, a: 164, b: 170, c: [0.52, 0.5, 0.94], d: [0.52, 0.5, 0.9] },
  { at: 11, a: 198, b: 203, c: [0.45, 0.5, 0.88], d: [0.45, 0.5, 0.86] }, { at: 12.46, a: 206, b: 213, c: [0.45, 0.5, 0.86], d: [0.45, 0.5, 0.82] }, { at: 16.5, a: 213, b: 218, c: [0.47, 0.5, 0.96], d: [0.47, 0.5, 0.92] },
  { at: 20, a: 228, b: 234, c: [0.5, 0.5, 0.9], d: [0.5, 0.5, 0.87] }, { at: 25, a: 234, b: 239, c: [0.5, 0.5, 0.94], d: [0.5, 0.5, 0.99] }, { at: 30.01 },
];
const name = (i) => `cache/clips/duel/${String(i).padStart(4, "0")}.jpg`;
export const PLATES = Object.fromEntries([...CUT.slice(0, -1).flatMap(({ a, b }) => Array.from({ length: b - a + 1 }, (_, i) => [`duel${a + i}`, name(a + i)])), ...[0, 1, 2, 3].map((i) => [`sketch${i}`, `cache/clips/duel/sketch${i}.png`])]);
export function reel(plates = {}) {
  if (!plates.duel206 || !plates.sketch0) return { draw: harbour, spill, shots: SHOTS, keys: [3, 8.5, 13.4, 25], notes: [["Hold on the birds", "a little longer."], ["The lamp should", "come on here."], ["End on the boat,", "not the houses."]] };
  return {
    sketch: [0, 1, 2, 3].map((i) => plates[`sketch${i}`]), keys: [1, 8.6, 12.5, 21.5], shots: [{ at: 0, name: "Face off" }, { at: 6, name: "The swing" }, { at: 11, name: "The clash" }, { at: 20, name: "On one knee" }], notes: [["Stay on the blade", "a little longer."], ["The sparks should", "hit right here."], ["End on the knight,", "on one knee."]],
    draw(g, s) { let i = 0; while (s >= CUT[i + 1].at && i < CUT.length - 2) i++; const k = CUT[i], u = clamp((s - k.at) / (CUT[i + 1].at - k.at)), im = plates[`duel${Math.min(k.b, k.a + Math.floor(u * (k.b - k.a + 1)))}`], [x, y, w] = k.c.map((v, j) => lerp(v, k.d[j], u)), sw = w * im.width, sh = (sw * FH) / FW; g.drawImage(im, clamp(x * im.width - sw / 2, 0, im.width - sw), clamp(y * im.height - sh / 2, 0, im.height - sh), sw, sh, 0, 0, FW, FH); },
    spill: (s) => (s >= 12.46 && s < 16.5 ? ["255,150,78", 0.95] : ["112,150,190", 0.34]),
  };
}
