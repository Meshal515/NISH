// The studio, asked for, built, reloaded, used. One scene, two scripts: spoken (films/studio) and typed (films/studio-silent).
//
// The whole studio is one flat world of 1920 x 1080 units. The camera moves in it and nothing else pretends to:
//   while it is asked for, each part is drawn as a line; while it is built, the lines hold real code;
//   the reload is a ring of light that leaves the button, and what it passes over is alive.
import { bezier, clamp, hash, lerp, remap, spring, whip, surge } from "../../kernel/curve.js";
import { pill } from "../../kernel/shape.js";
import * as UI from "../freedom/app-ui.js";
import { composerBox, icon, INK, IVORY, ivory, mark, MUTED, pointer, text } from "../freedom/app-ui.js";
import { WAVE } from "../freedom/cast.js";
import { FH, FW, PLATES, reel } from "./footage.js";

export const W = 1920, H = 1080, FPS = 60, SHUTTER = 0.5;
// Every big move is an impact: it holds, goes in about four frames, passes its mark, and comes back to it.
// The references cover half of a big move in 0.15 s. So does this.
/** One path through [t, x, y, s, roll] knots. Speed is carried through every knot; it only comes to rest where the path itself turns round,
 *  and it never swings past a knot. Zoom is taken in the log, so a push feels as fast at the end as at the start. */
export const spline = (K, t) => {
  let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const h = K[i + 1][0] - K[i][0], u = clamp((t - K[i][0]) / h), val = (j, k) => (k === 3 ? Math.log(K[j][3]) : K[j][k] ?? 0);
  const m = (j, k) => { if (j === 0 || j === K.length - 1) return 0; const h0 = K[j][0] - K[j - 1][0], h1 = K[j + 1][0] - K[j][0], d0 = (val(j, k) - val(j - 1, k)) / h0, d1 = (val(j + 1, k) - val(j, k)) / h1; return d0 * d1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1); };
  return [1, 2, 3, 4].map((k) => { const v = (2 * u ** 3 - 3 * u * u + 1) * val(i, k) + (u ** 3 - 2 * u * u + u) * h * m(i, k) + (3 * u * u - 2 * u ** 3) * val(i + 1, k) + (u ** 3 - u * u) * h * m(i + 1, k); return k === 3 ? Math.exp(v) : v; });
};
export const kick = (x, damp = 7, w = 11) => (x <= 0 ? 0 : Math.exp(-damp * x) * Math.sin(w * x));
export const zip = (t, at, d = 0.85, over = 0.1) => whip((t - at) / d, 0.4, 4.6) + over * kick(t - at - 0.4 * d);
export const pop = (t, at, f = 2.5, z = 0.5) => spring(t - at, f, z);
export const GO = bezier(0.5, 0, 0.08, 1); // a thing travelling with it
export const IN = bezier(0.12, 0.9, 0.2, 1); // a thing arriving
export const OUT = bezier(0.6, 0, 0.9, 0.4); // a thing leaving
export const go = (f, t, at, d) => f(clamp((t - at) / d));

// ---------------------------------------------------------------- the world
export const V = { x: 392, y: 84, w: 1136, h: 639 }, C = { x: 960, y: 403.5 };
const CARD = (i) => ({ x: 64, y: 84 + i * 164.25, w: 284, h: 146.25 }), NOTE = (i) => ({ x: 1572, y: 84 + i * 219, w: 284, h: 201 });
const LINE = { x: 64, y: 782, w: 1792, h: 72, n: 16, dur: 30 }, CELL = LINE.w / LINE.n, headX = (s) => LINE.x + (s / LINE.dur) * LINE.w;
const NOTES = [5.04, 12.48, 21];
const HUD = { x: 480, y: 944, w: 960, h: 78 };
export const grey = (v) => { const m = (a, b) => Math.round(lerp(a, b, v)); return `rgb(${m(8, 245)},${m(8, 243)},${m(8, 237)})`; };
export const clock = (s) => `00:${String(Math.floor(s)).padStart(2, "0")}.${String(Math.floor((s % 1) * 1000 + 0.5)).padStart(3, "0")}`;
export const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
/** A rounded frame drawn by one pen from its upper left corner. */
export function trace(g, x, y, w, h, r, p, color, width) {
  if (p <= 0) return; const L = 2 * (w + h) - 8 * r + 2 * Math.PI * r; g.save(); g.strokeStyle = color; g.lineWidth = width; if (p < 1) { g.lineCap = "round"; g.setLineDash([L * p, L * 2]); } rr(g, x, y, w, h, r); g.stroke(); g.restore();
}

const CODE = {
  view: ["export function Viewer({ clip, head }: Props) {", "  const video = useRef<HTMLVideoElement>(null);", "", "  // Land on the frame, not near it.", "  useEffect(() => {", "    const frame = Math.round(head * clip.fps);", "    video.current.currentTime = frame / clip.fps;", "  }, [head, clip.fps]);", "", "  return (", "    <Panel light={clip.colourAt(head)}>", "      <video ref={video} src={clip.url} />", "      <Clock at={head} frame={frame} />", "    </Panel>", "  );", "}"],
  card: [["const shots = await", "  cuts(clip.url);", "return shots.map((s) =>", "  <Card at={s.start} />"], ["export type Shot = {", "  start: number;", "  name: string;", "};"], ["onClick={() =>", "  seek(shot.start)", "}", "aria-current={live}"], ["test(\"finds 4 cuts\", ()", "  => expect(shots)", "  .toHaveLength(4));"]],
  note: [["<Note at={5.04}>", "  <Clock />", "  <p>{note.text}</p>", "</Note>"], ["function open(note) {", "  seek(note.at);", "  select(note.id);", "}"], ["test(\"opens its shot\",", "  () => { open(note);", "  expect(frame())", "  .toBe(312); });"]],
};
const TOKEN = /(\/\/.*$)|("[^"]*")|\b(export|function|const|return|await|type|test|expect|number|string)\b|(\b\d[\d.]*\b)|(<\/?[A-Za-z]+|\/?>)/g;
/** Real code, typed: `n` characters of it. */
export function code(g, lines, x, y, size, lead, n, o) {
  if (n <= 0 || o <= 0) return; g.save(); g.globalAlpha *= o; g.font = `400 ${size}px Mono`; g.textBaseline = "alphabetic"; g.textAlign = "left"; const cw = g.measureText("0").width;
  lines.forEach((l, i) => {
    if (n <= 0) return; const s = l.slice(0, Math.ceil(n)); let last = 0; const put = (a, b, c) => { if (b > a) { g.fillStyle = c; g.fillText(s.slice(a, b), x + a * cw, y + i * lead); } };
    for (const m of l.matchAll(TOKEN)) { if (m.index >= s.length) break; put(last, m.index, "#d9d7d0"); last = Math.min(s.length, m.index + m[0].length); put(m.index, last, m[1] ? "#77756f" : m[2] ? "#8fd6a8" : m[3] ? "#9db8ff" : m[4] ? "#f0c274" : "#f0a48f"); } put(last, s.length, "#d9d7d0");
    if (s.length < l.length) { g.fillStyle = IVORY; g.fillRect(x + s.length * cw + 1, y + i * lead - size * 0.82, cw * 0.9, size * 1.05); } n -= l.length + 3;
  }); g.restore();
}
// What each part is for, in pencil: four scenes on a card of 284 x 146, a boat that crosses sixteen frames, a line of handwriting.
const PENCIL = [
  "M0 88H284M186 88a24 24 0 0 1 48 0M0 99L152 94M28 98V130M64 97V124M100 96V119M136 95V114M66 42q8 -9 14 0q6 -9 14 0M108 28q7 -8 12 0q5 -8 12 0M176 104h60M190 116h36",
  "M0 94H284M92 84h92l-13 21h-66zM110 84v-15h44v15M126 69v-17h13v17M132 44q10 -10 24 -8M20 118h44M204 120h52M96 128h64",
  "M62 146c44 -50 112 -60 222 -56M166 92l7 -50h22l7 48M166 42h36M175 42v-15h18v15M171 27l13 -13l13 13M173 31L0 6M173 37L0 66M196 33L284 44M0 122h52M14 134h40",
  "M0 100H284M20 100v-38l18 -15l18 15v38M56 100v-46h34v46M90 100v-32l20 -17l20 17v32M130 100v-48h36v48M166 100v-36l18 -15l18 15v36M202 100v-44h40v44M106 122h68l-10 13h-48z",
];
const HAND = (w, seed) => { let d = "M0 0", x = 0, i = seed; while (x < w) { const a = 7 + 9 * hash(i++), h = 5 + 8 * hash(i++); d += `c${a * 0.35} ${-h * 1.9} ${a * 0.7} ${h * 1.5} ${a} 0`; x += a; if (hash(i++) > 0.72) { d += `m9 0`; x += 9; } } return d; };
const NOTED = [[HAND(200, 3), HAND(150, 31)], [HAND(210, 57), HAND(130, 83)], [HAND(190, 101), HAND(160, 140)]];
export const size = (ls) => ls.reduce((a, l) => a + l.length + 3, 0);

export function make(plan) {
  const E = plan.at, DUR = plan.dur; let A = null, thumbs = null, R = null; const paths = new Map();
  /** One path, drawn by a pencil from the start of each of its strokes. */
  /** A storyboard drawing, laid down by the side of the pencil: the edge of what is drawn runs across it in strokes. */
  const shade = (g, im, x, y, w, h, p, o, rev) => { if (p <= 0 || o <= 0) return; g.save(); g.globalAlpha *= o; g.beginPath(); g.rect(x, y, w, h); g.clip(); if (p < 1) { if (rev) { const cx = 2 * x + w; g.translate(cx, 0); g.scale(-1, 1); } const n = 26, reach = (w + h * 0.7) * p; g.beginPath(); g.moveTo(x - w, y); for (let i = 0; i <= n; i++) { const yy = y + (h * i) / n, e = x + reach - (i / n) * h * 0.7; g.lineTo(e - (i % 2 ? w * 0.13 * (0.5 + hash(i)) : 0), yy); } g.lineTo(x - w, y + h); g.clip(); if (rev) { g.scale(-1, 1); g.translate(-(2 * x + w), 0); } } const z = Math.max(w / im.width, h / im.height); g.drawImage(im, x + w / 2 - (im.width * z) / 2, y + h / 2 - (im.height * z) / 2, im.width * z, im.height * z); g.restore(); };
  const pencil = (g, d, x, y, k, p, color, width, L = 300) => { if (p <= 0) return; if (!paths.has(d)) paths.set(d, new A.Path2D(d)); g.save(); g.translate(x, y); g.scale(k, k); g.strokeStyle = color; g.lineWidth = width / k; g.lineCap = g.lineJoin = "round"; if (p < 1) g.setLineDash([L * p, L * 4]); g.stroke(paths.get(d)); g.restore(); };
  // ---------------------------------------------------------------- the camera: a list of places, never a track per axis
  // `roll` is how far the picture tips, in degrees, when a move lands.
  const SH = [
    { t: E.click - 0.02, d: 1.05, x: 960, y: 455, s: 1.18, roll: -2.4 }, ...(plan.beats ?? []), ...(plan.lean ? [{ t: plan.lean, d: 0.8, x: 960, y: 420, s: 1.5, roll: 1.6 }] : []),
    { t: E.turn, d: E.open - E.turn + 0.25, x: 960, y: 408, s: plan.lean ? 2 : 1.75, slow: 1 }, { t: E.open, d: 0.8, x: 960, y: 540, s: 1, roll: 2.6 },
    { t: E.scenes, d: 0.8, x: 372, y: 330, s: 1.95, roll: -3 }, { t: E.frames, d: 0.85, x: 520, y: 770, s: 2.15, roll: 2.4 },
    { t: E.notes, d: 0.85, x: 1400, y: 440, s: 1.85, roll: 3 }, { t: E.second, d: 0.85, x: 1722, y: 356, s: 4.7, roll: -2.2 },
    { t: E.back, d: 0.95, x: 960, y: 540, s: 1, roll: 2.4 },
    { t: E.steps[0] - 0.1, d: 0.75, x: 470, y: 470, s: 1.45, roll: -2 }, { t: E.steps[1] - 0.1, d: 0.75, x: 900, y: 440, s: 1.5, roll: 2 }, { t: E.steps[2] - 0.1, d: 0.75, x: 1500, y: 470, s: 1.45, roll: 2 }, { t: E.steps[3] - 0.1, d: 0.8, x: 960, y: 540, s: 1, roll: -2.2 },
    { t: E.drop + 0.75, d: 0.85, x: 1240, y: 577, s: 1.36, roll: 1.4 }, { t: E.pick + 0.85, d: 1.1, x: 960, y: 540, s: 1, roll: -1.2 },
  ], PUNCH = [[E.live + 0.1, 0.12], [E.drop + 0.22, -0.07], [E.pick, 0.05]];
  const OV = plan.path ? 0.18 : 1; // with one path there is one movement at a time: nothing shakes on its own
  function cam(t) {
    if (plan.path) { const [x, y, z, a] = spline(plan.path, t), r = (a * Math.PI) / 180; return { x, y, s: z, r, cos: Math.cos(r), sin: Math.sin(r) }; }
    let c = { x: 960, y: 455, s: 1.02 }, r = 0, tip = 0;
    for (const [i, b] of SH.entries()) {
      if (t <= b.t) break; const p = b.slow ? go(bezier(0.45, 0, 0.75, 0.6), t, b.t, b.d) : zip(t, b.t, b.d, 0.075), far = Math.hypot(b.x - c.x, b.y - c.y) * Math.min(c.s, b.s) / W, k0 = b.s / c.s;
      // Zoom in the log, pan so that one point of the picture stays put: a zoom that aims, instead of a zoom that slides.
      let s = c.s * k0 ** p; const q = Math.abs(k0 - 1) < 0.04 ? p : (1 / s - 1 / c.s) / (1 / b.s - 1 / c.s), k = lerp(p, q, 0.75); s *= 1 - Math.min(0.24, far * 0.3) * Math.sin(Math.PI * clamp(p)) ** 2;
      c = { x: lerp(c.x, b.x, k), y: lerp(c.y, b.y, k), s }; if (b.roll) r += b.roll * kick(t - b.t - b.d * 0.26, 5.5, 9);
      // it lands, and keeps going: a little closer, a little towards where it goes next
      const n = SH[i + 1]; tip = lerp(tip, n && !b.slow ? (i % 2 ? 0.7 : -0.7) : 0, clamp(p)); if (!b.slow) { const a = b.t + b.d * 0.3, v = n ? clamp((t - a) / Math.max(0.3, n.t - a)) : clamp((t - a) / 3); c.s *= 1 + (n ? 0.075 : 0.03) * v; if (n) { c.x += (n.x - b.x) * 0.05 * v; c.y += (n.y - b.y) * 0.05 * v; tip = lerp(tip, i % 2 ? -0.7 : 0.7, 0.5 * v); } }
    }
    for (const [at, a] of PUNCH) c.s *= 1 + a * kick(t - at, 6, 12);
    r = ((r + tip) * Math.PI) / 180; return { ...c, r, cos: Math.cos(r), sin: Math.sin(r) };
  }
  const S = (c, x, y) => { const X = (x - c.x) * c.s, Y = (y - c.y) * c.s; return [X * c.cos - Y * c.sin + 960, X * c.sin + Y * c.cos + 540]; };
  const back = (c, X, Y) => { const x = X - 960, y = Y - 540; return [(x * c.cos + y * c.sin) / c.s + c.x, (-x * c.sin + y * c.cos) / c.s + c.y]; };

  // ---------------------------------------------------------------- voices
  const read = (a, x) => { if (x < 0 || x >= a.length - 1) return 0; const i = Math.floor(x); return lerp(a[i], a[i + 1], x - i); };
  function voice(t) {
    for (const v of plan.voices ?? []) { const d = A.voices[v.id], x = (t - v.at) * 100; if (x >= 0 && x < d.env.length) return { who: v.who, env: read(d.soft, x), gate: read(d.gate, x), band: (i) => read(d.bs[i], x) }; }
    if (!plan.voices) { const a = t - E.click - 0.25, w = clamp(a * 3) * clamp((E.open + 0.1 - t) * 3), e = (i) => w * (0.3 + 0.22 * Math.sin(a * 5 - i * 0.7)); return { who: "You", env: e(0), gate: w, band: e }; }
    return { who: null, env: 0, gate: 0, band: () => 0 };
  }
  function load(a) {
    A = a; R = reel(a.plates); UI.usePath2D(a.Path2D); const low = (x, k) => { let y = 0; const f = x.map((v) => (y += (v - y) * k)); y = 0; for (let i = f.length - 1; i >= 0; i--) f[i] = y += (f[i] - y) * k; return f; };
    for (const v of plan.voices ?? []) { const d = a.voices[v.id]; d.soft = low(d.env, 0.16); d.bs = d.bands.map((b) => low(b, 0.14)); d.gate = low(d.voice, 0.09); }
    thumbs = new Map();
    // What was heard, on one clock: loudness, low, middle, high, and how far the wave has run. It runs out of the mark for Opus, into it for you.
    let run = 0, v0 = 0; for (let i = 0; i <= (DUR + 1) * 100; i++) { const v = voice(i / 100), m = (...k) => k.reduce((a, j) => a + v.band(j), 0) / k.length; v0 = lerp(v0, (v.who === "You" ? -1 : 1) * (2.4 + 11 * v.env), 0.06); run += v0 / 100; HEARD.push([v.env, m(0, 1, 2), m(2, 3, 4), m(5, 6), run]); }
  }
  const HEARD = [], heard = (t, k) => { const x = clamp(t * 100, 0, HEARD.length - 1.001), i = Math.floor(x); return lerp(HEARD[i][k], HEARD[i + 1][k], x - i); };
  const thumb = (s, w, h) => { const k = `${s}/${w}`; if (!thumbs.has(k)) { const c = A.canvas(w, h), g = c.getContext("2d"), z = Math.max(w / FW, h / FH); g.translate(w / 2, h / 2); g.scale(z, z); g.translate(-FW / 2, -FH / 2); R.draw(g, s); thumbs.set(k, c); } return thumbs.get(k); };

  // ---------------------------------------------------------------- the composer: fixed to the glass, not to the world
  const hud = (t) => { const p = zip(t, E.click - 0.02, 1.05, 0.05 * OV); return Object.fromEntries(Object.keys(HUD).map((k) => [k, lerp(plan.start[k], HUD[k], p)])); };
  const button = (t) => { const b = hud(t), k = b.h / 78; return { x: b.x + b.w - 39 * k, y: b.y + b.h / 2, k }; };

  // ---------------------------------------------------------------- the voice: threads of one wave, and the wave becomes the screen
  // Every point of a thread hears the recording a moment after the mark does, so a word can be seen travelling. Nothing here loops.
  const THREADS = 30, N = 400, REACH = 1250, HALF = V.w / 2, R0 = 20;
  /** Half of the screen's outline, from the middle of its left side to the middle of its right: up and over, or down and under. */
  function edge(q, side) {
    const a = V.h / 2 - R0, arc = (Math.PI / 2) * R0, b = V.w - 2 * R0; let d = (q <= 0.5 ? q : 1 - q) * (2 * a + 2 * arc + b), x, y;
    if (d < a) [x, y] = [-HALF, d]; else if (d < a + arc) { const h = (d - a) / R0; [x, y] = [-HALF + R0 - R0 * Math.cos(h), a + R0 * Math.sin(h)]; } else [x, y] = [-HALF + R0 + (d - a - arc), V.h / 2];
    return [C.x + (q <= 0.5 ? x : -x), C.y + side * y];
  }
  function thread(t, c, j, n = N) {
    const u = (j / (THREADS - 1)) * 2 - 1, out = zip(t, E.click, 0.9, 0.06 * OV), open = zip(t, E.open, 0.62, 0.12 * OV), taut = clamp((t - E.open + 0.3) / 0.28) ** 2 * (3 - 2 * clamp((t - E.open + 0.3) / 0.28)), b = button(t), [bx, by] = back(c, b.x, b.y), cx = lerp(bx, C.x, out), cy = lerp(by, C.y, out), run = heard(t, 4), fan = Math.cos((u * Math.PI) / 2), pts = [];
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * 2 - 1, d = Math.abs(s) * REACH, h = t - d / 2300, e = heard(h, 0), g = (1 - Math.exp(-((d / 170) ** 2))) * Math.exp(-((d / 760) ** 2)), o = s < 0 ? 0 : 1, a = g * (1 - taut) * clamp(out) * (15 + 215 * e ** 0.85);
      const w = Math.sin(d * 0.0098 - run + u * 1.05) * (0.5 + 0.5 * heard(h, 1)) + Math.sin(d * 0.0215 - run * 1.62 + u * 2.2 + o * 0.9) * (0.24 + 0.55 * heard(h, 2)) + Math.sin(d * 0.047 - run * 2.4 + u * 3.2 + o * 2.1) * 0.42 * heard(h, 3);
      let x = cx + s * lerp(12, REACH, clamp(out, 0, 1.1)), y = cy + a * w * (0.3 + 0.7 * fan) + u * g * (1 - taut) * (9 + 52 * e);
      if (open > 0) { const [fx, fy] = edge(i / n, u < 0 ? -1 : 1); x = lerp(x, fx, open); y = lerp(y, fy, open); } pts.push([x, y]);
    }
    return pts;
  }
  function wave(g, t, c) {
    const up = go(IN, t, E.click + 0.05, 0.4), open = clamp(zip(t, E.open, 0.62, 0)), left = 1 - go(IN, t, E.open + 0.5, 0.45), e = heard(t, 0), boom = t > E.open + 0.2 ? Math.exp(-(t - E.open - 0.2) * 5) : 0, L = up * (1 - open) * (0.3 + 0.75 * e) + 0.75 * boom, [mx, my] = S(c, C.x, C.y);
    if (L > 0.004) { const l = g.createRadialGradient(mx, my, 0, mx, my, 1250); for (const [o, a] of [[0, 0.42], [0.07, 0.29], [0.17, 0.17], [0.36, 0.075], [0.64, 0.022], [1, 0]]) l.addColorStop(o, ivory(a * L)); g.fillStyle = l; g.fillRect(0, 0, W, H); }
    if (left <= 0) return;
    world(g, c, () => {
      g.lineJoin = "round"; const paint = (a) => { const f = g.createRadialGradient(C.x, C.y, 0, C.x, C.y, 1100), k = (v) => ivory(clamp(a * lerp(v, 1, open))); f.addColorStop(0, k(0.0)); f.addColorStop(0.075, k(0)); f.addColorStop(0.16, k(1)); f.addColorStop(0.5, k(0.55)); f.addColorStop(1, k(0)); return f; };
      for (let j = 0; j < THREADS; j++) { const u = Math.abs((j / (THREADS - 1)) * 2 - 1), pts = thread(t, c, j), heart = j === 14 || j === 15; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (heart) { g.strokeStyle = paint(0.07 * up * left); g.lineWidth = 16 / c.s; g.stroke(); } g.strokeStyle = paint((heart ? 1 : 0.13 + 0.5 * (1 - u) ** 1.6) * up * left); g.lineWidth = (heart ? 3 : 1.5) / Math.sqrt(c.s); g.stroke(); }
    });
  }
  // ---------------------------------------------------------------- the conversation, on the wave
  // What Opus says comes out of the mark and is carried off to the left. What you say is written on the right, whole, long enough to be read,
  // and then goes into the mark all at once. The last sentence going in is what opens the screen.
  const talk = plan.speech ?? []; let laid = false;
  const heart = (t, x) => { const d = Math.abs(x - C.x), h = t - d / 2300, e = heard(h, 0), g = (1 - Math.exp(-((d / 170) ** 2))) * Math.exp(-((d / 900) ** 2)), run = heard(t, 4), o = x < C.x ? 0 : 1; return g * (15 + 215 * e ** 0.85) * (Math.sin(d * 0.0098 - run) * (0.5 + 0.5 * heard(h, 1)) + Math.sin(d * 0.0215 - run * 1.62 + o * 0.9) * (0.24 + 0.55 * heard(h, 2))); };
  function lay(g) {
    for (const s of talk) {
      g.font = UI.FONT(100, 700); const all = g.measureText(s.words.map((w) => w[0]).join(" ")).width; s.px = Math.min(108, (100 * (s.out ? 1720 : 1290)) / all); g.font = UI.FONT(s.px, 700); const gap = g.measureText(" ").width * 1.4; let x = 0; s.words = s.words.map(([w, a, z]) => { const l = [...w].map((_, i) => g.measureText(w.slice(0, i)).width), q = { w, a, z, x, l, n: g.measureText(w).width }; x += q.n + gap; return q; }); s.w = x - gap;
      if (s.out) s.K = [[s.words[0].a - 0.05, C.x - 130], ...s.words.map((q) => [q.z + 0.02, C.x - 150 - q.x - q.n])];
    } laid = true;
  }
  const slide = (s, t) => { let a = 0; for (let j = -3; j <= 3; j++) { const u = t + j * 0.035, K = s.K; let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++; a += K[i][1] + (K[i + 1][1] - K[i][1]) * clamp((u - K[i][0]) / (K[i + 1][0] - K[i][0])); } return a / 7 - 26 * Math.max(0, t - s.K.at(-1)[0]) - 5200 * Math.max(0, t - s.gone) ** 2; };
  function letter(g, ch, px, x, y, turn, kx, ky, o) { if (o <= 0.01) return; g.save(); g.translate(x, y); g.rotate(turn); g.scale(kx, ky); g.globalAlpha *= clamp(o); g.font = UI.FONT(px, 700); g.lineJoin = "round"; g.strokeStyle = "rgba(8,8,8,.8)"; g.lineWidth = px * 0.2; g.strokeText(ch, 0, 0); g.fillStyle = IVORY; g.fillText(ch, 0, 0); g.restore(); }
  function speech(g, t, c) {
    if (!talk.length || t > E.open + 0.4) return; if (!laid) lay(g);
    world(g, c, () => { for (const s of talk) {
      if (t < s.words[0].a - 0.1 || t > s.gone + 0.9) continue; const base = s.px * -0.13, seat = (q, i) => q.l[/[,.!]/.test(q.w[i]) && i ? i - 1 : i] - q.l[i]; // it stands on the wave; a comma stays with its letter
      if (s.out) { const X0 = slide(s, t); for (const q of s.words) if (t > q.a - 0.08) q.l.forEach((lx, i) => { const x = X0 + q.x + lx, far = C.x - 118 - x; if (far <= 0 || x < C.x - 2100) return; const near = clamp(far / 260), k = lerp(0.35, 1, near ** 0.6), e = x + seat(q, i), w = heart(t, e); letter(g, q.w[i], s.px, x, C.y + base * k + w * 0.46 * near, clamp((heart(t, e + 60) - heart(t, e - 60)) / 120, -0.5, 0.5) * 0.42 * near, k, k, far / 70 * (1 - clamp((t - s.gone - 0.2) / 0.35))); }); }
      else { const X0 = C.x + 176 - 20 * Math.max(0, t - s.words[0].a); for (const q of s.words) q.l.forEach((lx, i) => { const at = q.a - 0.06 + i * 0.016; if (t < at) return; const b = pop(t, at, 2.9, 0.62), x0 = X0 + q.x + lx, r = (q.x + lx) / s.w, v = clamp((t - s.gone + 0.2 - r * 0.2) / 0.27) ** 2.2, e = x0 + seat(q, i), w = heart(t, e), x = lerp(x0, C.x + 24, v), y = lerp(C.y + base + w * 0.46, C.y + 4, v) + (1 - b) * 70, k = lerp(lerp(0.55, 1, b), 0.12, v); letter(g, q.w[i], s.px, x, y, (1 - b) * 0.5 + clamp((heart(t, e + 60) - heart(t, e - 60)) / 120, -0.5, 0.5) * 0.42 * (1 - v), k * (1 + 1.6 * v * (1 - v) * 4 * 0.5), k, clamp((t - at) * 14) * (1 - clamp((v - 0.86) / 0.14))); }); }
    } });
  }
  /** A sentence going in is felt by the mark: it draws breath, no more than that. */
  const felt = (t) => talk.reduce((v, s) => v + (s.out ? 0 : 0.16 * Math.exp(-(((t - s.gone - 0.02) / 0.11) ** 2))), 0);
  /** The button's own seven bars let go of each other and lie down in the wave. */
  function bars(g, t, c) {
    if (!plan.wave) return; const b = button(t), out = clamp(zip(t, E.click, 0.9, 0)), jump = 1 + 0.9 * Math.exp(-(((t - E.click - 0.09) / 0.07) ** 2)), o = 1 - clamp((out - 0.75) * 4); if (o <= 0) return;
    g.fillStyle = ivory(o); for (let i = 0; i < 7; i++) { const [wx, wy] = S(c, C.x + (i - 3) * 150, C.y), x = lerp(b.x + (i - 3) * 5.6 * b.k, wx, out), y = lerp(b.y, wy, out), h = lerp(WAVE[i] * 1.34 * b.k * jump, 5, out), w = lerp(3.4 * b.k, 4, out); pill(g, x - w / 2, y - h / 2, w, h); g.fill(); }
  }

  // ---------------------------------------------------------------- the actor: the voice, as one line that draws everything it asks for
  // It leaves the mark, goes round the four scenes, runs along the frames, climbs through the notes, crosses the picture and stands still
  // as the playhead, at the second that was said. Every part is drawn by its passing and by nothing else.
  const PEN = plan.pen && (() => {
    const legs = [], round = (b, r) => { const p = [], arc = (cx, cy, a) => { for (let i = 0; i <= 5; i++) { const q = a + (i / 5) * (Math.PI / 2); p.push([cx + r * Math.cos(q), cy + r * Math.sin(q)]); } }; p.push([b.x + r, b.y]); arc(b.x + b.w - r, b.y + r, -Math.PI / 2); arc(b.x + b.w - r, b.y + b.h - r, 0); arc(b.x + r, b.y + b.h - r, Math.PI / 2); arc(b.x + r, b.y + r, Math.PI); return p; };
    const bend = (a, m, b) => Array.from({ length: 25 }, (_, i) => { const u = i / 24, v = 1 - u; return [0, 1].map((k) => v * v * a[k] + 2 * u * v * m[k] + u * u * b[k]); }), len = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
    const run = (t0, t1, list) => { const L = list.map(([, p]) => len(p)), all = L.reduce((a, b) => a + b, 0); let t = t0; list.forEach(([key, p], i) => { const d = ((t1 - t0) * L[i]) / all; legs.push({ key, p, L: L[i], a: t, b: t + d }); t += d; }); };
    const P = plan.pen, at = (b) => [b.x + 16, b.y], c = [0, 1, 2, 3].map(CARD), n = [0, 1, 2].map(NOTE), hx = headX(12.48);
    run(P[0], P[1], [["fly", bend([C.x, C.y], [520, 60], at(c[0]))]]);
    run(P[1], P[2], c.flatMap((b, i) => [[`card${i}`, round(b, 16)], [`to${i}`, i < 3 ? bend(at(b), [b.x - 26, b.y + 80], at(c[i + 1])) : bend(at(b), [b.x - 60, b.y + 120], [LINE.x, LINE.y])]]));
    run(P[2], P[3], [["line", [[LINE.x, LINE.y], [LINE.x + LINE.w, LINE.y]]]]);
    run(P[3], P[4], [["up", bend([LINE.x + LINE.w, LINE.y], [LINE.x + LINE.w + 60, 620], at(n[2]))], ["note2", round(n[2], 16)], ["n1", bend(at(n[2]), [n[2].x - 40, n[2].y - 90], at(n[1]))], ["note1", round(n[1], 16)], ["n0", bend(at(n[1]), [n[1].x - 40, n[1].y - 90], at(n[0]))], ["note0", round(n[0], 16)]]);
    run(P[4], P[5], [["back", bend(at(n[0]), [n[0].x - 70, n[0].y + 90], [n[1].x, n[1].y + 48])]]); run(P[5], P[6], [["shot", bend([n[1].x, n[1].y + 48], [hx + 40, 330], [hx, LINE.y - 17])]]);
    const where = (t) => { const l = legs.find((q) => t < q.b) ?? legs.at(-1); let u = clamp((t - l.a) / (l.b - l.a)); if (l.key === "fly") u = bezier(0.5, 0, 0.7, 0.6)(u); if (l.key === "shot") u = bezier(0.3, 0.1, 0.15, 1)(u); let d = u * l.L; for (let i = 1; i < l.p.length; i++) { const [x0, y0] = l.p[i - 1], [x1, y1] = l.p[i], h = Math.hypot(x1 - x0, y1 - y0); if (d <= h || i === l.p.length - 1) { const v = h ? clamp(d / h) : 1; return [lerp(x0, x1, v), lerp(y0, y1, v)]; } d -= h; } return l.p.at(-1); };
    const leg = Object.fromEntries(legs.map((l) => [l.key, l])), part = (k, t) => clamp((t - leg[k].a) / (leg[k].b - leg[k].a)); return { where, leg, part, from: P[0], to: P[6], hx };
  })();
  const inked = (g, k, p, color, width) => { const { p: pts, L } = PEN.leg[k]; let d = p * L; g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length && d > 0; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], h = Math.hypot(x1 - x0, y1 - y0), v = Math.min(1, d / (h || 1)); g.lineTo(lerp(x0, x1, v), lerp(y0, y1, v)); d -= h; } g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = "round"; g.stroke(); };
  function actor(g, t, c) {
    if (!PEN || t < PEN.from) return; const rest = go(IN, t, PEN.to - 0.06, 0.4), gone = go(IN, t, plan.turn ? plan.turn[0] : E.steps[1], plan.turn ? 0.25 : 0.5); if (gone >= 1) return; const [x, y] = PEN.where(t), e = 0.35 + heard(t, 0) * 0.9, z = 1 / Math.sqrt(c.s);
    if (rest < 1) { g.save(); g.lineCap = "round"; g.globalAlpha = 1 - rest; const n = 26; let q = [x, y]; for (let i = 1; i <= n; i++) { const p = PEN.where(Math.max(PEN.from, t - i * 0.0065)), u = 1 - i / n; g.strokeStyle = ivory(u ** 1.4); g.lineWidth = (1.5 + 7 * u) * z; g.beginPath(); g.moveTo(...q); g.lineTo(...p); g.stroke(); q = p; } g.globalCompositeOperation = "lighter"; const R_ = (90 + 190 * e) * z, l = g.createRadialGradient(x, y, 0, x, y, R_); l.addColorStop(0, ivory(0.75)); l.addColorStop(0.08, ivory(0.42)); l.addColorStop(0.35, ivory(0.12)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(x - R_, y - R_, 2 * R_, 2 * R_); g.restore(); g.fillStyle = "#fff"; g.globalAlpha = 1 - rest; g.beginPath(); g.arc(x, y, 5.5 * z, 0, 7); g.fill(); g.globalAlpha = 1; }
    if (t > PEN.leg.shot.a) { const p = go(bezier(0.3, 0.1, 0.15, 1), t, PEN.leg.shot.a, PEN.leg.shot.b - PEN.leg.shot.a), o = (1 - gone) * clamp((t - PEN.leg.shot.a) * 5); g.save(); g.globalAlpha = o; const h = (LINE.h + 34) * rest; if (h > 0) { g.fillStyle = IVORY; rr(g, x - 2.5, LINE.y - 17, 5, h, 2.5); g.fill(); g.shadowColor = ivory(0.8); g.shadowBlur = 26 * (1 - go(IN, t, PEN.to + 0.2, 0.7)); g.fill(); } g.restore(); g.save(); g.globalAlpha = o; g.strokeStyle = "rgba(8,8,8,.85)"; g.lineWidth = 12; g.lineJoin = "round"; text(g, clock(12.48 * p), x + 20, y - 7, 37, { w: 700, tnum: true }); g.restore(); }
  }
  // ---------------------------------------------------------------- the studio as it is asked for, then as it is written
  const word = (k) => plan.cues[k], passed = (i) => PEN.leg.line.a + ((i + 0.6) / LINE.n) * (PEN.leg.line.b - PEN.leg.line.a);
  function sketch(g, t, c) {
    const o = go(IN, t, E.open + 0.5, 0.3), hot = (at) => { const x = t - at; return x < 0 ? 0 : Math.exp(-x * 2.2) * clamp(x * 14); }, edge = (b) => grey(lerp(0.34, 1, b)), lw = 2.5, step = (i) => clamp((t - E.steps[i]) / (E.steps[i + 1] - E.steps[i])), built = (i) => go(IN, t, E.steps[i + 1] ?? 1e9, 0.4), test = (i) => (t < E.steps[3] ? 0 : hot(E.steps[3] + 0.1 + i * 0.055));
    const tip = (b, at, turn) => { const p = pop(t, at, 2.3, 0.45), x = b.x + b.w / 2, y = b.y + b.h / 2; g.translate(x, y); g.rotate((1 - p) * turn); g.scale(lerp(0.72, 1, p), lerp(0.72, 1, p)); g.translate(-x, -y); };
    const box = (b, r, p, heat, done, k) => { if (p <= 0) return; g.save(); if (done > 0) { g.globalAlpha *= p; g.fillStyle = ivory(0.045 * done); rr(g, b.x, b.y, b.w, b.h, r); g.fill(); g.globalAlpha = 1; } trace(g, b.x, b.y, b.w, b.h, r, p, test(k) > 0.03 ? `rgb(${Math.round(lerp(150, 143, test(k)))},${Math.round(lerp(148, 230, test(k)))},${Math.round(lerp(142, 170, test(k)))})` : edge(Math.max(heat, done * 0.18)), lw); g.restore(); };
    g.save(); g.globalAlpha = o; box(V, 20, 1, hot(word("opens")), built(1), 6); g.restore();
    if (PEN) { // each edge is where the line has been
      const drawn = (k, b, h, done, n) => { const p = PEN.part(k, t); if (p <= 0) return; if (p < 1) inked(g, k, p, IVORY, 3); else box(b, 16, 1, Math.max(hot(PEN.leg[k].b - 0.05), h), done, n); };
      for (let i = 0; i < 4; i++) drawn(`card${i}`, CARD(i), 0, built(0), i); for (let i = 0; i < 3; i++) drawn(`note${i}`, NOTE(i), i === 1 ? hot(PEN.leg.shot.a) : 0, built(2), 12 + i);
      for (let i = 0; i < LINE.n; i++) { const p = go(IN, t, passed(i), 0.3); if (p <= 0) continue; const b = { x: LINE.x + i * CELL + 3, y: LINE.y, w: CELL - 6, h: LINE.h * lerp(0.2, 1, p) }; g.save(); g.globalAlpha = p; box(b, 9, 1, hot(passed(i)), built(1), 4 + i * 0.4); g.restore(); }
    } else {
    for (let i = 0; i < 4; i++) { g.save(); tip(CARD(i), word("scene") + i * 0.075, i % 2 ? 0.16 : -0.16); box(CARD(i), 16, go(GO, t, word("scene") + i * 0.075, 0.45), hot(word("scene") + i * 0.075 + 0.2), built(0), i); g.restore(); }
    for (let i = 0; i < LINE.n; i++) { const at = i < 3 ? plan.ticks[i] : plan.ticks[3] + (i - 3) * 0.028, p = go(IN, t, at, 0.2); if (p <= 0) continue; const b = { x: LINE.x + i * CELL + 3, y: LINE.y, w: CELL - 6, h: LINE.h }; g.save(); g.globalAlpha = p; g.translate(0, (1 - pop(t, at, 2.8, 0.42)) * -58); tip(b, at, 0.5); box(b, 9, 1, hot(at), built(1), 4 + i * 0.4); g.restore(); }
    for (let i = 0; i < 3; i++) { const at = word("note") + [0.08, 0, 0.16][i]; g.save(); tip(NOTE(i), at, i % 2 ? -0.14 : 0.14); box(NOTE(i), 16, go(GO, t, at, 0.45), Math.max(hot(at + 0.25), i === 1 ? hot(word("opens")) : 0), built(2), 12 + i); g.restore(); }
    }
    // "opens the shot": the note reaches the picture
    const n = NOTE(1), link = PEN ? 0 : go(GO, t, word("opens"), 0.35), left = go(GO, t, E.back, 0.7); if (link > 0 && left < 1) { g.strokeStyle = ivory(1 - left); g.lineWidth = 3; g.lineCap = "round"; const y = n.y + 48; g.beginPath(); g.moveTo(n.x, y); g.lineTo(lerp(n.x, V.x + V.w, link), y); g.stroke(); g.fillStyle = ivory(1 - left); g.beginPath(); g.arc(lerp(n.x, V.x + V.w, link), y, 6, 0, 7); g.fill(); }
    // "at its exact second": the one number that matters
    const run = PEN ? go(bezier(0.3, 0.1, 0.15, 1), t, PEN.leg.shot.a, PEN.leg.shot.b - PEN.leg.shot.a) : go(GO, t, word("exact"), 0.75), seen = go(IN, t, PEN ? PEN.leg.note1.b : word("exact") - 0.35, 0.35) * (1 - 0.65 * go(GO, t, E.steps[2], 0.4)); if (seen > 0) text(g, clock(12.48 * run), n.x + 24, n.y + 54, 36, { w: 600, tnum: true, c: ivory(seen * (1 - built(2) * 0.4)) });
    // what goes in them, in pencil, until the code takes its place
    const kept = (i) => 1 - go(IN, t, E.steps[i], 0.45), draws = (at, d = 0.9) => go(bezier(0.3, 0, 0.3, 1), t, at, d), lead = (heat) => ivory(0.34 + 0.5 * heat);
    if (kept(0) > 0) for (let i = 0; i < 4; i++) { const b = CARD(i), at = PEN ? PEN.leg[`card${i}`].b - 0.12 : word("scene") + 0.3 + i * 0.09; g.save(); g.globalAlpha = kept(0); rr(g, b.x, b.y, b.w, b.h, 16); g.clip(); if (R.sketch) shade(g, R.sketch[i], b.x, b.y, b.w, b.h, draws(at, 0.6), 0.7 + 0.3 * hot(at + 0.3)); else pencil(g, PENCIL[i], b.x, b.y, 1, draws(at), lead(hot(at + 0.5)), 1.9); g.restore(); }
    if (kept(1) > 0) {
      for (let i = 0; i < LINE.n; i++) { const at = PEN ? passed(i) + 0.03 : (i < 3 ? plan.ticks[i] : plan.ticks[3] + (i - 3) * 0.028) + 0.08, x = LINE.x + i * CELL + 3, X = 14 + i * 4.3, u = i / (LINE.n - 1); g.save(); g.globalAlpha = kept(1); rr(g, x, LINE.y, CELL - 6, LINE.h, 9); g.clip(); if (R.sketch) { const s = ((i + 0.5) / LINE.n) * 30; shade(g, R.sketch[R.shots.findLastIndex((q) => q.at <= s)], x, LINE.y, CELL - 6, LINE.h, draws(at, 0.35), 0.75 + 0.25 * hot(at)); } else pencil(g, `M0 46H106M${X} 42h22l-4 8h-14zM${X + 6} 42v-6h9v6M${74 - 0.001} ${20 + u * 26}a9 9 0 1 1 0.002 0M${10 + ((i * 17) % 40)} 60h18`, x, LINE.y, 1, draws(at, 0.45), lead(hot(at)), 1.6, 60); g.restore(); }
      const at = PEN ? PEN.leg.shot.a : word("opens") + 0.55; g.save(); g.globalAlpha = kept(1); rr(g, V.x, V.y, V.w, V.h, 20); g.clip(); if (R.sketch) shade(g, R.sketch[2], V.x, V.y, V.w, V.h, draws(at, 0.8), 0.8, !!PEN); else pencil(g, PENCIL[2], V.x, V.y + 24, 4, draws(at, 1.2), lead(0.15), 2.6); g.restore();
    }
    if (kept(2) > 0) for (let i = 0; i < 3; i++) { const b = NOTE(i), at = PEN ? PEN.leg[`note${i}`].b - 0.1 : word("note") + [0.5, 0.35, 0.6][i]; g.save(); g.globalAlpha = kept(2); NOTED[i].forEach((d, j) => pencil(g, d, b.x + 26, b.y + 112 + j * 42, 1, draws(at + j * 0.16, 0.7), lead(i === 1 ? hot(at + 0.3) : 0), 2, 340)); if (i !== 1) pencil(g, "M0 0H118", b.x + 26, b.y + 50, 1, draws(at, 0.4), lead(0), 2); g.restore(); }
    // written: scenes, then the picture and its frames, then the notes
    const ink = (i) => 1 - 0.62 * built(i);
    CODE.card.forEach((l, i) => { const b = CARD(i); code(g, l, b.x + 18, b.y + 36, 14.5, 27, size(l) * 1.02 * remap(step(0), i * 0.12, 0.62 + i * 0.12), ink(0)); });
    code(g, CODE.view, V.x + 44, V.y + 66, 21, 34.5, size(CODE.view) * 1.02 * step(1), ink(1)); for (let i = 0; i < LINE.n; i++) { const l = ["<Frame", ` at={${((i * 30) / LINE.n).toFixed(1)}}`, "/>"]; code(g, l, LINE.x + i * CELL + 12, LINE.y + 23, 13, 18, size(l) * 1.05 * remap(step(1), 0.1 + i * 0.045, 0.3 + i * 0.045), ink(1)); }
    CODE.note.forEach((l, i) => { const b = NOTE(i); code(g, l, b.x + 22, b.y + (i === 1 ? 96 : 50), 14.5, i === 1 ? 25 : 31, size(l) * 1.05 * remap(step(2), i * 0.15, 0.7 + i * 0.15), ink(2)); });
  }

  /** With `plan.turn` the sketch is not written over. Every part turns round once, one after another, and on its back is the code that does it. */
  const FACES = () => [...[0, 1, 2, 3].map((i) => ({ b: CARD(i), r: 16, x: i * 0.05, lines: CODE.card[i], px: 14.5, lead: 27, at: [18, 38] })), { b: V, r: 20, x: 0.34, lines: CODE.view, px: 21, lead: 34.5, at: [44, 66] }, ...Array.from({ length: LINE.n }, (_, i) => ({ b: { x: LINE.x + i * CELL + 3, y: LINE.y, w: CELL - 6, h: LINE.h }, r: 9, x: 0.08 + i * 0.05, lines: ["<Frame", ` at={${((i * 30) / LINE.n).toFixed(1)}}`, "/>"], px: 13, lead: 18, at: [9, 23] })), ...[0, 1, 2].map((i) => ({ b: NOTE(i), r: 16, x: 0.84 + i * 0.06, lines: CODE.note[i], px: 14.5, lead: 31, at: [22, 46] }))];
  function turned(g, t, c) {
    const front = (f) => { g.save(); rr(g, f.b.x - 3, f.b.y - 3, f.b.w + 6, f.b.h + 6, f.r); g.clip(); sketch(g, Math.min(t, E.steps[0] - 0.02), c); g.restore(); }, whole = t < plan.turn[0]; if (whole) return sketch(g, t, c);
    for (const f of FACES()) {
      const at = plan.turn[0] + f.x * (plan.turn[1] - plan.turn[0]), u = go(bezier(0.45, 0, 0.12, 1), t, at, 0.54), a = u * Math.PI, k = Math.cos(a), mx = f.b.x + f.b.w / 2, my = f.b.y + f.b.h / 2, lift = Math.sin(a); g.save(); g.translate(mx, my); g.transform(Math.max(0.004, Math.abs(k)), 0.055 * lift * (k > 0 ? 1 : -1), 0, 1 + 0.06 * lift, 0, 0); g.translate(-mx, -my);
      if (k > 0) front(f); else {
        const ok0 = clamp((t - plan.turn[2] - f.x * 0.3) / 0.16), ok = ok0 * ok0 * (3 - 2 * ok0), glow = ok * Math.exp(-Math.max(0, t - plan.turn[2] - f.x * 0.3 - 0.1) * 3.4); rr(g, f.b.x, f.b.y, f.b.w, f.b.h, f.r); g.fillStyle = "#0f0f0e"; g.fill(); g.save(); g.clip(); code(g, f.lines, f.b.x + f.at[0], f.b.y + f.at[1], f.px, f.lead, size(f.lines) * (0.35 + 0.75 * clamp((t - at - 0.26) / 0.55)), 1); if (glow > 0.01) { g.fillStyle = `rgba(143,230,170,${0.16 * glow})`; g.fillRect(f.b.x, f.b.y, f.b.w, f.b.h); } g.restore(); rr(g, f.b.x, f.b.y, f.b.w, f.b.h, f.r); g.strokeStyle = `rgb(${lerp(92, 143, ok)},${lerp(91, 230, ok * (0.45 + 0.55 * glow))},${lerp(87, 170, ok)})`; g.lineWidth = 2.2; g.stroke();
      }
      if (lift > 0.02 && lift < 0.999) { const l = g.createLinearGradient(f.b.x, 0, f.b.x + f.b.w, 0); l.addColorStop(0, ivory(0)); l.addColorStop(0.5, ivory(0.3 * lift ** 6)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(f.b.x, f.b.y, f.b.w, f.b.h); } g.restore();
    }
  }
  // ---------------------------------------------------------------- the studio, alive
  // once it has landed the video plays; the click takes it from wherever it is
  const ran = (t) => (plan.turn ? Math.max(0, Math.min(t, E.pick) - E.drop - 0.5) : 0), head = (t) => lerp(ran(t), 12.48, go(GO, t, E.pick + 0.04, 0.6));
  function live(g, t, c) {
    const h = head(t), on = zip(t, E.drop, 0.6, 0.09 * OV), full = go(IN, t, E.drop + 0.25, 0.6), sel = go(IN, t, E.pick, 0.25), [tone, power] = R.spill(h), born = (at, d = 0.55) => go(IN, t, E.live + at, d);
    if (on > 0) { const z = power * full * (h >= 12.47 ? lerp(0.35, 1, go(IN, t, E.pick + 0.72, 0.9)) : 1); g.save(); g.globalCompositeOperation = "lighter"; g.translate(C.x, C.y); g.scale(1.5, 1); const l = g.createRadialGradient(0, 0, 200, 0, 0, 760); for (const [o, a] of [[0, 0.26], [0.3, 0.17], [0.6, 0.06], [1, 0]]) l.addColorStop(o, `rgba(${tone},${a * z})`); g.fillStyle = l; g.fillRect(-1000, -800, 2000, 1700); g.restore(); }
    if (plan.turn && h >= 12.47) { const u = t - E.pick - 0.5, f = u > 0 ? Math.exp(-u * 2.1) : 0; if (f > 0.01) { g.save(); g.globalCompositeOperation = "lighter"; const l = g.createRadialGradient(C.x - 40, C.y - 90, 0, C.x - 40, C.y - 90, 1300); l.addColorStop(0, `rgba(255,190,120,${0.85 * f})`); l.addColorStop(0.35, `rgba(255,140,70,${0.36 * f})`); l.addColorStop(1, "rgba(255,120,60,0)"); g.fillStyle = l; g.fillRect(-900, -600, 3700, 2300); g.restore(); } }
    // the picture
    g.save(); rr(g, V.x, V.y, V.w, V.h, 20); g.fillStyle = "#121211"; g.fill(); g.strokeStyle = ivory(0.12); g.lineWidth = 1.5; g.stroke(); g.restore();
    if (on < 1) { g.save(); g.globalAlpha = 1 - clamp(on * 2.5); mark(g, C.x, C.y - 34, 96 * lerp(0.9, 1, born(0)), IVORY); text(g, "Drop a video", C.x, C.y + 76, 26, { w: 500, c: MUTED, align: "center" }); g.restore(); }
    // scenes
    for (let i = 0; i < 4; i++) { const b = CARD(i), at = E.drop + 0.26 + i * 0.07, p = go(IN, t, at, 0.3), jump = t > at ? 1 + OV * 0.16 * kick(t - at, 6, 13) : 1, cur = R.shots.findLastIndex((s) => s.at <= h + 0.001) === i && p > 0 ? 1 : 0; g.save(); g.translate(b.x + b.w / 2, b.y + b.h / 2); g.scale(jump, jump); g.translate(-b.x - b.w / 2, -b.y - b.h / 2); rr(g, b.x, b.y, b.w, b.h, 16); g.fillStyle = "#121211"; g.fill(); if (p > 0) { g.save(); g.clip(); g.globalAlpha = p * lerp(1, cur ? 1 : 0.5, sel); const z = lerp(1.12, 1, p); g.drawImage(thumb(R.keys[i], 568, 293), b.x + b.w / 2 - (b.w * z) / 2, b.y + b.h / 2 - (b.h * z) / 2, b.w * z, b.h * z); const s = g.createLinearGradient(0, b.y + 60, 0, b.y + b.h); s.addColorStop(0, "rgba(8,8,8,0)"); s.addColorStop(1, "rgba(8,8,8,.78)"); g.fillStyle = s; g.fillRect(b.x, b.y, b.w, b.h); text(g, R.shots[i].name, b.x + 16, b.y + b.h - 17, 21, { w: 600 }); g.restore(); } rr(g, b.x, b.y, b.w, b.h, 16); g.strokeStyle = cur && sel ? IVORY : ivory(0.12); g.lineWidth = cur && sel ? 3.5 : 1.5; g.stroke(); g.restore(); }
    // every frame
    g.save(); rr(g, LINE.x, LINE.y, LINE.w, LINE.h, 14); g.fillStyle = "#121211"; g.fill(); g.clip(); for (let i = 0; i < LINE.n; i++) { const p = plan.path ? go(IN, t, E.drop + 0.2 + i * 0.03, 0.4) : pop(t, E.drop + 0.22 + i * 0.024, 2.6, 0.55); if (p <= 0) continue; const x = LINE.x + i * CELL, s = ((i + 0.5) / LINE.n) * 30, past = s <= h ? 1 : 0.5; g.globalAlpha = clamp(p) * lerp(1, past, sel); g.drawImage(thumb(s, 224, 144), x, LINE.y + (1 - p) * (plan.path ? 14 : 60), CELL, LINE.h); g.fillStyle = "rgba(8,8,8,.55)"; g.fillRect(x - 0.75, LINE.y, 1.5, LINE.h); } g.restore(); rr(g, LINE.x, LINE.y, LINE.w, LINE.h, 14); g.strokeStyle = ivory(0.12); g.lineWidth = 1.5; g.stroke();
    // notes
    NOTES.forEach((when, i) => { const b = NOTE(i), at = E.drop + 0.34 + i * 0.08, p = go(IN, t, at, 0.4), s = i === 1 ? sel : 0, press = (i === 1 ? 1 - 0.05 * Math.exp(-(((t - E.pick) / 0.05) ** 2)) + 0.1 * kick(t - E.pick - 0.05, 7, 13) : 1) * (t > at ? 1 + OV * 0.14 * kick(t - at, 6, 13) : 1); g.save(); g.translate(b.x + b.w / 2, b.y + b.h / 2); g.scale(press, press); g.translate(-b.x - b.w / 2, -b.y - b.h / 2); rr(g, b.x, b.y, b.w, b.h, 16); const told = plan.hints && t > plan.hints[i] ? Math.exp(-(t - plan.hints[i]) * 3.2) * clamp((t - plan.hints[i]) * 12) : 0; g.fillStyle = grey(lerp(0.042 + 0.13 * told, 1, s)); g.fill(); g.strokeStyle = ivory((0.12 + 0.75 * told) * (1 - s)); g.lineWidth = 1.5; g.stroke(); if (p > 0) { g.globalAlpha = p * (i === 1 ? 1 : lerp(1, 0.5, sel)); const dy = (1 - p) * 16, ink = s > 0.5 ? INK : IVORY; text(g, clock(when), b.x + 24, b.y + 54 + dy, 36, { w: 600, tnum: true, c: ink }); text(g, R.notes[i][0], b.x + 24, b.y + 112 + dy, 25, { c: s > 0.5 ? "#3a3935" : "#c9c7c0" }); text(g, R.notes[i][1], b.x + 24, b.y + 146 + dy, 25, { c: s > 0.5 ? "#3a3935" : "#c9c7c0" }); } g.restore(); });
    // the video itself, carried from the pointer's hand into its place
    if (on > 0 || t > E.grab) { const f = carried(t, c); g.save(); g.shadowColor = `rgba(0,0,0,${0.6 * (1 - on)})`; g.shadowBlur = 40; g.shadowOffsetY = 14; rr(g, f.x, f.y, f.w, f.h, f.r); g.fillStyle = "#000"; g.fill(); g.shadowColor = "transparent"; g.clip(); g.translate(f.x, f.y); g.scale(f.w / FW, f.h / FH); R.draw(g, h); g.restore(); if (on > 0.98) { rr(g, V.x, V.y, V.w, V.h, 20); g.strokeStyle = ivory(0.16); g.lineWidth = 1.5; g.stroke(); } }
    // where we are
    if (full > 0) { g.save(); g.globalAlpha = full; text(g, clock(h), V.x + 2, 762, 25, { w: 600, tnum: true }); text(g, `Frame ${Math.round(h * 25)}`, V.x + V.w - 2, 762, 23, { c: MUTED, align: "right" }); g.restore(); }
    const x = headX(h), hp = born(0.15); g.save(); g.globalAlpha = hp; g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = 10; g.fillStyle = IVORY; rr(g, x - 2.5, LINE.y - 17, 5, LINE.h + 34, 2.5); g.fill(); g.restore();
  }
  function carried(t, c) { const p = zip(t, E.drop, 0.6, 0.09 * OV), [px, py] = ptr(t), k = lerp(0.6, 1, go(IN, t, E.grab, 0.35)), w = (260 / c.s) * k, [wx, wy] = back(c, px, py); const a = { x: wx + 8, y: wy + 12, w, h: (w * FH) / FW, r: 12 / c.s }; return Object.fromEntries(Object.entries({ x: V.x, y: V.y, w: V.w, h: V.h, r: 20 }).map(([f, v]) => [f, lerp(a[f], v, p)])); }

  // ---------------------------------------------------------------- the hand: between two places, x a little ahead of y
  const HAND = plan.hand(button, S, cam, NOTE);
  function ptr(t) { let [x, y] = HAND[0].p; for (const h of HAND) { if (h.t == null || t <= h.t) continue; const p = go(bezier(0.42, 0, 0.1, 1), t, h.t, h.d), q = go(bezier(0.52, 0, 0.12, 1), t, h.t, h.d), [bx, by] = typeof h.p === "function" ? h.p(t) : h.p; x = lerp(x, bx, p); y = lerp(y, by, q); } return [x, y]; }
  const shown = (t) => plan.seen.reduce((o, [a, b]) => Math.max(o, clamp((t - a) / 0.18) * clamp((b - t) / 0.22)), 0);
  const press = (t) => 1 - [E.click, E.reload, E.pick].reduce((a, x) => a + 0.2 * Math.exp(-(((t - x) / 0.05) ** 2)), 0);

  // ---------------------------------------------------------------- what the composer says
  const STEPS = [["scenes.tsx", "+212", "Writing"], ["viewer.tsx", "+264", "Writing"], ["notes.tsx", "+118", "Writing"], ["npm test", "", "Running"]];
  const LINES = [...plan.lines, ...STEPS.map((s, i) => ({ a: E.steps[i], step: s, i })), { a: E.done, words: [["Done.", 0], ["Reload", 0.3], ["to", 0.38], ["open", 0.46], ["it.", 0.54]], who: "Opus", lead: 1 }, { a: E.live + 0.12, quiet: "Message Opus" }].sort((a, b) => a.a - b.a);
  // Whatever happens above it, the composer feels: it tips and dips, and is level again in half a second.
  const HITS = [[E.click, 1.1, 0], [E.open + 0.2, 0, 16], [E.scenes + 0.25, -1.1, 0], [E.notes + 0.25, 1.1, 0], [E.done, 0, -12], [E.reload, 1.5, 7], [E.drop + 0.2, 0, 14], [E.pick, 0.7, 0]];
  function composer(g, t) {
    const b = hud(t), hit = HITS.reduce((a, [at, r, y]) => [a[0] + OV * r * kick(t - at, 6, 12), a[1] + OV * y * kick(t - at, 6, 12)], [0, 0]); g.save(); g.translate(b.x + b.w / 2, b.y + b.h / 2 + hit[1] * 1.6); g.rotate((hit[0] * 1.6 * Math.PI) / 180); g.translate(-b.x - b.w / 2, -b.y - b.h / 2); panel(g, t, b); g.restore();
  }
  function panel(g, t, b) {
    const k = b.h / 78, cy = b.y + b.h / 2, x = b.x + 82 * k; g.save(); g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 40; g.shadowOffsetY = 12; g.fillStyle = "#1c1c1b"; pill(g, b.x, b.y, b.w, b.h); g.fill(); g.restore(); composerBox(g, b.x, b.y, b.w, b.h);
    // at rest it is NISH's whole composer: model, shield, branch and folder over it, the microphone inside
    { const start = 1 - go(OUT, t, E.click - 0.02, 0.2), back_ = Math.max(0, pop(t, E.reload + 0.75, 2.2, 0.6)) * clamp((1.2 - cam(t).s) * 8); UI.chipsOver(g, b, start, start - 1); if (t > E.reload + 0.75) UI.chipsOver(g, b, clamp(back_ * 1.4), 1 - back_); const m = Math.max(start, clamp(back_)); const quiet = plan.voices ? 1 - voice(t).gate : 1; if (m * quiet > 0.01) icon(g, "mic", b.x + b.w - 96 * k, cy, 27 * k, ivory(0.6 * m * quiet)); }
    g.fillStyle = ivory(0.065); g.beginPath(); g.arc(b.x + 39 * k, cy, 29 * k, 0, 7); g.fill(); icon(g, "plus", b.x + 39 * k, cy, 28 * k, IVORY);
    g.save(); g.beginPath(); g.rect(x - 8 * k, b.y + 2, b.w - 170 * k, b.h - 4); g.clip();
    LINES.forEach((l, i) => {
      const end = LINES[i + 1]?.a ?? 1e9; if (t < l.a - 0.05 || t > end + 0.25) return; const inn = l.first ? 1 : go(IN, t, l.a + 0.02, 0.4), out = go(OUT, t, end - 0.12, 0.15), y = cy + 9.5 * k + (1 - inn) * 30 * k - out * 30 * k; g.save(); g.globalAlpha = clamp(inn * 1.3) * (1 - out);
      if (l.quiet) text(g, l.quiet, x, y, 27 * k, { c: MUTED });
      else if (l.type) { const n = Math.floor(clamp((t - l.type[0]) / (l.type[1] - l.type[0])) * l.text.length), s = l.text.slice(0, n); if (!n) text(g, "Message Opus", x + 4 * k, y, 27 * k, { c: MUTED }); else text(g, s, x, y, 27 * k); g.font = UI.FONT(27 * k); const cw = n ? g.measureText(s).width + 3 * k : 0; if (n % 200 && n < l.text.length || (t * 1.05) % 1 < 0.55) { g.fillStyle = UI.CORAL; pill(g, x + cw, cy - 17 * k, 2.6 * k, 34 * k); g.fill(); } }
      else if (l.step) { const [n, d, v] = l.step; text(g, v, x, y, 25 * k, { c: MUTED }); g.font = UI.FONT(25 * k); const w0 = g.measureText(v).width; g.font = `500 ${24 * k}px Mono`; g.fillStyle = IVORY; g.fillText(n, x + w0 + 14 * k, y); const w1 = g.measureText(n).width, p = clamp((t - l.a) / (E.steps[l.i + 1] - l.a) * 1.12); g.font = `400 ${22 * k}px Mono`; g.fillStyle = "#8fd6a8"; g.fillText(l.i === 3 ? `${Math.round(84 * p)} of 84 passed` : `+${Math.round(+d * p)}`, x + w0 + w1 + 36 * k, y); }
      else { text(g, l.who, x, y - 1 * k, 19 * k, { c: MUTED, w: 500 }); let X = x + 62 * k; for (const [w, at] of l.words) { const a0 = (l.lead ? l.a : 0) + at - 0.05; g.font = UI.FONT(27 * k, 500); [...w].forEach((ch, n) => { const x1 = t - a0 - n * 0.02; if (x1 <= 0) return; const p = pop(x1, 0, 2.7, 0.5), cx = X + g.measureText(w.slice(0, n)).width, cw = g.measureText(ch).width / 2; g.save(); g.globalAlpha *= clamp(x1 * 16); g.translate(cx + cw, y - 9 * k + (1 - p) * 30 * k); g.rotate((1 - p) * 0.7); text(g, ch, -cw, 9 * k, 27 * k, { w: 500 }); g.restore(); }); g.font = UI.FONT(27 * k, 500); X += g.measureText(w + " ").width; } }
      g.restore();
    }); g.restore();
    // once the big wave is the screen, whoever speaks is still heard here
    const vo = plan.voices ? go(IN, t, E.open + 0.7, 0.4) * voice(t).gate : 0; if (vo > 0.01) {
      const x0 = b.x + b.w - 262 * k, w0 = 172 * k, f = g.createLinearGradient(x0, 0, x0 + w0, 0); f.addColorStop(0, ivory(0)); f.addColorStop(0.3, ivory(vo)); f.addColorStop(0.7, ivory(vo)); f.addColorStop(1, ivory(0)); g.strokeStyle = f; g.lineJoin = "round";
      for (let j = 0; j < 7; j++) { const u = j / 3 - 1; g.save(); g.globalAlpha *= j === 3 ? 1 : 0.38; g.lineWidth = (j === 3 ? 2.4 : 1.3) * k; g.beginPath(); for (let i = 0; i <= 60; i++) { const q = (i / 60) * 2 - 1, h = t - Math.abs(q) * 0.12, y = Math.sin(q * 5.2 - heard(t, 4) + u * 0.9) * (0.6 + heard(h, 1)) + Math.sin(q * 11 - heard(t, 4) * 1.6 + u * 1.8) * 0.8 * heard(h, 2); g[i ? "lineTo" : "moveTo"](x0 + ((q + 1) / 2) * w0, cy + y * Math.cos((q * Math.PI) / 2) ** 2 * (2 + 21 * heard(h, 0)) * k); } g.stroke(); g.restore(); }
    }
    // the button: send or wave, then close, then Reload, then send again
    const bt = button(t), r = 29 * k, re = Math.max(0, pop(t, E.pill, 2.4, 0.42) - pop(t, E.reload + 0.1, 2.4, 0.5)), w = Math.max(r * 2, lerp(r * 2, 168 * k, re)), left = bt.x + r - w, pr = press(t), after = go(IN, t, E.reload + 0.25, 0.4); g.save(); g.translate(left + w / 2, bt.y); g.scale(pr, pr); g.translate(-left - w / 2, -bt.y);
    const coral = plan.wave ? 0 : t < E.click ? clamp((t - plan.typed[0]) / 0.15) : 0; g.fillStyle = re > 0.01 ? grey(lerp(0.2, 1, clamp(re * 1.6))) : "#383836"; pill(g, left, bt.y - r, w, r * 2); g.fill(); if (coral) { g.fillStyle = `rgba(232,146,124,${coral})`; pill(g, left, bt.y - r, w, r * 2); g.fill(); }
    if (re > 0.02) text(g, "Reload", left + w / 2, bt.y + 9 * k, 25 * k, { w: 600, c: `rgba(8,8,8,${clamp(re * 2 - 0.8)})`, align: "center" });
    const cross = go(IN, t, E.click + 0.42, 0.3) * (1 - go(OUT, t, E.pill - 0.12, 0.12)); if (cross > 0 && plan.wave) { g.globalAlpha = cross; icon(g, "close", bt.x, bt.y, 25 * k, IVORY); g.globalAlpha = 1; } else if (cross > 0) { g.globalAlpha = cross; g.fillStyle = IVORY; rr(g, bt.x - 8 * k, bt.y - 8 * k, 16 * k, 16 * k, 3.5 * k); g.fill(); g.globalAlpha = 1; }
    const send = plan.wave ? after : t < E.click ? 1 : after; if (send > 0) { g.globalAlpha = send; g.strokeStyle = coral > 0.5 ? "#0b0a08" : "#c9c7c0"; g.lineWidth = 2.6 * k; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(bt.x, bt.y + 9 * k); g.lineTo(bt.x, bt.y - 8 * k); g.moveTo(bt.x - 7.5 * k, bt.y); g.lineTo(bt.x, bt.y - 8 * k); g.lineTo(bt.x + 7.5 * k, bt.y); g.stroke(); g.globalAlpha = 1; }
    if (plan.wave && t < E.click) { g.fillStyle = IVORY; for (let i = 0; i < 7; i++) { const h = WAVE[i] * 1.34 * k; pill(g, bt.x + (i - 3) * 5.6 * k - 1.7 * k, bt.y - h / 2, 3.4 * k, h); g.fill(); } } g.restore();
  }

  // ---------------------------------------------------------------- one frame
  const world = (g, c, f) => { g.save(); g.translate(960, 540); g.rotate(c.r); g.scale(c.s, c.s); g.translate(-c.x, -c.y); f(); g.restore(); };
  function draw(g, t, bare) {
    const c = cam(t), ring = go(bezier(0.35, 0, 0.3, 1), t, E.live, 0.62), RAD = ring * 2050, b = button(t); let over = null; g.fillStyle = INK; g.fillRect(0, 0, W, H);
    if (ring < 1) {
      const room = 0.55 + 0.45 * go(GO, t, E.open, 1), l = g.createRadialGradient(960, 430, 0, 960, 430, 1150); l.addColorStop(0, ivory(0.05 * room)); l.addColorStop(0.5, ivory(0.018 * room)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(0, 0, W, H);
      if (t > E.open + 0.5) world(g, c, () => { (plan.turn ? turned : sketch)(g, t, c); actor(g, t, c); });
      if (t > E.click && t < E.open + 2) { g.save(); wave(g, t, c); g.restore(); speech(g, t, c); if (t < E.click + 1) over = () => bars(g, t, c); }
      const still = go(IN, t, E.click + 0.35, 0.3) * (1 - go(GO, t, PEN ? PEN.leg.shot.a - 0.15 : word("opens") + 0.35, 0.5)); if (still > 0) { const [mx, my] = S(c, C.x, C.y); mark(g, mx, my, 92 * c.s * (1 + felt(t)), ivory(still)); }
    }
    if (ring > 0) {
      g.save(); if (ring < 1) { g.beginPath(); g.arc(b.x, b.y, RAD, 0, 7); g.clip(); } g.fillStyle = INK; g.fillRect(0, 0, W, H); const l = g.createRadialGradient(960, 430, 0, 960, 430, 1150); l.addColorStop(0, ivory(0.045)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(0, 0, W, H); world(g, c, () => live(g, t, c)); g.restore();
      if (ring < 1) { const a = Math.sin(Math.PI * clamp(ring * 1.05)) ** 0.7; g.save(); g.globalCompositeOperation = "lighter"; const e = g.createRadialGradient(b.x, b.y, Math.max(0, RAD - 260), b.x, b.y, RAD + 70); e.addColorStop(0, ivory(0)); e.addColorStop(0.7, ivory(0.1 * a)); e.addColorStop(0.78, ivory(0.32 * a)); e.addColorStop(0.8, ivory(0.1 * a)); e.addColorStop(1, ivory(0)); g.fillStyle = e; g.fillRect(0, 0, W, H); g.strokeStyle = ivory(0.95 * a); g.lineWidth = 3; g.beginPath(); g.arc(b.x, b.y, RAD, 0, 7); g.stroke(); g.restore(); }
    }
    if (c.s > 1.05 && t > E.open + 0.5) { const l = g.createLinearGradient(0, 0, 0, 120), a = clamp((c.s - 1.05) * 5); l.addColorStop(0, `rgba(8,8,8,${0.94 * a})`); l.addColorStop(0.6, `rgba(8,8,8,${0.8 * a})`); l.addColorStop(1, "rgba(8,8,8,0)"); g.fillStyle = l; g.fillRect(0, 0, W, 120); } // nothing is read through the label
    if (!bare) composer(g, t); over?.(); const o = shown(t); if (o > 0) { const [x, y] = ptr(t); g.save(); g.globalAlpha = o; pointer(g, x, y, 1.75, press(t)); g.restore(); }
    g.fillStyle = "rgba(8,8,8,.86)"; pill(g, 1482, 24, 398, 42); g.fill(); text(g, "FREEDOM CONCEPT · NOT SHIPPED", 1856, 52, 20, { w: 500, c: ivory(0.66), align: "right", track: 1 });
  }
  function probe(t) {
    const c = cam(t), a = [], b = hud(t); for (const [x, y] of [[392, 84], [1528, 723], [64, 782], [1856, 403]]) { const [X, Y] = S(c, x, y), inside = 1; a.push(clamp(X, -900, 2800) * inside, clamp(Y, -900, 1900)); }
    a.push(b.x, b.y, b.x + b.w, b.y + b.h, ...ptr(t).map((v) => v * (shown(t) > 0 ? 1 : 0))); const on = t > E.click && t < E.open + 0.9; for (const j of [2, 14, 27]) { const p = on ? thread(t, c, j, 12) : null; for (const i of [2, 3, 4, 8, 9, 10]) a.push(...(p ? S(c, ...p[i]) : [0, 0])); }
    a.push(...(PEN && t > PEN.from && t < PEN.to + 0.1 ? S(c, ...PEN.where(t)) : [0, 0])); a.push(clamp((t - E.live) / 0.62) * 60, 0, headX(t > E.pick ? head(t) : 0) * c.s, 0); const f = t > E.grab ? carried(t, c) : V; a.push(...S(c, f.x, f.y), ...S(c, f.x + f.w, f.y + f.h)); return a;
  }
  return { W, H, FPS, SHUTTER, DUR, PLATES, load, draw, probe, cam };
}
