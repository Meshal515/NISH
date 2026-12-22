// The studio, asked for, built, reloaded, used. One scene, two scripts: spoken (films/studio) and typed (films/studio-silent).
//
// The whole studio is one flat world of 1920 x 1080 units. The camera moves in it and nothing else pretends to:
//   while it is asked for, each part is drawn as a line; while it is built, the lines hold real code;
//   the reload is a ring of light that leaves the button, and what it passes over is alive.
import { bezier, clamp, hash, lerp, remap } from "../../kernel/curve.js";
import { mixStrip, outline, pill, poly, skeleton, strip } from "../../kernel/shape.js";
import * as UI from "../freedom/app-ui.js";
import { composerBox, icon, INK, IVORY, ivory, mark, MUTED, pointer, text } from "../freedom/app-ui.js";
import { POSES, SLOT, WAVE } from "../freedom/cast.js";
import { FH, FW, harbour, SHOTS as REEL, spill } from "./harbour.js";

export const W = 1920, H = 1080, FPS = 60, SHUTTER = 0.5;
// Four curves. Everything in the scene moves on one of them.
const CAM = bezier(0.56, 0, 0.06, 1); // the camera: leaves late, brakes for three times as long as it pulls
const GO = bezier(0.5, 0, 0.08, 1); // a thing travelling with it
const IN = bezier(0.12, 0.9, 0.2, 1); // a thing arriving
const OUT = bezier(0.6, 0, 0.9, 0.4); // a thing leaving
const go = (f, t, at, d) => f(clamp((t - at) / d));

// ---------------------------------------------------------------- the world
export const V = { x: 392, y: 84, w: 1136, h: 639 }, C = { x: 960, y: 403.5 };
const CARD = (i) => ({ x: 64, y: 84 + i * 164.25, w: 284, h: 146.25 }), NOTE = (i) => ({ x: 1572, y: 84 + i * 219, w: 284, h: 201 });
const LINE = { x: 64, y: 782, w: 1792, h: 72, n: 16, dur: 30 }, CELL = LINE.w / LINE.n, headX = (s) => LINE.x + (s / LINE.dur) * LINE.w;
const NOTES = [{ t: 5.04, a: "Hold on the birds", b: "a little longer." }, { t: 12.48, a: "The lamp should", b: "come on here." }, { t: 21, a: "End on the boat,", b: "not the houses." }];
const HUD = { x: 480, y: 944, w: 960, h: 78 };
const grey = (v) => { const m = (a, b) => Math.round(lerp(a, b, v)); return `rgb(${m(8, 245)},${m(8, 243)},${m(8, 237)})`; };
const clock = (s) => `00:${String(Math.floor(s)).padStart(2, "0")}.${String(Math.floor((s % 1) * 1000 + 0.5)).padStart(3, "0")}`;
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
/** A rounded frame drawn by one pen from its upper left corner. */
function trace(g, x, y, w, h, r, p, color, width) {
  if (p <= 0) return; const L = 2 * (w + h) - 8 * r + 2 * Math.PI * r; g.save(); g.strokeStyle = color; g.lineWidth = width; if (p < 1) { g.lineCap = "round"; g.setLineDash([L * p, L * 2]); } rr(g, x, y, w, h, r); g.stroke(); g.restore();
}

const CODE = {
  view: ["export function Viewer({ clip, head }: Props) {", "  const video = useRef<HTMLVideoElement>(null);", "", "  // Land on the frame, not near it.", "  useEffect(() => {", "    const frame = Math.round(head * clip.fps);", "    video.current.currentTime = frame / clip.fps;", "  }, [head, clip.fps]);", "", "  return (", "    <Panel light={clip.colourAt(head)}>", "      <video ref={video} src={clip.url} />", "      <Clock at={head} frame={frame} />", "    </Panel>", "  );", "}"],
  card: [["const shots = await", "  cuts(clip.url);", "return shots.map((s) =>", "  <Card at={s.start} />"], ["export type Shot = {", "  start: number;", "  name: string;", "};"], ["onClick={() =>", "  seek(shot.start)", "}", "aria-current={live}"], ["test(\"finds 4 cuts\", ()", "  => expect(shots)", "  .toHaveLength(4));"]],
  note: [["<Note at={5.04}>", "  <Clock />", "  <p>{note.text}</p>", "</Note>"], ["function open(note) {", "  seek(note.at);", "  select(note.id);", "}"], ["test(\"opens its shot\",", "  () => { open(note);", "  expect(frame())", "  .toBe(312); });"]],
};
const TOKEN = /(\/\/.*$)|("[^"]*")|\b(export|function|const|return|await|type|test|expect|number|string)\b|(\b\d[\d.]*\b)|(<\/?[A-Za-z]+|\/?>)/g;
/** Real code, typed: `n` characters of it. */
function code(g, lines, x, y, size, lead, n, o) {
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
const size = (ls) => ls.reduce((a, l) => a + l.length + 3, 0);

export function make(plan) {
  const E = plan.at, DUR = plan.dur; let A = null, thumbs = null; const paths = new Map();
  /** One path, drawn by a pencil from the start of each of its strokes. */
  const pencil = (g, d, x, y, k, p, color, width, L = 300) => { if (p <= 0) return; if (!paths.has(d)) paths.set(d, new A.Path2D(d)); g.save(); g.translate(x, y); g.scale(k, k); g.strokeStyle = color; g.lineWidth = width / k; g.lineCap = g.lineJoin = "round"; if (p < 1) g.setLineDash([L * p, L * 4]); g.stroke(paths.get(d)); g.restore(); };
  // ---------------------------------------------------------------- the camera: a list of places, never a track per axis
  const SH = [
    { t: E.click - 0.02, d: 1.35, x: 960, y: 455, s: 1.18 }, ...(plan.lean ? [{ t: plan.lean, d: 1.7, x: 960, y: 420, s: 1.55 }] : []),
    { t: E.open, d: 1.45, x: 960, y: 540, s: 1 },
    { t: E.scenes, d: 1.15, x: 372, y: 330, s: 1.95 }, { t: E.frames, d: 1.3, x: 520, y: 770, s: 2.15 },
    { t: E.notes, d: 1.2, x: 1400, y: 440, s: 1.85 }, { t: E.second, d: 1.25, x: 1722, y: 356, s: 4.7 },
    { t: E.back, d: 1.5, x: 960, y: 540, s: 1 }, { t: E.drop + 0.95, d: 1.35, x: 1240, y: 577, s: 1.36 }, { t: E.pick + 0.5, d: 1.7, x: 960, y: 540, s: 1 },
  ];
  function cam(t) {
    let c = { x: 960, y: 455, s: 1.02 };
    for (const b of SH) {
      if (t <= b.t) break; const p = go(CAM, t, b.t, b.d), far = Math.hypot(b.x - c.x, b.y - c.y) * Math.min(c.s, b.s) / W, r = b.s / c.s;
      // Zoom in the log, pan so that one point of the picture stays put: a zoom that aims, instead of a zoom that slides.
      let s = c.s * r ** p; const q = Math.abs(r - 1) < 0.04 ? p : (1 / s - 1 / c.s) / (1 / b.s - 1 / c.s), k = lerp(p, q, 0.75); s *= 1 - Math.min(0.24, far * 0.3) * Math.sin(Math.PI * p) ** 2;
      c = { x: lerp(c.x, b.x, k), y: lerp(c.y, b.y, k), s };
    }
    return c;
  }
  const S = (c, x, y) => [(x - c.x) * c.s + 960, (y - c.y) * c.s + 540];

  // ---------------------------------------------------------------- voices
  const read = (a, x) => { if (x < 0 || x >= a.length - 1) return 0; const i = Math.floor(x); return lerp(a[i], a[i + 1], x - i); };
  function voice(t) {
    for (const v of plan.voices ?? []) { const d = A.voices[v.id], x = (t - v.at) * 100; if (x >= 0 && x < d.env.length) return { who: v.who, env: read(d.soft, x), gate: read(d.gate, x), band: (i) => read(d.bs[i], x) }; }
    if (!plan.voices) { const a = t - E.click - 0.8, w = clamp(a * 2) * clamp((E.open - t) * 3), e = (i) => w * (0.35 + 0.35 * Math.sin(a * 7 - i * 0.7)); return { who: "You", env: e(0), gate: w, band: e }; }
    return { who: null, env: 0, gate: 0, band: () => 0 };
  }
  function load(a) {
    A = a; UI.usePath2D(a.Path2D); const low = (x, k) => { let y = 0; const f = x.map((v) => (y += (v - y) * k)); y = 0; for (let i = f.length - 1; i >= 0; i--) f[i] = y += (f[i] - y) * k; return f; };
    for (const v of plan.voices ?? []) { const d = a.voices[v.id]; d.soft = low(d.env, 0.16); d.bs = d.bands.map((b) => low(b, 0.14)); d.gate = low(d.voice, 0.09); }
    thumbs = new Map();
  }
  const thumb = (s, w, h) => { const k = `${s}/${w}`; if (!thumbs.has(k)) { const c = A.canvas(w, h), g = c.getContext("2d"), z = Math.max(w / FW, h / FH); g.translate(w / 2, h / 2); g.scale(z, z); g.translate(-FW / 2, -FH / 2); harbour(g, s); thumbs.set(k, c); } return thumbs.get(k); };

  // ---------------------------------------------------------------- the composer: fixed to the glass, not to the world
  const hud = (t) => { const p = go(CAM, t, E.click - 0.02, 1.35); return Object.fromEntries(Object.keys(HUD).map((k) => [k, lerp(plan.start[k], HUD[k], p)])); };
  const button = (t) => { const b = hud(t), k = b.h / 78; return { x: b.x + b.w - 39 * k, y: b.y + b.h / 2, k }; };

  // ---------------------------------------------------------------- the seven strips: the button's, the core's, the studio's first lines
  const FIRST = [
    strip({ x: V.x, y: C.y, r: 90, l: V.h, w: 2.5, l1: V.w / 2, b1: 90, l2: V.w / 2, b2: -90 }), strip({ x: V.x + V.w, y: C.y, r: 270, l: V.h, w: 2.5, l1: V.w / 2, b1: 90, l2: V.w / 2, b2: -90 }),
    strip({ x: 960, y: LINE.y, r: 0, l: LINE.w, w: 2.5 }), strip({ x: 960, y: LINE.y + LINE.h, r: 180, l: LINE.w, w: 2.5 }),
    strip({ x: 1572, y: C.y, r: 90, l: V.h, w: 2.5 }), strip({ x: 64, y: C.y, r: 90, l: V.h, w: 2.5 }), strip({ x: headX(0), y: LINE.y + LINE.h / 2, r: 90, l: LINE.h + 34, w: 5 }),
  ];
  const near = (a, b) => { while (b - a > 180) b -= 360; while (b - a < -180) b += 360; return b; };
  function strips(t) {
    const v = voice(t), c = cam(t), b = button(t), out = [];
    for (let i = 0; i < 7; i++) {
      const slot = SLOT[i], r0 = POSES.rest[i], e = v.band([1, 2, 3, 4, 5, 6, 0][i]), you = v.who === "You";
      // The core keeps the mark's own three angles at all times. A voice slides the parts along them: yours draws them in, Opus's sends them out.
      const x = r0.x - 960, y = r0.y - 412, k = lerp(1, 0.86, you ? v.gate : 0) * (1 + (you ? -0.05 : 0.13) * e), a = (r0.r * Math.PI) / 180, slide = (i % 2 ? -1 : 1) * (you ? 30 : 18) * e * (i > 1 ? 1 : 0);
      let s = { ...r0, x: C.x + x * k + Math.cos(a) * slide, y: C.y + y * k + Math.sin(a) * slide, l: r0.l * lerp(1, 0.93, you ? v.gate : 0) + (i > 1 ? 26 * e : 0) };
      const born = t - E.click - 0.05 - i * 0.022, slice = plan.wave ? 1 : go(IN, t, E.click, 0.2);
      if (born < 1.3) { // out of the button: the bars stand up where they are, then all travel on the camera's curve
        const h0 = lerp(58, WAVE[slot] * 1.34, slice), up = go(IN, t, E.click, 0.3), bar = strip({ x: b.x + (slot - 3) * lerp(5.6, 13, up) * b.k, y: b.y, l: h0 * b.k * (1 + 0.75 * up), w: 3.4 * b.k * (1 + 0.6 * up) });
        const [wx, wy] = [(bar.x - 960) / c.s + c.x, (bar.y - 540) / c.s + c.y], from = { ...bar, x: wx, y: wy, l: bar.l / c.s, w: bar.w / c.s, r: 90 + 180 * Math.round((s.r - 90) / 180) }, p = go(GO, born, 0.06, 0.95), q = go(GO, born, 0.16, 0.95);
        s = mixStrip(from, s, (f) => (f === "x" || f === "y" ? p : q));
      }
      const p = go(GO, t, E.open + [0, 0.02, 0.1, 0.13, 0.05, 0.05, 0.16][i], 1.15);
      if (p > 0) { const d = FIRST[i]; s = mixStrip(s, { ...d, r: near(s.r, d.r) }, (f) => (f === "w" ? go(GO, t, E.open + 0.05, 0.8) : p)); }
      out.push({ ...s, i, p });
    }
    return out;
  }

  let soft = null;
  /** The mark is the lamp. Its light fills the room, and every strip in the way throws a shadow outward. */
  function core(g, t, c, list, bare) {
    const v = voice(t), up = go(IN, t, E.click + 0.35, 0.9), gone = 1 - go(GO, t, E.open, 0.7), L = up * gone * (0.42 + 0.75 * v.env), [mx, my] = S(c, C.x, C.y);
    if (L > 0.004 && !bare) {
      const D = 3; soft ??= A.canvas(W / D, H / D); const q = soft.getContext("2d"); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = "source-over"; q.clearRect(0, 0, W / D, H / D); q.scale(1 / D, 1 / D);
      const l = q.createRadialGradient(mx, my, 0, mx, my, 1150); for (const [o, a] of [[0, 0.62], [0.06, 0.42], [0.16, 0.24], [0.34, 0.11], [0.62, 0.035], [1, 0]]) l.addColorStop(o, ivory(a * L)); q.fillStyle = l; q.fillRect(0, 0, W, H);
      q.globalCompositeOperation = "destination-out"; for (const [jx, jy] of [[-9, -5], [9, -5], [0, 10]]) { q.fillStyle = "rgba(0,0,0,.42)"; for (const s of list) { const pts = outline(s).map(([x, y]) => S(c, x, y)); pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], ext = ([x, y]) => [x + (x - mx - jx) * 7, y + (y - my - jy) * 7]; if ((b[0] - a[0]) * (a[1] - my) - (b[1] - a[1]) * (a[0] - mx) > 0) return; poly(q, [a, b, ext(b), ext(a)]); q.fill(); }); } }
      g.drawImage(soft, 0, 0, W, H);
    }
    for (const i of [5, 3, 1, 0, 2, 4, 6]) {
      const s = list[i], pts = outline(s).map(([x, y]) => S(c, x, y)), flat = clamp(1 - s.p * 1.6) * up, lit = lerp(1, clamp(0.5 + 0.7 * v.env), flat);
      if (flat > 0.02) { const d = 15 * flat * c.s, back = pts.map(([x, y]) => { const m = Math.hypot(x - mx, y - my) || 1; return [x + ((x - mx) / m) * d * 0.55, y + ((y - my) / m) * d * 0.55 + d * 0.6]; }); g.fillStyle = grey(0.085 + 0.05 * lit); pts.forEach((a, j) => { const n = (j + 1) % pts.length; poly(g, [a, pts[n], back[n], back[j]]); g.fill(); }); poly(g, back); g.fill(); }
      const f = g.createRadialGradient(mx, my, 60 * c.s, mx, my, 430 * c.s), at = (o, x) => f.addColorStop(o, grey(lerp(lerp(1, 0.55, s.p * (i === 6 ? 0 : 1)), x, flat))); at(0, 1); at(0.45, 0.62 + 0.38 * lit); at(1, 0.26 + 0.5 * lit); g.fillStyle = f; poly(g, pts); g.fill();
      if (flat > 0.02) { g.save(); poly(g, pts); g.clip(); const e = g.createRadialGradient(mx, my, 40, mx, my, 420 * c.s); e.addColorStop(0, `rgba(255,255,255,${0.9 * flat * lit})`); e.addColorStop(1, "rgba(255,255,255,0)"); g.strokeStyle = e; g.lineWidth = 3.2 * c.s; poly(g, pts); g.stroke(); g.restore(); }
    }
  }

  // ---------------------------------------------------------------- the studio as it is asked for, then as it is written
  const word = (k) => plan.cues[k];
  function sketch(g, t, c) {
    const o = go(IN, t, E.open + 0.95, 0.35), hot = (at) => { const x = t - at; return x < 0 ? 0 : Math.exp(-x * 2.2) * clamp(x * 14); }, edge = (b) => grey(lerp(0.34, 1, b)), lw = 2.5, step = (i) => clamp((t - E.steps[i]) / (E.steps[i + 1] - E.steps[i])), built = (i) => go(IN, t, E.steps[i + 1] ?? 1e9, 0.4), test = (i) => (t < E.steps[3] ? 0 : hot(E.steps[3] + 0.1 + i * 0.055));
    const box = (b, r, p, heat, done, k) => { if (p <= 0) return; g.save(); if (done > 0) { g.globalAlpha *= p; g.fillStyle = ivory(0.045 * done); rr(g, b.x, b.y, b.w, b.h, r); g.fill(); g.globalAlpha = 1; } trace(g, b.x, b.y, b.w, b.h, r, p, test(k) > 0.03 ? `rgb(${Math.round(lerp(150, 143, test(k)))},${Math.round(lerp(148, 230, test(k)))},${Math.round(lerp(142, 170, test(k)))})` : edge(Math.max(heat, done * 0.18)), lw); g.restore(); };
    g.save(); g.globalAlpha = o; box(V, 20, 1, hot(word("opens")), built(1), 6); g.restore();
    for (let i = 0; i < 4; i++) box(CARD(i), 16, go(GO, t, word("scene") + i * 0.07, 0.75), hot(word("scene") + i * 0.07 + 0.35), built(0), i);
    for (let i = 0; i < LINE.n; i++) { const at = i < 3 ? plan.ticks[i] : plan.ticks[3] + (i - 3) * 0.028, p = go(IN, t, at, 0.32); if (p <= 0) continue; const b = { x: LINE.x + i * CELL + 3 + (1 - p) * 34, y: LINE.y, w: CELL - 6, h: LINE.h }; g.save(); g.globalAlpha = p; box(b, 9, 1, hot(at), built(1), 4 + i * 0.4); g.restore(); }
    for (let i = 0; i < 3; i++) box(NOTE(i), 16, go(GO, t, word("note") + [0.07, 0, 0.14][i], 0.75), Math.max(hot(word("note") + 0.4), i === 1 ? hot(word("opens")) : 0), built(2), 12 + i);
    // "opens the shot": the note reaches the picture
    const n = NOTE(1), link = go(GO, t, word("opens"), 0.55), left = go(GO, t, E.back, 0.7); if (link > 0 && left < 1) { g.strokeStyle = ivory(1 - left); g.lineWidth = 3; g.lineCap = "round"; const y = n.y + 48; g.beginPath(); g.moveTo(n.x, y); g.lineTo(lerp(n.x, V.x + V.w, link), y); g.stroke(); g.fillStyle = ivory(1 - left); g.beginPath(); g.arc(lerp(n.x, V.x + V.w, link), y, 6, 0, 7); g.fill(); }
    // "at its exact second": the one number that matters
    const run = go(GO, t, word("exact"), 0.75), seen = go(IN, t, word("exact") - 0.35, 0.35) * (1 - 0.65 * go(GO, t, E.steps[2], 0.4)); if (seen > 0) text(g, clock(12.48 * run), n.x + 24, n.y + 54, 36, { w: 600, tnum: true, c: ivory(seen * (1 - built(2) * 0.4)) });
    // what goes in them, in pencil, until the code takes its place
    const kept = (i) => 1 - go(IN, t, E.steps[i], 0.45), draws = (at, d = 0.9) => go(bezier(0.3, 0, 0.3, 1), t, at, d), lead = (heat) => ivory(0.34 + 0.5 * heat);
    if (kept(0) > 0) for (let i = 0; i < 4; i++) { const b = CARD(i), at = word("scene") + 0.3 + i * 0.09; g.save(); g.globalAlpha = kept(0); rr(g, b.x, b.y, b.w, b.h, 16); g.clip(); pencil(g, PENCIL[i], b.x, b.y, 1, draws(at), lead(hot(at + 0.5)), 1.9); g.restore(); }
    if (kept(1) > 0) {
      for (let i = 0; i < LINE.n; i++) { const at = (i < 3 ? plan.ticks[i] : plan.ticks[3] + (i - 3) * 0.028) + 0.08, x = LINE.x + i * CELL + 3, X = 14 + i * 4.3, u = i / (LINE.n - 1); g.save(); g.globalAlpha = kept(1); rr(g, x, LINE.y, CELL - 6, LINE.h, 9); g.clip(); pencil(g, `M0 46H106M${X} 42h22l-4 8h-14zM${X + 6} 42v-6h9v6M${74 - 0.001} ${20 + u * 26}a9 9 0 1 1 0.002 0M${10 + ((i * 17) % 40)} 60h18`, x, LINE.y, 1, draws(at, 0.45), lead(hot(at)), 1.6, 60); g.restore(); }
      const at = word("opens") + 0.55; g.save(); g.globalAlpha = kept(1); rr(g, V.x, V.y, V.w, V.h, 20); g.clip(); pencil(g, PENCIL[2], V.x, V.y + 24, 4, draws(at, 1.2), lead(0.15), 2.6); g.restore();
    }
    if (kept(2) > 0) for (let i = 0; i < 3; i++) { const b = NOTE(i), at = word("note") + [0.5, 0.35, 0.6][i]; g.save(); g.globalAlpha = kept(2); NOTED[i].forEach((d, j) => pencil(g, d, b.x + 26, b.y + 112 + j * 42, 1, draws(at + j * 0.16, 0.7), lead(i === 1 ? hot(at + 0.3) : 0), 2, 340)); if (i !== 1) pencil(g, "M0 0H118", b.x + 26, b.y + 50, 1, draws(at, 0.4), lead(0), 2); g.restore(); }
    // written: scenes, then the picture and its frames, then the notes
    const ink = (i) => 1 - 0.62 * built(i);
    CODE.card.forEach((l, i) => { const b = CARD(i); code(g, l, b.x + 18, b.y + 36, 14.5, 27, size(l) * 1.02 * remap(step(0), i * 0.12, 0.62 + i * 0.12), ink(0)); });
    code(g, CODE.view, V.x + 44, V.y + 66, 21, 34.5, size(CODE.view) * 1.02 * step(1), ink(1)); for (let i = 0; i < LINE.n; i++) { const l = ["<Frame", ` at={${((i * 30) / LINE.n).toFixed(1)}}`, "/>"]; code(g, l, LINE.x + i * CELL + 12, LINE.y + 23, 13, 18, size(l) * 1.05 * remap(step(1), 0.1 + i * 0.045, 0.3 + i * 0.045), ink(1)); }
    CODE.note.forEach((l, i) => { const b = NOTE(i); code(g, l, b.x + 22, b.y + (i === 1 ? 96 : 50), 14.5, i === 1 ? 25 : 31, size(l) * 1.05 * remap(step(2), i * 0.15, 0.7 + i * 0.15), ink(2)); });
  }

  // ---------------------------------------------------------------- the studio, alive
  const head = (t) => 12.48 * go(GO, t, E.pick + 0.05, 0.85);
  function live(g, t, c) {
    const h = head(t), on = go(GO, t, E.drop, 0.75), full = go(IN, t, E.drop + 0.35, 0.8), sel = go(IN, t, E.pick, 0.25), [tone, power] = spill(h), born = (at, d = 0.55) => go(IN, t, E.live + at, d);
    if (on > 0) { const z = power * full * (h >= 12.47 ? lerp(0.35, 1, go(IN, t, E.pick + 0.72, 0.9)) : 1); g.save(); g.globalCompositeOperation = "lighter"; g.translate(C.x, C.y); g.scale(1.5, 1); const l = g.createRadialGradient(0, 0, 200, 0, 0, 760); for (const [o, a] of [[0, 0.26], [0.3, 0.17], [0.6, 0.06], [1, 0]]) l.addColorStop(o, `rgba(${tone},${a * z})`); g.fillStyle = l; g.fillRect(-1000, -800, 2000, 1700); g.restore(); }
    // the picture
    g.save(); rr(g, V.x, V.y, V.w, V.h, 20); g.fillStyle = "#121211"; g.fill(); g.strokeStyle = ivory(0.12); g.lineWidth = 1.5; g.stroke(); g.restore();
    if (on < 1) { g.save(); g.globalAlpha = 1 - clamp(on * 2.5); mark(g, C.x, C.y - 34, 96 * lerp(0.9, 1, born(0)), IVORY); text(g, "Drop a video", C.x, C.y + 76, 26, { w: 500, c: MUTED, align: "center" }); g.restore(); }
    // scenes
    for (let i = 0; i < 4; i++) { const b = CARD(i), p = go(IN, t, E.drop + 0.4 + i * 0.07, 0.6), cur = REEL.findLastIndex((s) => s.at <= h + 0.001) === i && p > 0 ? 1 : 0; g.save(); rr(g, b.x, b.y, b.w, b.h, 16); g.fillStyle = "#121211"; g.fill(); if (p > 0) { g.save(); g.clip(); g.globalAlpha = p * lerp(1, cur ? 1 : 0.5, sel); const z = lerp(1.12, 1, p); g.drawImage(thumb([3, 8.5, 13.4, 25][i], 568, 293), b.x + b.w / 2 - (b.w * z) / 2, b.y + b.h / 2 - (b.h * z) / 2, b.w * z, b.h * z); const s = g.createLinearGradient(0, b.y + 60, 0, b.y + b.h); s.addColorStop(0, "rgba(8,8,8,0)"); s.addColorStop(1, "rgba(8,8,8,.78)"); g.fillStyle = s; g.fillRect(b.x, b.y, b.w, b.h); text(g, REEL[i].name, b.x + 16, b.y + b.h - 17, 21, { w: 600 }); g.restore(); } rr(g, b.x, b.y, b.w, b.h, 16); g.strokeStyle = cur && sel ? IVORY : ivory(0.12); g.lineWidth = cur && sel ? 3.5 : 1.5; g.stroke(); g.restore(); }
    // every frame
    g.save(); rr(g, LINE.x, LINE.y, LINE.w, LINE.h, 14); g.fillStyle = "#121211"; g.fill(); g.clip(); for (let i = 0; i < LINE.n; i++) { const p = go(IN, t, E.drop + 0.35 + i * 0.028, 0.45); if (p <= 0) continue; const x = LINE.x + i * CELL, s = ((i + 0.5) / LINE.n) * 30, past = s <= h ? 1 : 0.5; g.globalAlpha = p * lerp(1, past, sel); g.drawImage(thumb(s, 224, 144), x, LINE.y + (1 - p) * 40, CELL, LINE.h); g.fillStyle = "rgba(8,8,8,.55)"; g.fillRect(x - 0.75, LINE.y, 1.5, LINE.h); } g.restore(); rr(g, LINE.x, LINE.y, LINE.w, LINE.h, 14); g.strokeStyle = ivory(0.12); g.lineWidth = 1.5; g.stroke();
    // notes
    NOTES.forEach((n, i) => { const b = NOTE(i), p = go(IN, t, E.drop + 0.55 + i * 0.08, 0.55), s = i === 1 ? sel : 0, press = i === 1 ? 1 - 0.035 * Math.exp(-(((t - E.pick) / 0.05) ** 2)) : 1; g.save(); g.translate(b.x + b.w / 2, b.y + b.h / 2); g.scale(press, press); g.translate(-b.x - b.w / 2, -b.y - b.h / 2); rr(g, b.x, b.y, b.w, b.h, 16); g.fillStyle = grey(lerp(0.042, 1, s)); g.fill(); g.strokeStyle = ivory(0.12 * (1 - s)); g.lineWidth = 1.5; g.stroke(); if (p > 0) { g.globalAlpha = p * (i === 1 ? 1 : lerp(1, 0.5, sel)); const dy = (1 - p) * 16, ink = s > 0.5 ? INK : IVORY; text(g, clock(n.t), b.x + 24, b.y + 54 + dy, 36, { w: 600, tnum: true, c: ink }); text(g, n.a, b.x + 24, b.y + 112 + dy, 25, { c: s > 0.5 ? "#3a3935" : "#c9c7c0" }); text(g, n.b, b.x + 24, b.y + 146 + dy, 25, { c: s > 0.5 ? "#3a3935" : "#c9c7c0" }); } g.restore(); });
    // the video itself, carried from the pointer's hand into its place
    if (on > 0 || t > E.grab) { const f = carried(t, c); g.save(); g.shadowColor = `rgba(0,0,0,${0.6 * (1 - on)})`; g.shadowBlur = 40; g.shadowOffsetY = 14; rr(g, f.x, f.y, f.w, f.h, f.r); g.fillStyle = "#000"; g.fill(); g.shadowColor = "transparent"; g.clip(); g.translate(f.x, f.y); g.scale(f.w / FW, f.h / FH); harbour(g, h); g.restore(); if (on > 0.98) { rr(g, V.x, V.y, V.w, V.h, 20); g.strokeStyle = ivory(0.16); g.lineWidth = 1.5; g.stroke(); } }
    // where we are
    if (full > 0) { g.save(); g.globalAlpha = full; text(g, clock(h), V.x + 2, 762, 25, { w: 600, tnum: true }); text(g, `Frame ${Math.round(h * 25)}`, V.x + V.w - 2, 762, 23, { c: MUTED, align: "right" }); g.restore(); }
    const x = headX(h), hp = born(0.15); g.save(); g.globalAlpha = hp; g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = 10; g.fillStyle = IVORY; rr(g, x - 2.5, LINE.y - 17, 5, LINE.h + 34, 2.5); g.fill(); g.restore();
  }
  function carried(t, c) { const p = go(GO, t, E.drop, 0.75), [px, py] = ptr(t), k = lerp(0.6, 1, go(IN, t, E.grab, 0.35)), w = (260 / c.s) * k, wx = (px - 960) / c.s + c.x, wy = (py - 540) / c.s + c.y; const a = { x: wx + 8, y: wy + 12, w, h: (w * FH) / FW, r: 12 / c.s }; return Object.fromEntries(Object.entries({ x: V.x, y: V.y, w: V.w, h: V.h, r: 20 }).map(([f, v]) => [f, lerp(a[f], v, p)])); }

  // ---------------------------------------------------------------- the hand: between two places, x a little ahead of y
  const HAND = plan.hand(button, S, cam, NOTE);
  function ptr(t) { let [x, y] = HAND[0].p; for (const h of HAND) { if (h.t == null || t <= h.t) continue; const p = go(bezier(0.42, 0, 0.1, 1), t, h.t, h.d), q = go(bezier(0.52, 0, 0.12, 1), t, h.t, h.d), [bx, by] = typeof h.p === "function" ? h.p(t) : h.p; x = lerp(x, bx, p); y = lerp(y, by, q); } return [x, y]; }
  const shown = (t) => plan.seen.reduce((o, [a, b]) => Math.max(o, clamp((t - a) / 0.18) * clamp((b - t) / 0.22)), 0);
  const press = (t) => 1 - [E.click, E.reload, E.pick].reduce((a, x) => a + 0.14 * Math.exp(-(((t - x) / 0.05) ** 2)), 0);

  // ---------------------------------------------------------------- what the composer says
  const STEPS = [["scenes.tsx", "+212", "Writing"], ["viewer.tsx", "+264", "Writing"], ["notes.tsx", "+118", "Writing"], ["npm test", "", "Running"]];
  const LINES = [...plan.lines, ...STEPS.map((s, i) => ({ a: E.steps[i], step: s, i })), { a: E.done, words: [["Done.", 0], ["Reload", 0.3], ["to", 0.38], ["open", 0.46], ["it.", 0.54]], who: "Opus", lead: 1 }, { a: E.live + 0.12, quiet: "Message Opus" }].sort((a, b) => a.a - b.a);
  function composer(g, t) {
    const b = hud(t), k = b.h / 78, cy = b.y + b.h / 2, x = b.x + 82 * k; g.save(); g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 40; g.shadowOffsetY = 12; g.fillStyle = "#1c1c1b"; pill(g, b.x, b.y, b.w, b.h); g.fill(); g.restore(); composerBox(g, b.x, b.y, b.w, b.h);
    g.fillStyle = ivory(0.065); g.beginPath(); g.arc(b.x + 39 * k, cy, 29 * k, 0, 7); g.fill(); icon(g, "plus", b.x + 39 * k, cy, 28 * k, IVORY);
    g.save(); g.beginPath(); g.rect(x - 8 * k, b.y + 2, b.w - 170 * k, b.h - 4); g.clip();
    LINES.forEach((l, i) => {
      const end = LINES[i + 1]?.a ?? 1e9; if (t < l.a - 0.05 || t > end + 0.25) return; const inn = l.first ? 1 : go(IN, t, l.a + 0.02, 0.4), out = go(OUT, t, end - 0.12, 0.15), y = cy + 9.5 * k + (1 - inn) * 30 * k - out * 30 * k; g.save(); g.globalAlpha = clamp(inn * 1.3) * (1 - out);
      if (l.quiet) text(g, l.quiet, x, y, 27 * k, { c: MUTED });
      else if (l.type) { const n = Math.floor(clamp((t - l.type[0]) / (l.type[1] - l.type[0])) * l.text.length), s = l.text.slice(0, n); if (!n) text(g, "Message Opus", x + 4 * k, y, 27 * k, { c: MUTED }); else text(g, s, x, y, 27 * k); g.font = UI.FONT(27 * k); const cw = n ? g.measureText(s).width + 3 * k : 0; if (n % 200 && n < l.text.length || (t * 1.05) % 1 < 0.55) { g.fillStyle = UI.CORAL; pill(g, x + cw, cy - 17 * k, 2.6 * k, 34 * k); g.fill(); } }
      else if (l.step) { const [n, d, v] = l.step; text(g, v, x, y, 25 * k, { c: MUTED }); g.font = UI.FONT(25 * k); const w0 = g.measureText(v).width; g.font = `500 ${24 * k}px Mono`; g.fillStyle = IVORY; g.fillText(n, x + w0 + 14 * k, y); const w1 = g.measureText(n).width, p = clamp((t - l.a) / (E.steps[l.i + 1] - l.a) * 1.12); g.font = `400 ${22 * k}px Mono`; g.fillStyle = "#8fd6a8"; g.fillText(l.i === 3 ? `${Math.round(84 * p)} of 84 passed` : `+${Math.round(+d * p)}`, x + w0 + w1 + 36 * k, y); }
      else { text(g, l.who, x, y - 1 * k, 19 * k, { c: MUTED, w: 500 }); let X = x + 62 * k; for (const [w, at] of l.words) { const p = go(IN, t, (l.lead ? l.a : 0) + at - 0.03, 0.25); text(g, w, X, y, 27 * k, { w: 500, c: ivory(lerp(0.28, 1, p)) }); g.font = UI.FONT(27 * k, 500); X += g.measureText(w + " ").width; } }
      g.restore();
    }); g.restore();
    // the button: send or wave, then close, then Reload, then send again
    const bt = button(t), r = 29 * k, re = go(IN, t, E.pill, 0.45) * (1 - go(IN, t, E.reload + 0.12, 0.4)), w = lerp(r * 2, 168 * k, re), left = bt.x + r - w, pr = press(t), after = go(IN, t, E.reload + 0.25, 0.4); g.save(); g.translate(left + w / 2, bt.y); g.scale(pr, pr); g.translate(-left - w / 2, -bt.y);
    const coral = plan.wave ? 0 : t < E.click ? clamp((t - plan.typed[0]) / 0.15) : 0; g.fillStyle = re > 0.01 ? grey(lerp(0.2, 1, clamp(re * 1.6))) : "#383836"; pill(g, left, bt.y - r, w, r * 2); g.fill(); if (coral) { g.fillStyle = `rgba(232,146,124,${coral})`; pill(g, left, bt.y - r, w, r * 2); g.fill(); }
    if (re > 0.02) text(g, "Reload", left + w / 2, bt.y + 9 * k, 25 * k, { w: 600, c: `rgba(8,8,8,${clamp(re * 2 - 0.8)})`, align: "center" });
    const cross = go(IN, t, E.click + 0.55, 0.35) * (1 - go(OUT, t, E.pill - 0.12, 0.12)); if (cross > 0 && plan.wave) { g.globalAlpha = cross; icon(g, "close", bt.x, bt.y, 25 * k, IVORY); g.globalAlpha = 1; } else if (cross > 0) { g.globalAlpha = cross; g.fillStyle = IVORY; rr(g, bt.x - 8 * k, bt.y - 8 * k, 16 * k, 16 * k, 3.5 * k); g.fill(); g.globalAlpha = 1; }
    const send = plan.wave ? after : t < E.click ? 1 : after; if (send > 0) { g.globalAlpha = send; g.strokeStyle = coral > 0.5 ? "#0b0a08" : "#c9c7c0"; g.lineWidth = 2.6 * k; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(bt.x, bt.y + 9 * k); g.lineTo(bt.x, bt.y - 8 * k); g.moveTo(bt.x - 7.500 * k, bt.y); g.lineTo(bt.x, bt.y - 8 * k); g.lineTo(bt.x + 7.500 * k, bt.y); g.stroke(); g.globalAlpha = 1; }
    if (plan.wave && t < E.click) { g.fillStyle = IVORY; for (let i = 0; i < 7; i++) { const h = WAVE[i] * 1.34 * k; pill(g, bt.x + (i - 3) * 5.6 * k - 1.7 * k, bt.y - h / 2, 3.4 * k, h); g.fill(); } } g.restore();
  }

  // ---------------------------------------------------------------- one frame
  const world = (g, c, f) => { g.save(); g.translate(960, 540); g.scale(c.s, c.s); g.translate(-c.x, -c.y); f(); g.restore(); };
  function draw(g, t) {
    const c = cam(t), ring = go(bezier(0.35, 0, 0.3, 1), t, E.live, 0.95), R = ring * 2050, b = button(t); let over = null; g.fillStyle = INK; g.fillRect(0, 0, W, H);
    if (ring < 1) {
      const room = 0.55 + 0.45 * go(GO, t, E.open, 1), l = g.createRadialGradient(960, 430, 0, 960, 430, 1150); l.addColorStop(0, ivory(0.05 * room)); l.addColorStop(0.5, ivory(0.018 * room)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(0, 0, W, H);
      if (t > E.open + 0.9) world(g, c, () => sketch(g, t, c));
      const list = strips(t), fade = 1 - go(IN, t, E.open + 1.05, 0.35); if (t > E.click && fade > 0) { g.save(); g.globalAlpha = fade; core(g, t, c, list); g.restore(); if (t < E.click + 1.15) over = () => { g.save(); core(g, t, c, list, true); g.restore(); }; }
      const still = go(IN, t, E.click + 0.5, 0.6) * (1 - go(GO, t, word("opens") + 0.35, 0.5)); if (still > 0) { const [mx, my] = S(c, C.x, C.y); mark(g, mx, my, 92 * c.s, ivory(still)); }
    }
    if (ring > 0) {
      g.save(); if (ring < 1) { g.beginPath(); g.arc(b.x, b.y, R, 0, 7); g.clip(); } g.fillStyle = INK; g.fillRect(0, 0, W, H); const l = g.createRadialGradient(960, 430, 0, 960, 430, 1150); l.addColorStop(0, ivory(0.045)); l.addColorStop(1, ivory(0)); g.fillStyle = l; g.fillRect(0, 0, W, H); world(g, c, () => live(g, t, c)); g.restore();
      if (ring < 1) { const a = Math.sin(Math.PI * clamp(ring * 1.05)) ** 0.7; g.save(); g.globalCompositeOperation = "lighter"; const e = g.createRadialGradient(b.x, b.y, Math.max(0, R - 260), b.x, b.y, R + 70); e.addColorStop(0, ivory(0)); e.addColorStop(0.7, ivory(0.1 * a)); e.addColorStop(0.78, ivory(0.32 * a)); e.addColorStop(0.8, ivory(0.1 * a)); e.addColorStop(1, ivory(0)); g.fillStyle = e; g.fillRect(0, 0, W, H); g.strokeStyle = ivory(0.95 * a); g.lineWidth = 3; g.beginPath(); g.arc(b.x, b.y, R, 0, 7); g.stroke(); g.restore(); }
    }
    composer(g, t); over?.(); const o = shown(t); if (o > 0) { const [x, y] = ptr(t); g.save(); g.globalAlpha = o; pointer(g, x, y, 1.75, press(t)); g.restore(); }
    g.fillStyle = "rgba(8,8,8,.86)"; pill(g, 1482, 24, 398, 42); g.fill(); text(g, "FREEDOM CONCEPT · NOT SHIPPED", 1856, 52, 20, { w: 500, c: ivory(0.66), align: "right", track: 1 });
  }
  function probe(t) {
    const c = cam(t), a = [], b = hud(t); for (const [x, y] of [[392, 84], [1528, 723], [64, 782], [1856, 403]]) { const [X, Y] = S(c, x, y), inside = 1; a.push(clamp(X, -900, 2800) * inside, clamp(Y, -900, 1900)); }
    a.push(b.x, b.y, b.x + b.w, b.y + b.h, ...ptr(t).map((v) => v * (shown(t) > 0 ? 1 : 0))); const L = t > E.click && t < E.open + 1.4 ? strips(t) : null; for (let i = 0; i < 7; i++) if (L) for (const p of [skeleton(L[i])[1], skeleton(L[i])[2]]) a.push(...S(c, ...p)); else a.push(0, 0, 0, 0);
    a.push(clamp((t - E.live) / 0.95) * 60, 0, headX(t > E.pick ? head(t) : 0) * c.s, 0); const f = t > E.grab ? carried(t, c) : V; a.push(...S(c, f.x, f.y), ...S(c, f.x + f.w, f.y + f.h)); return a;
  }
  return { W, H, FPS, SHUTTER, DUR, load, draw, probe, cam };
}
