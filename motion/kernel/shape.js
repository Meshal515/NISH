// Shapes as things with a skeleton, so a morph bends and slides instead of cross-dissolving.
import { lerp } from "./curve.js";
const D = Math.PI / 180;

/**
 * A strip: one straight middle, a wing at each end. Every field is a number, so any two strips can be
 * mixed, each field on its own curve. A bar, a rule, a bracket and a letter's stem are the same object.
 *   x,y middle · r angle of the middle (90 = upright) · l its length · w thickness
 *   l1,b1 / l2,b2 length and bend of the start / end wing · c1,c2 cut angle of the ends (90 = square)
 */
export const FIELDS = ["x", "y", "r", "l", "w", "l1", "b1", "l2", "b2", "c1", "c2", "a"];
export const strip = (o) => ({ x: 0, y: 0, r: 90, l: 100, w: 20, l1: 0, b1: 0, l2: 0, b2: 0, c1: 90, c2: 90, a: 1, ...o });
export function mixStrip(a, b, p) {
  const o = {};
  for (const f of FIELDS) o[f] = lerp(a[f], b[f], typeof p === "function" ? p(f) : p);
  return o;
}

export function skeleton(s) {
  const d = [Math.cos(s.r * D), Math.sin(s.r * D)];
  const p1 = [s.x - (d[0] * s.l) / 2, s.y - (d[1] * s.l) / 2];
  const p2 = [s.x + (d[0] * s.l) / 2, s.y + (d[1] * s.l) / 2];
  const a1 = (s.r + 180 + s.b1) * D, a2 = (s.r + s.b2) * D;
  return [
    [p1[0] + Math.cos(a1) * s.l1, p1[1] + Math.sin(a1) * s.l1], p1, p2,
    [p2[0] + Math.cos(a2) * s.l2, p2[1] + Math.sin(a2) * s.l2],
  ];
}

/** The strip's outline: mitred corners, ends cut at their own angle (the mark's ends are cut upright). */
export function outline(s) {
  const pts = skeleton(s).filter((p, i, a) => (i === 0 ? s.l1 > 0.01 : i === 3 ? s.l2 > 0.01 : true));
  const h = s.w / 2, n = pts.length, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(n - 1, i + 1)];
    const din = i ? unit(a, b) : unit(b, c), dout = i < n - 1 ? unit(b, c) : unit(a, b);
    let mx, my;
    if (i === 0 || i === n - 1) {
      const cut = (i === 0 ? s.c1 : s.c2) * D, g = Math.max(0.2, Math.abs(Math.sin(cut)));
      const ang = Math.atan2(din[1], din[0]) + cut;
      mx = (Math.cos(ang) * h) / g; my = (Math.sin(ang) * h) / g;
    } else {
      const nx = -(din[1] + dout[1]), ny = din[0] + dout[0], m = Math.hypot(nx, ny) || 1;
      const k = Math.min(3, 1 / Math.max(0.3, (nx * -din[1] + ny * din[0]) / m));
      mx = (nx / m) * h * k; my = (ny / m) * h * k;
    }
    L.push([b[0] + mx, b[1] + my]); R.unshift([b[0] - mx, b[1] - my]);
  }
  return [...L, ...R];
}
const unit = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], m = Math.hypot(x, y) || 1; return [x / m, y / m]; };

export function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
}

/** Trim paths: the part of a polyline between two fractions of its length. */
export function trim(pts, from, to) {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = seg.reduce((a, b) => a + b, 0), A = from * total, B = to * total, out = [];
  let d = 0;
  for (let i = 0; i < seg.length; i++) {
    const s = Math.max(A, d), e = Math.min(B, d + seg[i]);
    if (e > s && seg[i]) {
      const q = (v) => [lerp(pts[i][0], pts[i + 1][0], (v - d) / seg[i]), lerp(pts[i][1], pts[i + 1][1], (v - d) / seg[i])];
      if (!out.length) out.push(q(s));
      out.push(q(e));
    }
    d += seg[i];
  }
  return out;
}
export function line(ctx, pts) {
  if (pts.length < 2) return;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.stroke();
}
export function pill(ctx, x, y, w, h, r = h / 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}
/** Track matte: draw only where `path` is. */
export function matte(ctx, path, draw) {
  ctx.save(); path(); ctx.clip(); draw(); ctx.restore();
}
/** A null object: everything drawn inside inherits its place, scale and turn. */
export function parent(ctx, { x = 0, y = 0, s = 1, r = 0, ax = 0, ay = 0, o = 1 }, draw) {
  if (o <= 0.002) return;
  ctx.save();
  ctx.globalAlpha *= o; ctx.translate(x, y); ctx.rotate(r * D); ctx.scale(s, s); ctx.translate(-ax, -ay);
  draw(); ctx.restore();
}
