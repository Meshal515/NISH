// A camera that lands and never parks: after each hit it keeps gliding, a little closer and a little towards where it goes next.
// a list of places, one impact each, and a kick where something hits. Used by films/higgsfield.
import { bezier, clamp, lerp, whip } from "./curve.js";
const kick = (x, damp = 7, w = 11) => (x <= 0 ? 0 : Math.exp(-damp * x) * Math.sin(w * x)), slow = bezier(0.45, 0, 0.75, 0.6), GLIDE = 0.075;
/** shots: { t, d, x, y, s, roll, slow }. punches: [time, how much]. W, H: the frame. */
export function camera(shots, punches = [], start = { x: 960, y: 540, s: 1 }, W = 1920, H = 1080) {
  const at = (t) => {
    let c = { ...start }, r = 0, tip = 0;
    for (const [i, b] of shots.entries()) {
      if (t <= b.t) break; const u = (t - b.t) / b.d, p = b.slow ? slow(clamp(u)) : whip(u, 0.4, 4.6) + 0.075 * kick(t - b.t - 0.4 * b.d), far = (Math.hypot(b.x - c.x, b.y - c.y) * Math.min(c.s, b.s)) / W, z = b.s / c.s;
      let s = c.s * z ** p; const q = Math.abs(z - 1) < 0.04 ? p : (1 / s - 1 / c.s) / (1 / b.s - 1 / c.s), k = lerp(p, q, 0.75); s *= 1 - Math.min(0.24, far * 0.3) * Math.sin(Math.PI * clamp(p)) ** 2;
      c = { x: lerp(c.x, b.x, k), y: lerp(c.y, b.y, k), s }; if (b.roll) r += b.roll * kick(t - b.t - b.d * 0.26, 5.5, 9);
      const n = shots[i + 1]; tip = lerp(tip, n && !b.slow ? (i % 2 ? 0.7 : -0.7) : 0, clamp(p)); if (n && !b.slow && !n.slow) { const a = b.t + b.d * 0.3, v = clamp((t - a) / Math.max(0.3, n.t - a)); c.s *= 1 + GLIDE * v; c.x += (n.x - b.x) * 0.05 * v; c.y += (n.y - b.y) * 0.05 * v; tip = lerp(tip, i % 2 ? -0.7 : 0.7, 0.5 * v); }
    }
    for (const [a, v] of punches) c.s *= 1 + v * kick(t - a, 6, 12); r = ((r + tip) * Math.PI) / 180; return { ...c, r, cos: Math.cos(r), sin: Math.sin(r) };
  };
  const project = (c, x, y) => { const X = (x - c.x) * c.s, Y = (y - c.y) * c.s; return [X * c.cos - Y * c.sin + W / 2, X * c.sin + Y * c.cos + H / 2]; };
  const inside = (g, c, f) => { g.save(); g.translate(W / 2, H / 2); g.rotate(c.r); g.scale(c.s, c.s); g.translate(-c.x, -c.y); f(); g.restore(); };
  return { at, project, inside };
}
