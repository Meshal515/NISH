// The end. Ten shapes of one app, faster and faster; then the camera falls back and every one of them was a tile in a wall of
// everything this film has shown. The wall breaks, turns once like a galaxy, and lands letter by letter as FREEDOM.
import { bezier, clamp, hash, lerp } from "../../kernel/curve.js"; import { camera } from "../../kernel/camera.js"; import { pill } from "../../kernel/shape.js";
import * as UI from "../freedom/app-ui.js"; import { composerBox, icon, INK, IVORY, ivory, mark, MUTED, text } from "../freedom/app-ui.js"; import { GO, go, IN, kick, OUT, pop, rr, zip } from "../studio/scene.js"; import { small, SOURCES } from "./everything.js";
export const W = 1920, H = 1080, FPS = 60, SHUTTER = 0.5;
// who it is for, which page, where it hangs on the wall, how long it is held
const TEN = [["a busy day", "queue", 11, 7, 1.0], ["studying", "study", 12, 7, 0.72], ["writing", "write", 12, 8, 0.6], ["design", "design", 11, 8, 0.52], ["my code", "repo", 10, 7, 0.46], ["shipping", "code", 10, 9, 0.42], ["the bakery", "desk", 12, 9, 0.38], ["my trip", "bots", 13, 8, 0.36], ["my films", "film", 13, 6, 0.36], ["me", "look", 11, 6, 1.05]];
let T0 = 0.25; const STOPS = TEN.map(([, , c, r, d]) => { const s = { t: T0, c, r, d }; T0 += d; return s; }); export const AT = { stops: STOPS.map((s) => s.t), back: T0, wall: T0 + 0.95, burst: T0 + 1.75, letters: T0 + 3.15, gap: 0.17, whole: T0 + 4.55, sweep: T0 + 6.35 }; AT.bow = AT.sweep + 1.35; AT.near = AT.bow + 1.15; export const DUR = AT.near + 2.9;
const NC = 24, NR = 16, PX = 1980, PY = 1140, COUNT = NC * NR, KEYS = Object.keys(SOURCES), HUD = { x: 480, y: 944, w: 960, h: 78 }, E = AT, PAGE_S = 0.8, cx = (c) => (c - (NC - 1) / 2) * PX, cy = (r) => (r - (NR - 1) / 2) * PY;
export const PLATES = { ...Object.fromEntries(KEYS.flatMap((k) => Array.from({ length: SOURCES[k][0] }, (_, i) => [`${k}-${i}`, small(k, i)]))), ...Object.fromEntries(TEN.flatMap(([, k, , , d]) => Array.from({ length: Math.min(18, Math.ceil((d + 0.55) * 15)) }, (_, j) => j * 2).map((i) => [`ten-${k}-${i}`, `cache/ten/${k}/${String(i).padStart(2, "0")}.jpg`]))) };
const CAM = camera([...STOPS.slice(1).map((s, i) => ({ t: s.t - 0.12, d: Math.max(0.42, 0.72 - i * 0.045), x: cx(s.c), y: cy(s.r) + 60, s: PAGE_S, roll: (i % 2 ? 1 : -1) * (1.6 + i * 0.25) })), { t: E.back, d: 1.35, x: 0, y: 0, s: 0.0425, roll: 3 }], [], { x: cx(11), y: cy(7) + 60, s: PAGE_S });
// ---------------------------------------------------------------- where every tile ends: the letters, cut into small screens
const WORD = "FREEDOM", FS = 348, BASE = 664; let P = {}, L = null, rim = null, solid = null, tiles = [], glyph = null, box = [];
export function load(a) {
  P = a.plates; UI.usePath2D(a.Path2D); L = a.canvas(W, H); glyph = a.canvas(W, H); const g = glyph.getContext("2d", { willReadFrequently: true }), have = KEYS.filter((k) => P[`${k}-0`]); g.font = UI.FONT(FS, 800); g.letterSpacing = "-6px"; const full = g.measureText(WORD).width; g.fillStyle = "#fff"; g.textBaseline = "alphabetic"; g.fillText(WORD, W / 2 - full / 2 - 4, BASE); { rim = a.canvas(W, H); const o = rim.getContext("2d"); o.font = UI.FONT(FS, 800); o.letterSpacing = "-6px"; o.strokeStyle = ivory(0.62); o.lineWidth = 5; o.lineJoin = "round"; o.strokeText(WORD, W / 2 - full / 2 - 4, BASE); o.globalCompositeOperation = "destination-out"; o.drawImage(glyph, 0, 0); } let x = W / 2 - full / 2 - 4; box = [...WORD].map((ch) => { const w = g.measureText(ch).width, b = { x, w }; x += w; return b; });
  { solid = a.canvas(W, H); const o = solid.getContext("2d"); o.drawImage(glyph, 0, 0); o.globalCompositeOperation = "source-in"; o.fillStyle = IVORY; o.fillRect(0, 0, W, H); }
  const px = g.getImageData(0, 0, W, H).data, ink = (x0, y0, w, h) => { let n = 0, k = 0; for (let yy = y0; yy < y0 + h; yy += 3) for (let xx = x0; xx < x0 + w; xx += 3) { k++; if (px[(Math.min(H - 1, yy | 0) * W + Math.min(W - 1, xx | 0)) * 4 + 3] > 90) n++; } return n / k; };
  const top = BASE - FS * 0.745, cells = (w) => { const h = (w * 9) / 16, out = []; for (let yy = top; yy < BASE + 8; yy += h) for (let xx = box[0].x; xx < W - box[0].x; xx += w) if (ink(xx, yy, w, h) > 0.05) out.push({ x: xx + w / 2, y: yy + h / 2, w, h }); return out; }; let w = 30; while (cells(w).length > COUNT) w += 0.5; const goal = cells(w).map((c) => ({ ...c, n: Math.max(0, box.findLastIndex((b) => c.x >= b.x)) }));
  const at = new Map(TEN.map(([, k, c, r]) => [r * NC + c, k])); let last = "";
  tiles = Array.from({ length: COUNT }, (_, i) => { const c = i % NC, r = Math.floor(i / NC); let k = at.get(i); if (!k) { let j = Math.floor(hash(i + 7) * have.length); while (have.length > 1 && (have[j] === last)) j = (j + 1) % have.length; k = have[j]; } last = k; const d = Math.hypot(cx(c), cy(r)); return { i, k, c, r, x: cx(c), y: cy(r), d, a: Math.atan2(cy(r), cx(c)), rnd: hash(i), rnd2: hash(i + 999), ten: at.has(i) }; });
  // nearest in angle goes to nearest in place, so the galaxy pours into the word instead of crossing itself
  const free = goal.map((q, i) => ({ ...q, i })), order = [...tiles].sort((a, b) => a.rnd - b.rnd); order.forEach((q, i) => { q.to = free[i % free.length]; q.extra = i >= free.length; }); for (const q of tiles) q.land = E.letters + q.to.n * E.gap + q.rnd2 * 0.2;
}
const image = (q, t) => { const n = SOURCES[q.k]?.[0] ?? 1; return P[`${q.k}-${n > 1 ? Math.floor(t * 12 + q.rnd * 40) % n : 0}`] ?? P[`${q.k}-0`]; };
// ---------------------------------------------------------------- one tile, anywhere between the wall and the word
const slowIn = bezier(0.5, 0, 0.9, 0.4), Z0 = 0.0425;
function place(q, t) {
  const b = t - E.burst - q.d * 0.0000075, wall = { x: W / 2 + q.x * Z0, y: H / 2 + q.y * Z0, w: 1920 * Z0 }; if (b <= 0) return { ...wall, turn: 0, z: 0 };
  // thrown out, then caught by one slow turn that keeps getting faster and tighter
  const out = 1 - Math.exp(-b * 6), spin = 0.35 * b + 1.15 * b * b, R = lerp(q.d * Z0, 300 + q.rnd * 760, out) * (1 - 0.32 * clamp((b - 0.5) / 1.4)), a = q.a + spin * (0.75 + 0.6 * (1 - q.rnd)), depth = Math.sin(a + q.rnd2 * 0.8), tilt = lerp(1, 0.42, out), s = 1 + 0.85 * depth * out + 0.7 * Math.exp(-b * 5) * Math.sin(b * 14) * q.rnd2;
  const g = { x: W / 2 + Math.cos(a) * R, y: H / 2 + Math.sin(a) * R * tilt + (q.rnd2 - 0.5) * 190 * out, w: 82 * Math.max(0.3, s), turn: (q.rnd - 0.5) * 2.4 * out + Math.sin(a) * 0.3 * out, z: depth }; const u = t - q.land + 0.34; if (u <= 0) return g;
  const p = slowIn(clamp(u / 0.34)), k = u > 0.34 ? 0.16 * Math.exp(-(u - 0.34) * 11) : 0; return { x: lerp(g.x, q.to.x, p), y: lerp(g.y, q.to.y, p) - Math.sin(Math.PI * p) * 70 * (q.rnd2 - 0.3), w: lerp(g.w, q.to.w * 1.03, p) * (1 + k), turn: g.turn * (1 - p), z: lerp(g.z, 0, p), in: p >= 1 };
}
const put = (g, q, t, m) => { const im = image(q, t); if (!im) return; const h = (m.w * 9) / 16; if (m.x < -m.w || m.x > W + m.w || m.y < -m.w || m.y > H + m.w) return; if (Math.abs(m.turn) < 0.002) { g.drawImage(im, m.x - m.w / 2, m.y - h / 2, m.w, h); return; } g.save(); g.translate(m.x, m.y); g.rotate(m.turn); g.drawImage(im, -m.w / 2, -h / 2, m.w, h); g.restore(); };
// the word's own camera: close on each letter as it is hit, then back until the whole word stands
const hitAt = (i) => E.letters + i * E.gap + 0.1, mid = (i) => box[i].x + box[i].w / 2;
const WC = () => (WCAM ??= camera([{ t: E.letters - 0.45, d: 0.55, x: mid(0) + 160, y: 540, s: 1.95, roll: -2.5 }, ...[1, 2, 3, 4, 5, 6].map((i) => ({ t: hitAt(i) - 0.16, d: 0.34, x: mid(i) - (i > 4 ? 120 : 0), y: 540, s: 1.95, roll: i % 2 ? 1.4 : -1.4 })), { t: E.whole - 0.25, d: 0.9, x: 960, y: 540, s: 1, roll: 2.2 }, { t: E.whole + 0.8, d: 4.5, x: 960, y: 540, s: 1.045, slow: 1 }], [...WORD].map((_, i) => [hitAt(i) + 0.08, 0.05]).concat([[E.sweep + 0.42, 0.05]]), { x: 960, y: 540, s: 1 })); let WCAM = null;
// ---------------------------------------------------------------- the sentence that asks for each shape
function composer(g, t) {
  const o = 1 - go(OUT, t, E.burst - 0.12, 0.14); if (o <= 0) return; const rise = pop(t, 0.02, 2.2, 0.6), b = { ...HUD, y: lerp(1180, HUD.y, rise) }, cy_ = b.y + 39, hits = STOPS.reduce((a, s, i) => a + (i % 2 ? 1 : -1) * 0.9 * kick(t - s.t, 6, 12), 0); g.save(); g.globalAlpha = o; g.translate(960, cy_); g.rotate((hits * Math.PI) / 180); const z = 1 + 0.35 * go(OUT, t, E.burst - 0.14, 0.14); g.scale(z, z); g.translate(-960, -cy_);
  g.save(); g.shadowColor = "rgba(0,0,0,.75)"; g.shadowBlur = 60; g.shadowOffsetY = 14; g.fillStyle = "#1c1c1b"; pill(g, b.x, b.y, b.w, b.h); g.fill(); g.restore(); composerBox(g, b.x, b.y, b.w, b.h); g.fillStyle = ivory(0.065); g.beginPath(); g.arc(b.x + 39, cy_, 29, 0, 7); g.fill(); icon(g, "plus", b.x + 39, cy_, 28, IVORY); icon(g, "mic", b.x + b.w - 96, cy_, 27, ivory(0.6)); g.fillStyle = UI.CORAL; g.beginPath(); g.arc(b.x + b.w - 39, cy_, 29, 0, 7); g.fill(); g.strokeStyle = "#0b0a08"; g.lineWidth = 2.6; g.lineCap = g.lineJoin = "round"; g.beginPath(); const X = b.x + b.w - 39; g.moveTo(X, cy_ + 9); g.lineTo(X, cy_ - 8); g.moveTo(X - 7.5, cy_); g.lineTo(X, cy_ - 8); g.lineTo(X + 7.5, cy_); g.stroke();
  g.beginPath(); g.rect(b.x + 74, b.y + 3, 740, b.h - 6); g.clip(); const y = cy_ + 9.5, say = "Make it for"; text(g, say, b.x + 82, y, 28); g.font = UI.FONT(28); const x0 = b.x + 82 + g.measureText(say + " ").width; // only the last word changes: a reel that stops ten times
  TEN.forEach(([w], i) => { const a = STOPS[i].t - 0.1, z_ = (STOPS[i + 1]?.t ?? 1e8) - 0.1; if (t < a || t > z_ + 0.16) return; const p = i ? pop(t, a, 3.4, 0.55) : 1, q = go(OUT, t, z_, 0.12); g.save(); g.globalAlpha *= 1 - q; text(g, w + ".", x0, y + (1 - p) * 46 - q * 40, 28, { w: 600 }); g.restore(); }); g.restore();
}
/** The last picture. The word was the whole screen; it bows, and the mark it belongs to stands up from behind it at its real size.
 *  The bow is all speed, then rest. The camera answers with the opposite curve: all rest, then speed, then a soft stop. */
const CAP = FS * 0.727, answer = bezier(0.78, 0, 0.16, 1);
function lockup(g, t) {
  const p = t < E.bow ? 0 : zip(t, E.bow, 0.8, 0.07), k = lerp(1, 0.47, p), mid_ = BASE - CAP / 2, y = lerp(mid_, 704, p), near = 1 + 0.2 * go(answer, t, E.near, 1.7) + 0.012 * clamp((t - E.near - 1.7) / 1.4), up = t < E.bow + 0.04 ? 0 : pop(t, E.bow + 0.04, 1.7, 0.6);
  g.save(); g.translate(960, 540); g.scale(near, near); g.translate(-960, -540); // the mark comes up over the edge of the word like something behind a wall: never through the letters
  if (up > 0) { g.save(); g.beginPath(); g.rect(0, -400, W, y - (CAP / 2) * k - 18 + 400); g.clip(); mark(g, 960, lerp(mid_ + 110, 444, up), 268, IVORY); g.restore(); }
  g.translate(960, y); g.scale(k, k); g.translate(-960, -mid_); g.drawImage(solid, 0, 0); g.restore();
}
// ---------------------------------------------------------------- one frame
export function draw(g, t, label = true) {
  g.fillStyle = INK; g.fillRect(0, 0, W, H); const c = CAM.at(t);
  if (t < E.burst) {
    const light = go(IN, t, E.back + 0.25, 0.7), rx = W / 2 / c.s + 1400, ry = H / 2 / c.s + 900, big = c.s > 0.3; CAM.inside(g, c, () => { let now = STOPS.findLastIndex((s) => t >= s.t - 0.12); now = Math.max(0, now);
      for (const q of tiles) { if (Math.abs(q.x - c.x) > rx || Math.abs(q.y - c.y) > ry) continue; const i = q.ten ? TEN.findIndex(([, k]) => k === q.k) : -1, near = i >= 0 ? Math.exp(-(((i - now) * 1) ** 2) * 9) : 0; let im = image(q, t); if (i >= 0 && big) { const n = clamp(Math.floor((t - STOPS[i].t + 0.35) * 30), 0, Math.min(36, Math.ceil((TEN[i][4] + 0.55) * 30)) - 1); im = P[`ten-${q.k}-${n - (n % 2)}`] ?? im; } if (!im) continue;
        g.save(); if (big) { rr(g, q.x - 960, q.y - 540, 1920, 1080, 34); g.clip(); } g.drawImage(im, q.x - 960, q.y - 540, 1920, 1080); const dim = (1 - light) * (1 - near) * 0.62; if (dim > 0.01) { g.fillStyle = `rgba(8,8,8,${dim})`; g.fillRect(q.x - 962, q.y - 542, 1924, 1084); } g.restore(); if (big && near > 0.5) { rr(g, q.x - 960, q.y - 540, 1920, 1080, 34); g.strokeStyle = ivory(0.22); g.lineWidth = 2.5; g.stroke(); } } });
  } else {
    const w = WC().at(t), inn = [], fly = []; for (const q of tiles) { const m = place(q, t); (m.in ? inn : fly).push([q, m]); } fly.sort((a, b) => a[1].z - b[1].z); const done = t > E.sweep + 0.95;
    // a light in the middle, for as long as things turn round it
    const b = t - E.burst, core = Math.exp(-b * 3) * 0.75 + 0.2 * clamp(b * 2) * (1 - go(OUT, t, E.letters + 0.5, 0.5)); if (core > 0.01) { const l = g.createRadialGradient(960, 540, 0, 960, 540, 900); l.addColorStop(0, ivory(core)); l.addColorStop(0.35, ivory(core * 0.28)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(0, 0, W, H); }
    const glow = 0.08 * clamp((t - E.whole) * 2) + 0.08 * clamp((t - E.sweep) * 2); if (glow > 0) { const l = g.createRadialGradient(960, 540, 0, 960, 540, 1100); l.addColorStop(0, ivory(glow)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(0, 0, W, H); }
    if (inn.length && !done) { const l = L.getContext("2d"); l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = "source-over"; l.clearRect(0, 0, W, H);
      for (const [q, m] of inn) put(l, q, t, m); l.globalCompositeOperation = "source-atop"; l.fillStyle = ivory(0.15); l.fillRect(0, 0, W, H); l.globalCompositeOperation = "destination-over"; l.fillStyle = "#4a4945"; for (let i = 0; i < 7; i++) if (t > hitAt(i) + 0.08) l.fillRect(box[i].x, 0, box[i].w, H); l.globalCompositeOperation = "source-over"; // screens are dark; the word must read
      for (let i = 0; i < 7; i++) { const f = Math.exp(-Math.max(0, t - hitAt(i) - 0.08) * 9) * (t > hitAt(i) + 0.02 ? 0.85 : 0); if (f > 0.02) { l.fillStyle = ivory(f); l.fillRect(box[i].x, 0, box[i].w, H); } }
      const s = go(bezier(0.5, 0, 0.2, 1), t, E.sweep, 0.85); if (s > 0) { const x = lerp(-700, W + 500, s), r = l.createLinearGradient(x - 420, 0, x + 160, 120); r.addColorStop(0, IVORY); r.addColorStop(0.75, "#ffffff"); r.addColorStop(1, "rgba(255,255,255,0)"); l.fillStyle = r; l.fillRect(-10, 0, W + 20, H); }
      l.globalCompositeOperation = "destination-in"; l.drawImage(glyph, 0, 0); l.globalCompositeOperation = "source-over"; for (let i = 0; i < 7; i++) if (t > hitAt(i) + 0.08) { l.globalAlpha = 1 - clamp(s * 1.6 - i * 0.08); l.drawImage(rim, box[i].x, 0, box[i].w, H, box[i].x, 0, box[i].w, H); l.globalAlpha = 1; } WC().inside(g, w, () => { g.drawImage(L, 0, 0); }); }
    WC().inside(g, w, () => { g.save(); for (const [q, m] of fly) put(g, q, t, m); g.restore(); if (done) lockup(g, t); });
    const wh = Math.exp(-b * 15) * 0.55; if (wh > 0.02) { g.fillStyle = ivory(wh); g.fillRect(0, 0, W, H); }
  }
  composer(g, t); if (!label) return; g.fillStyle = "rgba(8,8,8,.86)"; pill(g, 1482, 24, 398, 42); g.fill(); text(g, "FREEDOM CONCEPT · NOT SHIPPED", 1856, 52, 20, { w: 500, c: ivory(0.66), align: "right", track: 1 });
}
export function probe(t) {
  const a = []; if (t < E.burst) { const c = CAM.at(t), near = tiles[7 * NC + 11] ?? { x: 0, y: 0 }; for (const [x, y] of [[c.x - 600, c.y - 300], [near.x, near.y]]) { const c0 = CAM.at(E.back - 0.5); a.push((x - c.x) * c.s, (y - c.y) * c.s); void c0; } a.push(c.x * c.s, c.y * c.s, 0, 0); while (a.length < 44) a.push(0, 0); return a.map((v) => clamp(v, -1e5, 1e5)); }
  const w = WC().at(t); for (let i = 0; i < 20; i++) { const m = place(tiles[(i * 19) % COUNT], t); const [x, y] = WC().project(w, m.x, m.y); a.push(clamp(x, -400, 2320), clamp(y, -400, 1480)); } a.push(...(t > E.bow ? [zip(t, E.bow, 0.8, 0.07) * 440, 0, go(answer, t, E.near, 1.7) * 190, 0] : [0, 0, 0, 0])); return a;
}
