// The end. The app goes by in the shapes people asked for, slowly, then faster than they can be counted; the lens falls back and there are
// hundreds of rows of them. They leave their rows and become seven letters. A breath. Then the mark comes out from between the letters, on
// the curve measured in the reference: a lean, three frames, and a slide that never quite stops.
import { existsSync, readFileSync } from "node:fs"; import { Image } from "@napi-rs/canvas"; import { bezier, clamp, hash, lerp, surge } from "../../kernel/curve.js"; import { pill } from "../../kernel/shape.js";
import * as UI from "../freedom/app-ui.js"; import { composerBox, icon, INK, IVORY, ivory, mark, text } from "../freedom/app-ui.js"; import { GO, go, IN, OUT, rr, spline } from "../studio/scene.js"; import { small, SOURCES } from "./everything.js";
export const W = 1920, H = 1080, FPS = 60, SHUTTER = 0.5;
const TEN = [["design", "design"], ["studying", "study"], ["writing", "write"], ["me", "look"], ["shipping", "code"], ["my trip", "bots"], ["the bakery", "desk"], ["my films", "film"], ["my code", "repo"], ["a busy day", "queue"]];
export const AT = { study: 0.05, write: 1.62, loose: 2.72, fast: 6.1, letters: 6.5, gap: 0.105, whole: 7.8, sweep: 8.4, out: 9.55 }; const E = AT; export const DUR = E.out + 3.1;
const NC = 24, NR = 16, PX = 1980, PY = 1140, COUNT = NC * NR, KEYS = Object.keys(SOURCES), HUD = { x: 480, y: 944, w: 960, h: 78 }, MID = 8, FAR = 0.0425;
export const PLATES = { first: "cache/joint/shapes.png", ...Object.fromEntries(KEYS.flatMap((k) => Array.from({ length: SOURCES[k][0] }, (_, i) => [`${k}-${i}`, small(k, i)]))), ...Object.fromEntries(TEN.slice(3).map(([, k]) => [`ten-${k}`, `cache/ten/${k}/22.jpg`])) };
// how many pages have gone by. Two of them are waited for; then it doubles about every six tenths of a second until nobody can count them, and
// after that it is only a current
const STEP = bezier(0.62, 0, 0.1, 1), K = 1.26, A0 = 0.28, V0 = A0 * K * Math.exp(K * (E.fast - E.loose)), V1 = 2.6, TAU = 0.22, FULL = A0 * (Math.exp(K * (E.fast - E.loose)) - 1);
const flow = (t) => (t < E.loose ? STEP(clamp((t - E.study) / 0.68)) + STEP(clamp((t - E.write) / 0.56)) : 2 + (t < E.fast ? A0 * (Math.exp(K * (t - E.loose)) - 1) : FULL + V1 * (t - E.fast) + (V0 - V1) * TAU * (1 - Math.exp(-(t - E.fast) / TAU))));
// the lens: what is being talked about fills the frame, then it falls back as the pages pick up speed
const LENS = [[0, 0, 0, 1, 0], [0.32, 0, 0, 0.9, 0], [0.78, 238, -150, 1.34, 0], [1.62, 288, -98, 1.44, 0], [1.88, 240, -120, 1.12, 0], [2.24, 150, -170, 1.5, 0], [2.76, 180, -152, 1.58, 0], [3.5, 0, 58, 0.82, 0], [4.25, 0, 58, 0.72, 0], [E.fast + 0.1, 0, 0, FAR, 0], [30, 0, 0, FAR, 0]], lens = (t) => { const [x, y, s] = spline(LENS, t); return { x, y, s }; };
// pages that are looked at closely are kept large and read one frame at a time
const kept = new Map(), hold = (k, i) => { const f = `${k}/${String(Math.max(0, i)).padStart(4, "0")}`; if (!kept.has(f)) { const u = new URL(`../../cache/shapes/${f}.jpg`, import.meta.url); if (kept.size > 6) kept.delete(kept.keys().next().value); let im = null; if (existsSync(u)) { im = new Image(); im.src = readFileSync(u); } kept.set(f, im); } return kept.get(f); };
const page = (c, t) => (c === 0 ? P.first : c === 1 ? hold("study", Math.min(165, Math.round((t - 0.24) * 72))) : c === 2 ? hold("write", Math.min(150, Math.round((t - 1.62) * 66))) : P[`ten-${TEN[c][1]}`]);
// how far the rows have really gone across the screen: the lens falls back while they speed up, so it has to be added up, not multiplied
const GONE = [0]; for (let i = 1; i <= 24 * 240; i++) GONE.push(GONE[i - 1] + (flow(i / 240) - flow((i - 1) / 240)) * PX * lens(i / 240).s); const gone = (t) => { const x = clamp(t * 240, 0, GONE.length - 1.001), i = Math.floor(x); return lerp(GONE[i], GONE[i + 1], x - i); };
// ---------------------------------------------------------------- where every picture ends: the letters, cut into small screens
const WORD = "FREEDOM", FS = 348, BASE = 664, CAP = FS * 0.727; let P = {}, L = null, rim = null, solid = null, tiles = [], glyph = null, box = [];
export function load(a) {
  P = a.plates; UI.usePath2D(a.Path2D); L = a.canvas(W, H); glyph = a.canvas(W, H); const g = glyph.getContext("2d", { willReadFrequently: true }), have = KEYS.filter((k) => P[`${k}-0`]); g.font = UI.FONT(FS, 800); g.letterSpacing = "-6px"; const full = g.measureText(WORD).width, x0 = W / 2 - full / 2 - 4; g.fillStyle = "#fff"; g.textBaseline = "alphabetic"; g.fillText(WORD, x0, BASE); let x = x0; box = [...WORD].map((ch) => { const w = g.measureText(ch).width, b = { x, w }; x += w; return b; });
  rim = a.canvas(W, H); { const o = rim.getContext("2d"); o.font = UI.FONT(FS, 800); o.letterSpacing = "-6px"; o.strokeStyle = ivory(0.62); o.lineWidth = 5; o.lineJoin = "round"; o.strokeText(WORD, x0, BASE); o.globalCompositeOperation = "destination-out"; o.drawImage(glyph, 0, 0); }
  solid = a.canvas(W, H); { const o = solid.getContext("2d"); o.drawImage(glyph, 0, 0); o.globalCompositeOperation = "source-in"; o.fillStyle = IVORY; o.fillRect(0, 0, W, H); }
  const px = g.getImageData(0, 0, W, H).data, ink = (x0, y0, w, h) => { let n = 0, k = 0; for (let yy = y0; yy < y0 + h; yy += 3) for (let xx = x0; xx < x0 + w; xx += 3) { k++; if (px[(Math.min(H - 1, yy | 0) * W + Math.min(W - 1, xx | 0)) * 4 + 3] > 90) n++; } return n / k; }, top = BASE - FS * 0.745;
  const cells = (w) => { const h = (w * 9) / 16, out = []; for (let yy = top; yy < BASE + 8; yy += h) for (let xx = box[0].x; xx < W - box[0].x; xx += w) if (ink(xx, yy, w, h) > 0.05) out.push({ x: xx + w / 2, y: yy + h / 2, w, h }); return out; }; let w = 30; while (cells(w).length > COUNT) w += 0.5; const goal = cells(w).map((c) => ({ ...c, n: Math.max(0, box.findLastIndex((b) => c.x >= b.x)) })).sort((a, b) => a.x + a.y * 0.02 - b.x - b.y * 0.02);
  let last = ""; tiles = Array.from({ length: COUNT }, (_, i) => { const c = i % NC, r = Math.floor(i / NC); let k = null; if (r !== MID || c >= 10) { let j = Math.floor(hash(i + 7) * have.length); while (have.length > 1 && have[j] === last) j = (j + 1) % have.length; k = have[j]; } else k = TEN[c][1]; last = k; return { i, k, c, r, ten: r === MID && c < 10 ? c : -1, dir: r === MID ? -1 : r % 2 ? 1 : -1, pace: r === MID ? 1 : 0.55 + 0.8 * hash(r + 3), rnd: hash(i), rnd2: hash(i + 999) }; });
  // the picture furthest to the left in its row goes to the left of the word, and so on: the rows close up, they do not cross
  [...tiles].map((q) => ({ q, x: row(q, E.letters + 0.25) })).sort((a, b) => a.x - b.x).forEach(({ q }, i) => { q.to = goal[Math.min(goal.length - 1, Math.floor((i / COUNT) * goal.length))]; q.land = E.letters + 0.42 + q.to.n * E.gap + q.rnd2 * 0.24; }); for (const [i, g_] of goal.entries()) if (!tiles.some((q) => q.to === g_)) tiles[(i * 37) % COUNT].also = g_;
}
const row = (q, t) => { const L_ = NC * PX, home = q.r === MID ? q.c * PX : (q.c + (q.r % 3) / 3) * PX - L_ / 2, x = home + q.dir * q.pace * flow(t) * PX; return ((((x + L_ / 2) % L_) + L_) % L_) - L_ / 2; }, high = (q) => (q.r - MID) * PY;
const image = (q, t) => { const n = SOURCES[q.k]?.[0] ?? 1; return P[`${q.k}-${n > 1 ? Math.floor(t * 12 + q.rnd * 40) % n : 0}`] ?? P[`${q.k}-0`]; };
// ---------------------------------------------------------------- one picture, between its row and its letter
const leave = bezier(0.6, 0, 0.75, 0.55), FLY = 0.46;
function place(q, t) {
  const s = lens(t), x = W / 2 + (row(q, t) - s.x) * s.s, y = H / 2 + (high(q) - s.y) * s.s, u = clamp((t - q.land + FLY) / FLY); if (u <= 0) return { x, y, w: 1920 * s.s, turn: 0, u: 0 };
  const p = leave(u), hit = u >= 1 ? 0.14 * Math.exp(-(t - q.land) * 12) : 0; return { x: lerp(x, q.to.x, p), y: lerp(y, q.to.y, p) + Math.sin(Math.PI * p) * 60 * (q.rnd - 0.5), w: lerp(1920 * s.s, q.to.w * 1.03, p) * (1 + hit + 0.35 * Math.sin(Math.PI * p)), turn: Math.sin(Math.PI * p) * (q.rnd2 - 0.5) * 0.9, u };
}
const put = (g, im, m) => { if (!im) return; const h = (m.w * 9) / 16; if (m.x < -m.w || m.x > W + m.w || m.y < -h || m.y > H + h) return; if (Math.abs(m.turn) < 0.002) { g.drawImage(im, m.x - m.w / 2, m.y - h / 2, m.w, h); return; } g.save(); g.translate(m.x, m.y); g.rotate(m.turn); g.drawImage(im, -m.w / 2, -h / 2, m.w, h); g.restore(); };
// ---------------------------------------------------------------- the sentence that asks: only its last word turns, at the speed of the pages
function composer(g, t) {
  const o = 1 - go(OUT, t, E.fast - 0.25, 0.3); if (o <= 0) return; const b = { ...HUD, y: lerp(1190, HUD.y, go(IN, t, 0.12, 0.6)) }, cy = b.y + 39, f = flow(t); g.save(); g.globalAlpha = o; g.save(); g.shadowColor = "rgba(0,0,0,.75)"; g.shadowBlur = 60; g.shadowOffsetY = 14; g.fillStyle = "#1c1c1b"; pill(g, b.x, b.y, b.w, b.h); g.fill(); g.restore(); composerBox(g, b.x, b.y, b.w, b.h); g.fillStyle = ivory(0.065); g.beginPath(); g.arc(b.x + 39, cy, 29, 0, 7); g.fill(); icon(g, "plus", b.x + 39, cy, 28, IVORY); icon(g, "mic", b.x + b.w - 96, cy, 27, ivory(0.6)); g.fillStyle = UI.CORAL; g.beginPath(); g.arc(b.x + b.w - 39, cy, 29, 0, 7); g.fill(); g.strokeStyle = "#0b0a08"; g.lineWidth = 2.6; g.lineCap = g.lineJoin = "round"; g.beginPath(); const X = b.x + b.w - 39; g.moveTo(X, cy + 9); g.lineTo(X, cy - 8); g.moveTo(X - 7.5, cy); g.lineTo(X, cy - 8); g.lineTo(X + 7.5, cy); g.stroke();
  g.beginPath(); g.rect(b.x + 74, b.y + 3, 740, b.h - 6); g.clip(); const y = cy + 9.5, say = "Make it for"; text(g, say, b.x + 82, y, 28); g.font = UI.FONT(28); const x0 = b.x + 82 + g.measureText(say + " ").width, near = Math.round(f); for (const i of [near - 1, near, near + 1]) { const d = i - f, k = Math.sign(d) * Math.abs(d) ** 1.7 * 2.2; if (Math.abs(k) > 1.3 || i < 0) continue; g.save(); g.globalAlpha *= clamp(1 - Math.abs(k) * 1.1); text(g, TEN[((i % 10) + 10) % 10][0] + ".", x0, y + k * 46, 28, { w: 600 }); g.restore(); } g.restore();
}
// ---------------------------------------------------------------- the mark, from between the letters
/** The measured rush, brought to rest: the reference goes straight into its next move, and here there is none. */
const rush = (u) => (u < 0.8 ? surge(u) : surge(0.8) + (1 - surge(0.8)) * (1 - Math.exp(-(u - 0.8) * 1.7)));
function lockup(g, t) {
  const u = t - E.out, p = rush(u), lean = clamp(p / 0.186), hit = clamp((p - 0.186) / 0.47), slide = clamp((p - 0.656) / 0.344), to = (a, b) => lerp(a, b, 0.035 * lean + 0.8 * hit + 0.165 * slide), mid = BASE - CAP / 2, k = to(1, 0.6), y = to(mid, 762), open = 26 * lean ** 2 + 236 * hit * (1 - go(bezier(0.4, 0, 0.1, 1), t, E.out + 0.13, 0.62)) - 26 * hit * lean, cut = box[4].x - 5, push = 1 + 0.045 * clamp((u - 0.1) / 3.2);
  g.save(); g.translate(960, 540); g.scale(push, push); g.translate(-960, -540); const gx = 960 + (cut - 960) * k, glow = 0.55 * lean ** 3 * (1 - hit) + Math.exp(-Math.max(0, u) * 7) * (u > 0 ? 1 : 0); if (glow > 0.01) { const l = g.createRadialGradient(gx, y, 0, gx, y, 1000); l.addColorStop(0, `rgba(255,255,255,${0.8 * glow})`); l.addColorStop(0.12, ivory(0.42 * glow)); l.addColorStop(0.45, ivory(0.1 * glow)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(-200, -200, W + 400, H + 400); }
  for (const [side, x0, w] of [[-1, 0, cut], [1, cut, W - cut]]) { g.save(); g.translate(960 + side * open, y); g.scale(k, k); g.translate(-960, -mid); g.drawImage(solid, x0, 0, w, H, x0, 0, w, H); g.restore(); }
  if (hit > 0) mark(g, lerp(gx, 960, 0.75 * hit + 0.25 * slide), lerp(y, 428, 0.86 * hit + 0.14 * slide), lerp(30, 356, 0.9 * hit + 0.1 * slide), IVORY); g.restore();
}
// ---------------------------------------------------------------- one frame
const hitAt = (i) => E.letters + 0.42 + i * E.gap + 0.14;
export function draw(g, t, label = true) {
  g.fillStyle = INK; g.fillRect(0, 0, W, H); const s = lens(t), done = t > E.sweep + 0.95;
  if (!done) {
    const light = go(IN, t, E.loose + 1.9, 1.6), glow = 0.1 * clamp((t - E.whole) * 2); if (glow > 0) { const l = g.createRadialGradient(960, 540, 0, 960, 540, 1100); l.addColorStop(0, ivory(glow)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(0, 0, W, H); }
    if (s.s > 0.2) { // near enough to be read: real pages, round corners, the row being shown a little brighter than its neighbours
      g.save(); g.translate(960, 540); g.scale(s.s, s.s); g.translate(-s.x, -s.y); const rx = 960 / s.s + 1300, ry = 540 / s.s + 600, r = 34 * clamp((1 - s.s) * 6);
      for (const q of tiles) { const x = row(q, t), y = high(q); if (Math.abs(x - s.x) > rx || Math.abs(y - s.y) > ry) continue; const im = (q.ten >= 0 && flow(t) < 11 ? page(q.ten, t) : q.ten > 2 ? P[`ten-${q.k}`] : null) ?? image(q, t); if (!im) continue; g.save(); if (r > 0.5) { rr(g, x - 960, y - 540, 1920, 1080, r); g.clip(); } g.drawImage(im, x - 960, y - 540, 1920, 1080); if (q.r !== MID) { g.fillStyle = `rgba(8,8,8,${0.72 * (1 - light)})`; g.fillRect(x - 962, y - 542, 1924, 1084); } g.restore(); if (q.r === MID && r > 0.5) { rr(g, x - 960, y - 540, 1920, 1080, r); g.strokeStyle = ivory(0.2); g.lineWidth = 2.4; g.stroke(); } } g.restore();
    } else {
      const inn = [], fly = []; for (const q of tiles) { const m = place(q, t); if (m.u >= 1) inn.push([q, m]); else if (m.u > 0) fly.push([q, m]); else put(g, image(q, t), m); }
      if (inn.length) { const l = L.getContext("2d"), sw = go(bezier(0.5, 0, 0.2, 1), t, E.sweep, 0.85); l.setTransform(1, 0, 0, 1, 0, 0); l.globalAlpha = 1; l.globalCompositeOperation = "source-over"; l.clearRect(0, 0, W, H); for (const [q, m] of inn) { put(l, image(q, t), m); if (q.also) put(l, image(q, t + 3), { ...m, x: q.also.x, y: q.also.y }); }
        l.globalCompositeOperation = "source-atop"; l.fillStyle = ivory(0.15); l.fillRect(0, 0, W, H); l.globalCompositeOperation = "destination-over"; l.fillStyle = "#4a4945"; for (let i = 0; i < 7; i++) if (t > hitAt(i) + 0.1) l.fillRect(box[i].x, 0, box[i].w, H); l.globalCompositeOperation = "source-over";
        for (let i = 0; i < 7; i++) { const f = t > hitAt(i) ? 0.7 * Math.exp(-(t - hitAt(i)) * 8) : 0; if (f > 0.02) { l.fillStyle = ivory(f); l.fillRect(box[i].x, 0, box[i].w, H); } } if (sw > 0) { const x = lerp(-700, W + 500, sw), r = l.createLinearGradient(x - 420, 0, x + 160, 120); r.addColorStop(0, IVORY); r.addColorStop(0.75, "#ffffff"); r.addColorStop(1, "rgba(255,255,255,0)"); l.fillStyle = r; l.fillRect(-10, 0, W + 20, H); }
        l.globalCompositeOperation = "destination-in"; l.drawImage(glyph, 0, 0); l.globalCompositeOperation = "source-over"; for (let i = 0; i < 7; i++) if (t > hitAt(i) + 0.1) { l.globalAlpha = 1 - clamp(sw * 1.6 - i * 0.08); l.drawImage(rim, box[i].x, 0, box[i].w, H, box[i].x, 0, box[i].w, H); } l.globalAlpha = 1; g.drawImage(L, 0, 0); }
      for (const [q, m] of fly) put(g, image(q, t), m);
    }
  } else { const l = g.createRadialGradient(960, 540, 0, 960, 540, 1100); l.addColorStop(0, ivory(0.1)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(0, 0, W, H); lockup(g, t); }
  composer(g, t); if (!label) return; g.fillStyle = "rgba(8,8,8,.86)"; pill(g, 1482, 24, 398, 42); g.fill(); text(g, "FREEDOM CONCEPT · NOT SHIPPED", 1856, 52, 20, { w: 500, c: ivory(0.66), align: "right", track: 1 });
}
export function probe(t) {
  const s = lens(t), a = [gone(t) + s.x * s.s, s.y * s.s, 960 * s.s, 540 * s.s]; for (let i = 0; i < 16; i++) { const m = t > E.letters - 0.1 && t < E.whole + 0.6 ? place(tiles[(i * 23) % COUNT], t) : { x: 0, y: 0, u: 0 }; a.push(m.u > 0 ? clamp(m.x, -400, 2320) : 0, m.u > 0 ? clamp(m.y, -400, 1480) : 0); }
  const p = t > E.sweep + 0.95 ? rush(t - E.out) : 0; a.push(p * 520, 0, clamp((t - E.sweep) / 0.85) * (t > E.sweep && t < E.sweep + 0.85 ? 60 : 0), 0); return a;
}
