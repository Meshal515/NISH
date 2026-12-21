// FREEDOM, 30 seconds. draw(ctx, t) paints any moment from nothing but t: no state, no randomness.
import { clamp, EASE, easeFn, lerp, remap, score, spring, wander, whip } from "../../kernel/curve.js";
import { line, matte, mixStrip, outline, parent, pill, poly, skeleton, strip, trim } from "../../kernel/shape.js";
import * as UI from "./app-ui.js";
import { BTN, COMPOSER, composerBox, HERO, icon, INK, IVORY, ivory, mark, MUTED, pointer, text } from "./app-ui.js";
import { C, LINE, MARK_END, N, NOTE, NOTES, POSES, SLOT, STEM_OF, STEMS, STUDIO, VIEW, WAVE, WORD } from "./cast.js";
import { T, TRACKS, VOICES } from "./score.js";

export const W = 1920, H = 1080, FPS = 60, DUR = 30;
let R = score(TRACKS), A = null;
export const setTracks = (tracks) => { R = score(tracks); };
const ease = (n, p) => EASE[n](clamp(p));

/** assets: { voices: {id: listen.json}, words, Path2D, canvas(w,h) } */
export function load(assets) {
  A = assets; UI.usePath2D(assets.Path2D);
  for (const v of VOICES) {
    const d = A.voices[v.id], g = [];
    let y = 0; // the gate: opens 50 ms before a phrase, closes as the breath ends
    for (let i = 0; i < d.voice.length; i++) { const on = d.voice[Math.min(i + 5, d.voice.length - 1)]; y += (on - y) * (1 - Math.exp(-0.01 / (on > y ? 0.07 : 0.085))); g.push(y); }
    d.gate = g;
  }
  thumbs.clear();
}
const read = (a, x) => { if (x < 0 || x >= a.length - 1) return 0; const i = Math.floor(x); return lerp(a[i], a[i + 1], x - i); };
/** The voice at t: { who, env, gate, band(i) }. Silence reads as zeros. */
function voice(t) {
  for (const v of VOICES) {
    const d = A.voices[v.id], x = (t - v.at) * 100;
    if (x >= 0 && x < d.env.length) return { who: v.who, env: read(d.env, x), gate: read(d.gate, x), band: (i) => read(d.bands[i], x) };
  }
  return { who: null, env: 0, gate: 0, band: () => 0 };
}

// ---------------------------------------------------------------- camera
const cam = (t) => ({ x: R("cam.x", t), y: R("cam.y", t), s: R("cam.s", t) });
const toScreen = (c, x, y) => [(x - c.x) * c.s + 960, (y - c.y) * c.s + 540];

// ---------------------------------------------------------------- the seven strips
const BAND = [1, 2, 3, 4, 5, 6, 0];
const DEPTH = [0.55, 0.8, 0.95, 0.7, 1.15, 1.0, 1.3]; // nearer strips cross the camera faster
const OPEN = [0.05, 0.0, 0.1, 0.13, 0.03, 0.16, 0.2]; // each leaves the button in its own time
const PASS = [0.0, 0.03, 0.05, 0.12, 0.08, 0.1, 0.14];
const LAND = [0.05, 0.13, 0, 0.21, 0.09, 0.13, 0.17];

function waveBar(i, t) {
  const c = cam(t), k = SLOT[i], p = R("btn.slice", t), press = R("btn.press", t);
  const [x, y] = toScreen(c, BTN.x + (k - 3) * lerp(44 / 7, 4.15, p) * press, BTN.y);
  return strip({ x, y, r: 90, l: lerp(44, WAVE[k], p) * c.s * press, w: lerp(44 / 7 + 0.4, 2.5, p) * c.s * press });
}
const OPENING = [0.12, 0.55, 0.25, 1]; // answers the click inside two frames, then eases
const nearest = (a, b) => { let d = b; while (d - a > 180) d -= 360; while (d - a < -180) d += 360; return d; };
const blend = (a, b, p) => (p === 0 ? a : mixStrip(a, { ...b, r: nearest(a.r, b.r) }, p));

function core(i, t) {
  const v = voice(t), e = v.band(BAND[i]), user = v.who === "You";
  let s = blend(POSES.rest[i], POSES.listen[i], user ? v.gate : 0);
  s = blend(s, POSES.board[i], R("core.board", t));
  const fr = R("core.frames", t);
  if (fr) s = blend(s, { ...POSES.frames[i], x: POSES.frames[i].x + (R("core.step", t) - 1.5) * 26 }, fr);
  const nt = R("core.note", t);
  s = blend(s, POSES.note[i], nt * (user ? lerp(0.35, 1, v.gate) : 1));
  s = blend(s, POSES.grip[i], R("core.grip", t));
  // Speech moves it: the person's voice presses the strips in, NISH's own pushes them out.
  const dx = s.x - C.x, dy = s.y - C.y, m = Math.hypot(dx, dy) || 1, calm = 1 - 0.55 * Math.max(R("core.board", t), fr);
  const out = (user ? -20 * e : 34 * e) * calm + (1.6 + i * 0.3) * wander(t * 1.4, i);
  const k = lerp(1, 1.09, R("core.push", t)) * (1 + (user ? -0.018 : 0.03) * v.env * calm);
  return {
    ...s, x: C.x + (dx + (dx / m) * out) * k, y: C.y + (dy + (dy / m) * out) * k,
    l: (s.l + (user ? 46 : 26) * e * calm) * k, l1: (s.l1 + (s.l1 > 1 ? 38 * e * calm : 0)) * k, l2: (s.l2 + (s.l2 > 1 ? 30 * e * calm : 0)) * k,
    w: s.w * k * (1 + 0.1 * e * calm), r: s.r + (user ? 5 : -4) * e * calm * (i % 2 ? 1 : -1) + wander(t, i + 9) * 0.6,
  };
}

function studioStrip(i, t) {
  const s = { ...STUDIO[i] };
  if (i === 4) s.x = LINE.x + (R("head", t) / LINE.dur) * LINE.w;
  if (i === 6) { const p = R("note.sel", t); s.w = lerp(5, 9, p); s.x += p * 2; }
  return s;
}

export function strips(t) {
  const out = [];
  for (let i = 0; i < N; i++) {
    let s, tone = [1, 0.93, 0.97, 0.8, 0.88, 0.72, 1][i], shade = 0;
    const f0 = t - T.wave - OPEN[i] * 0.3, u = f0 - 0.06 - OPEN[i] * 0.7;
    if (f0 <= 0) { s = waveBar(i, t); tone = 1; } else {
      const a = waveBar(i, T.wave), live = core(i, t);
      if (u < 2) { // the core is parented to the mark, which the camera is still bringing in
        const [mx, my] = toScreen(cam(t), HERO.x, HERO.y); live.x += mx - C.x; live.y += my - C.y;
        a.r = 90 + 180 * Math.round((live.r - 90) / 180); // an upright bar has no top: start from the nearer one
      }
      // Place, turn and size each ride their own curve; that is what makes one piece feel hand-animated.
      const pos = whip(u / 0.86, 0.3, 4), turn = spring(u - 0.12, 1.75, 0.55), size = spring(u - 0.06, 1.7, 0.6), thick = ease("travel", (u - 0.05) / 0.7);
      if (u < 2) {
        // First the icon opens where it was clicked: bars spread and stretch. Only then do they travel.
        const [bx, by] = toScreen(cam(t), BTN.x, BTN.y), fan = easeFn(OPENING)(clamp(f0 / 0.42)), wing = spring(u - 0.2, 1.7, 0.6);
        a.x = bx + (SLOT[i] - 3) * lerp(4.15 * cam(T.wave).s, 74, fan); a.y = by + [10, -6, -20, -40, -24, 0, 12][SLOT[i]] * fan; a.l *= 1 + 3.6 * fan; a.w *= 1 + 1.7 * fan;
        const dx = live.x - a.x, dy = live.y - a.y, m = Math.hypot(dx, dy) || 1, arc = Math.sin(Math.PI * clamp(pos)) * [-210, 50, -40, 70, 30, -150, 110][i];
        s = mixStrip(a, live, (f) => (f === "r" ? turn : f === "w" || f[0] === "c" ? thick : f === "x" || f === "y" ? pos : f === "l" ? size : wing));
        s.x += (-dy / m) * arc; s.y += (dx / m) * arc;
      } else s = live;
      shade = clamp((u - 0.1) / 0.5); tone = lerp(1, tone, shade);
    }
    if (t > TRACKS.gap[0].t) {
      const p = R("gap", t - PASS[i]), rush = R("gap.rush", t - PASS[i] * 0.6);
      const b = studioStrip(i, t), dest = { ...b, r: nearest(s.r, b.r) };
      const late = ease("travel", remap(p, 0.12, 1));
      s = mixStrip(s, dest, (f) => (f === "w" ? remap(p, 0.25, 1) : f === "r" || f[0] === "b" || f[0] === "c" ? late : p));
      const z = 1 + rush * DEPTH[i] * 1.3;
      s.x = C.x + (s.x - C.x) * z; s.y = C.y + (s.y - C.y) * z; s.l *= z; s.l1 *= z; s.l2 *= z; s.w *= 1 + rush * DEPTH[i] * 0.8;
      shade = 1 - remap(p, 0.5, 0.95); tone = lerp(tone, [1, 1, 0.24, 0.4, 1, 0.4, lerp(0.4, 1, R("note.sel", t))][i], remap(p, 0.55, 1));
    }
    const q = t - T.end - LAND[i];
    if (q > 0) {
      const d = STEMS[i], p = whip(q / 0.78, 0.3, 4.2);
      const arc = Math.sin(Math.PI * p) * [40, -60, 30, 90, -80, 70, 40][i];
      s = mixStrip(s, { ...d, r: nearest(s.r, d.r) }, (f) => (f === "w" ? ease("land", (q - 0.12) / 0.6) : f === "l" ? spring(q - 0.05, 1.9, 0.72) : p));
      s.y += arc; tone = lerp(tone, 1, clamp(q / 0.25)); shade = 0;
    }
    out.push({ ...s, tone, shade, i });
  }
  return out;
}

const grey = (v) => { const m = (a, b) => Math.round(lerp(a, b, v)); return `rgb(${m(8, 245)},${m(8, 243)},${m(8, 237)})`; };
function paintStrips(ctx, t, list = strips(t)) {
  for (const i of [5, 3, 1, 0, 2, 4, 6]) {
    const s = list[i];
    ctx.save();
    if (s.shade > 0.01) { ctx.shadowColor = `rgba(0,0,0,${0.62 * s.shade})`; ctx.shadowBlur = 34; ctx.shadowOffsetX = 5; ctx.shadowOffsetY = 12; }
    ctx.fillStyle = grey(s.tone); poly(ctx, outline(s)); ctx.fill(); ctx.restore();
  }
}

// ---------------------------------------------------------------- act one: the app
// Before the reload the film is a photographed page (nish/chat.html through Blender's camera, see shots.js).
// These are the few of its frames that this file shows itself.
const RELOAD = T.approve;
export const PLATES = { thread: "cache/thread.png", ...Object.fromEntries([54, 166, 174].map((f) => [f, `cache/chat-30/${String(f).padStart(5, "0")}.png`])) };
const chatFrame = (t) => [54, 166, 174].reduce((a, b) => (Math.abs(b - t * 60) < Math.abs(a - t * 60) ? b : a));
/** Reload: the thread drops out for a breath and is dealt back in from the top, by the new NISH. */
function thread(ctx, t) {
  const im = A.plates?.thread; if (!im) return;
  const cuts = [0, 82, 136, 174, 206, 240, 271, 302, 333, 364, 395, 430, 505, 560], q = t - RELOAD - 0.03;
  for (let i = 0; i < cuts.length - 1; i++) {
    const y = cuts[i], h = cuts[i + 1] - y, out = clamp(q / 0.07), inn = ease("land", (q - 0.13 - i * 0.02) / 0.3), o = q < 0.13 + i * 0.02 ? 1 - out : inn;
    if (o <= 0) continue; ctx.save(); ctx.globalAlpha *= o; ctx.drawImage(im, 0, y * 2, 2880, h * 2, 0, y + (q > 0.13 ? (1 - inn) * 14 : 0), 1440, h); ctx.restore();
  }
}

function composer(ctx, t, c) {
  const live = t >= T.wave, g = R("gap", t - 0.04);
  const [x0, y0] = toScreen(c, COMPOSER.x, COMPOSER.y);
  const from = { x: x0, y: y0, w: COMPOSER.w * c.s, h: COMPOSER.h * c.s }, to = { x: 480, y: 928, w: 960, h: 78 };
  const b = Object.fromEntries(Object.keys(from).map((k) => [k, lerp(from[k], to[k], g)])), k = b.h / COMPOSER.h;
  const leave = 1 - R("studio.leave", t);
  parent(ctx, { x: 960, y: b.y + (1 - leave) * 26, ax: 960, ay: b.y, o: leave }, () => {
    composerBox(ctx, b.x, b.y, b.w, b.h);
    const px = (u) => b.x + u * k, cy = b.y + b.h / 2;
    ctx.fillStyle = ivory(0.065); ctx.beginPath(); ctx.arc(px(29), cy, 22 * k, 0, 7); ctx.fill();
    icon(ctx, "plus", px(29), cy, 21 * k, IVORY);

    if (t < 4.95) {
      const gone = ease("leave", (t - T.wave) / 0.18), base = cy + 5.7 * k, back = ease("land", (t - RELOAD - 0.3) / 0.35);
      ctx.save(); ctx.globalAlpha *= (1 - gone) * back; text(ctx, "Message Opus", px(63), base + (1 - back) * 9 * k - 10 * k * gone, 16 * k, { c: MUTED }); ctx.restore();
      ctx.save(); ctx.globalAlpha *= (1 - gone) * (((t + 8.1) * 1.05) % 1 < 0.55 ? 1 : 0); ctx.fillStyle = UI.CORAL; pill(ctx, px(62.7), cy - 10 * k, 1.7 * k, 20 * k); ctx.fill(); ctx.restore();
      const mic = 1 - clamp((R("btn.w", t) - 60) / 30);
      ctx.save(); ctx.globalAlpha *= mic * (1 - gone); icon(ctx, "mic", px(646), cy, 18 * k, MUTED); ctx.restore();
    }
    if (live) caption(ctx, t, px(66), px(COMPOSER.w - 60), cy, k);
    button(ctx, t, px(COMPOSER.w - 29), cy, k);
  });
}

function button(ctx, t, x, y, k) {
  const press = R("btn.press", t), w = R("btn.w", t) * k, h = 44 * k, iv = R("btn.ivory", t);
  const slice = R("btn.slice", t), live = t > T.wave;
  const left = x + 22 * k - w;
  parent(ctx, { x: live ? x : left + w / 2, y, ax: live ? x : left + w / 2, ay: y, s: press }, () => {
    if (slice > 0) { // the approval has been cut into the wave; the app's own quiet circle is under it
      ctx.fillStyle = "#383836"; ctx.beginPath(); ctx.arc(x, y, 22 * k, 0, 7); ctx.fill();
      const e = R("btn.end", t);
      if (e > 0) { ctx.save(); ctx.globalAlpha *= e; icon(ctx, "close", x, y, lerp(12, 19, e) * k, IVORY); ctx.restore(); }
      return;
    }
    const on = t >= T.type ? 1 : 0, c = UI.CORAL, m = (a, b) => Math.round(lerp(a, b, iv));
    ctx.fillStyle = !on ? "#383836" : `rgb(${m(232, 245)},${m(146, 243)},${m(124, 237)})`;
    pill(ctx, left, y - h / 2, w, h); ctx.fill();
    matte(ctx, () => pill(ctx, left, y - h / 2, w, h), () => {
      const a = R("btn.arrow", t), lb = R("btn.label", t);
      ctx.save(); ctx.globalAlpha *= 1 - a; ctx.translate(x, y - a * 26 * k); ctx.strokeStyle = on ? "#0b0a08" : MUTED; ctx.lineWidth = 1.8 * k; ctx.lineCap = ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(0, 5 * k); ctx.lineTo(0, -4 * k); ctx.moveTo(-4 * k, 0); ctx.lineTo(0, -4 * k); ctx.lineTo(4 * k, 0); ctx.stroke(); ctx.restore();
      if (lb > 0) { ctx.save(); ctx.globalAlpha *= lb > 1 ? 2 - lb : lb; text(ctx, "Reload", left + w / 2, y + 5.6 * k + (1 - lb) * 20 * k, 15.5 * k, { w: 600, c: "#0b0a08", align: "center" }); ctx.restore(); }
    });
  });
}
function waveMatte(ctx, t, c) { // the slices, still held inside the button's circle
  if (t < 3.5 || t >= T.wave) return;
  const [x, y] = toScreen(c, BTN.x, BTN.y), w = R("btn.w", t) * c.s, h = 44 * c.s;
  matte(ctx, () => pill(ctx, x + 22 * c.s - w, y - h / 2, w, h), () => { ctx.fillStyle = IVORY; for (let i = 0; i < N; i++) { const s = waveBar(i, t); pill(ctx, s.x - s.w / 2, s.y - s.l / 2, s.w, s.l, s.w * 0.5 * clamp(R("btn.slice", t))); ctx.fill(); } });
}

// ---------------------------------------------------------------- the words, inside the same composer
const LINES = { NISH_01_Hope: [5, 9], USER_02_Daniel: [3, 9, 15, 20, 24, 30, 34], NISH_03_Hope: [2, 8, 12] };
let phrases = null;
function lines() {
  if (phrases) return phrases;
  phrases = [];
  for (const v of VOICES) {
    const ws = A.words[v.id], cuts = LINES[v.id]; let from = 0;
    for (const to of cuts) {
      const w = ws.slice(from, to); if (!w.length) continue;
      phrases.push({ who: v.who, a: v.at + w[0][1], words: w.map(([s, a]) => [s.replace("Nish", "NISH"), v.at + a]) }); from = to;
    }
  }
  phrases.forEach((p, i) => { p.b = phrases[i + 1]?.a ?? 24.05; });
  return phrases;
}
function caption(ctx, t, x, right, cy, k) {
  const size = 25 * k;
  matte(ctx, () => { ctx.beginPath(); ctx.rect(x - 6, cy - 27 * k, right - x + 8, 54 * k); }, () => {
    for (const p of lines()) {
      if (t < p.a - 0.06 || t > p.b + 0.2) continue;
      const inn = ease("land", (t - p.a + 0.06) / 0.3), out = ease("leave", (t - p.b + 0.17) / 0.15);
      const y = cy + 8.8 * k + (1 - inn) * 24 * k - out * 26 * k;
      ctx.save(); ctx.globalAlpha *= inn * (1 - out);
      text(ctx, p.who, x, y, 15 * k, { c: MUTED, w: 500 });
      let X = x + 52 * k;
      for (const [w, at] of p.words) {
        const q = ease("land", (t - at + 0.05) / 0.2);
        ctx.save(); ctx.globalAlpha *= lerp(0.28, 1, q); text(ctx, w, X, y, size, { w: 500, track: -0.012 * size }); ctx.restore();
        ctx.font = UI.FONT(size, 500); ctx.letterSpacing = `${-0.012 * size}px`; X += ctx.measureText(w + " ").width; ctx.letterSpacing = "0px";
      }
      ctx.restore();
    }
    const quiet = ease("land", (t - 24.02) / 0.35); // the call is still open; it is just nobody's turn
    if (quiet > 0) { ctx.save(); ctx.globalAlpha *= quiet; text(ctx, "Listening", x, cy + 7 * k + (1 - quiet) * 20 * k, 20 * k, { c: MUTED }); ctx.restore(); }
  });
}

// ---------------------------------------------------------------- the studio
const SCENES = [["The ask", 0, 4.5, 2.9], ["Voice on", 4.5, 8.02, 5.04], ["Listening", 8.02, 20, 12.48], ["The turn", 20, 27.35, 21.36]];
const thumbs = new Map();
function still(at, w, h) {
  const key = `${at}/${w}`;
  if (!thumbs.has(key)) { const c = A.canvas(w, h), x = c.getContext("2d"); x.scale(w / W, h / H); paint(x, at, { nested: true }); thumbs.set(key, c); }
  return thumbs.get(key);
}
export const clock = (s) => { const ms = Math.round(s * 1000); return `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`; };

function studio(ctx, t, nested) {
  const head = R("head", t), sel = R("note.sel", t);
  const born = (at, d = 0.5) => ease("land", (t - at) / d);
  const S = strips(t), z = lerp(0.3, 1, R("gap", t)), local = (x, c) => c + (x - c) / z; // the strips deal the panels out
  // board
  parent(ctx, { o: born(22.0) }, () => text(ctx, "Scenes", 64, 146, 23, { w: 500, c: MUTED }));
  SCENES.forEach(([name, a, b, at], i) => {
    const y = 170 + i * 124.5, p = born(21.68 + i * 0.07, 0.62), on = head >= a && head < b && head > 0 ? 1 : 0;
    const edge = Math.min(476, local(S[2].x, C.x) - 8);
    matte(ctx, () => { ctx.beginPath(); ctx.rect(0, y - 12, Math.max(0, edge), 136); }, () => parent(ctx, { x: (1 - p) * 420, o: clamp(p * 3) }, () => {
      if (on) { ctx.fillStyle = ivory(0.09); pill(ctx, 52, y - 10, 416, 130, 14); ctx.fill(); }
      matte(ctx, () => pill(ctx, 64, y, 195.6, 110, 7), () => { ctx.fillStyle = "#131312"; ctx.fillRect(64, y, 196, 110); if (!nested) ctx.drawImage(still(at, 392, 220), 64, y, 195.6, 110); });
      ctx.lineWidth = 1; ctx.strokeStyle = ivory(on ? 0.5 : 0.14); pill(ctx, 64.5, y + 0.5, 194.6, 109, 7); ctx.stroke();
      text(ctx, name, 280, y + 50, 26, { w: 500 }); text(ctx, clock(a).slice(0, 5), 280, y + 84, 23, { c: MUTED, tnum: true });
    }));
  });
  // the frame under review: a slate until a note is opened, then the film itself at the playhead
  matte(ctx, () => pill(ctx, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 4), () => {
    ctx.fillStyle = "#151514"; ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
    if (head > 0.001 && !nested) {
      ctx.save(); ctx.translate(VIEW.x, VIEW.y); ctx.scale(VIEW.w / W, VIEW.h / H);
      paint(ctx, Math.min(head, 19.9), { nested: true }); ctx.restore();
    }
  });
  // transport
  parent(ctx, { y: (1 - born(22.0)) * 16, o: born(22.0) }, () => {
    text(ctx, clock(head), VIEW.x, 722, 34, { w: 600, tnum: true, track: 0 });
    text(ctx, `Frame ${Math.floor(head * 25 + 0.001)}`, VIEW.x + VIEW.w, 720, 24, { c: MUTED, align: "right" });
    icon(ctx, "back", 896, 710, 34, IVORY); icon(ctx, "fwd", 1024, 710, 34, IVORY);
    ctx.fillStyle = IVORY; ctx.beginPath(); ctx.moveTo(951, 698); ctx.lineTo(972, 710); ctx.lineTo(951, 722); ctx.closePath(); ctx.fill();
  });
  // timeline: one strip of the film, uncovered from the playhead's end
  const p = EASE.travel(clamp((t - 21.8) / 0.95));
  matte(ctx, () => { ctx.beginPath(); ctx.rect(LINE.x - 2, LINE.y - 34, (LINE.w + 4) * p, LINE.h + 60); }, () => {
    const n = 16, tw = LINE.w / n;
    for (const [, a, b] of SCENES) {
      const x = LINE.x + (a / 30) * LINE.w, w = ((b - a) / 30) * LINE.w - 4;
      matte(ctx, () => pill(ctx, x, LINE.y, w, LINE.h, 6), () => { ctx.fillStyle = "#151514"; ctx.fillRect(x, LINE.y, w, LINE.h); if (!nested) for (let i = 0; i < n; i++) ctx.drawImage(still(i * 1.875 + 0.9, 336, 189), LINE.x + i * tw, LINE.y, tw + 0.5, LINE.h); });
      ctx.lineWidth = 1; ctx.strokeStyle = ivory(0.13); pill(ctx, x + 0.5, LINE.y + 0.5, w - 1, LINE.h - 1, 6); ctx.stroke();
    }
    const ex = LINE.x + (27.35 / 30) * LINE.w; ctx.fillStyle = "#151514"; pill(ctx, ex, LINE.y, LINE.x + LINE.w - ex, LINE.h, 6); ctx.fill();
    for (const [i, n2] of NOTES.entries()) { const x = LINE.x + (n2.t / 30) * LINE.w, big = i === 1 ? sel : 0; ctx.fillStyle = ivory(lerp(0.5, 1, big)); ctx.beginPath(); ctx.arc(x, LINE.y - 24, lerp(4.5, 6.5, big), 0, 7); ctx.fill(); }
  });
  // notes
  parent(ctx, { o: born(22.1) }, () => text(ctx, "Notes", NOTE.x, 146, 23, { w: 500, c: MUTED }));
  NOTES.forEach((n, i) => {
    const q = born([21.95, 21.98, 22.1][i], 0.6), s = i === 1 ? sel : 0, flag = local(S[[5, 6, 3][i]].x, C.x) - (NOTE.x + 2.5) - s * 2;
    if (q <= 0) return;
    parent(ctx, { x: NOTE.x + flag, y: n.y + NOTE.h / 2, ax: NOTE.x, ay: n.y + NOTE.h / 2, s: i === 1 ? R("note.press", t) : 1, o: clamp(q * 1.4) * (i === 1 ? 1 : lerp(1, 0.55, sel)) }, () => {
      const w = Math.max(16, NOTE.w * q);
      ctx.beginPath(); ctx.roundRect(NOTE.x, n.y, w, NOTE.h, [0, 14, 14, 0]); ctx.clip();
      ctx.fillStyle = grey(lerp(0.045, 0.15, s)); ctx.fillRect(NOTE.x, n.y, w, NOTE.h); ctx.translate((1 - q) * -50, 0);
      text(ctx, clock(n.t), NOTE.x + 32, n.y + 54, 34, { w: 600, tnum: true });
      n.text.forEach((l, j) => text(ctx, l, NOTE.x + 32, n.y + 92 + j * 32, 25, { c: grey(lerp(0.6, 0.92, s)) }));
    });
  });
  // head line
  parent(ctx, { o: born(21.9) }, () => { text(ctx, "Studio", 64, 66, 26, { w: 600 }); text(ctx, "FREEDOM, cut 3", 162, 66, 22, { c: MUTED }); });
}

// ---------------------------------------------------------------- the word
function word(ctx, t) {
  const p0 = TRACKS["word.arms"][0].t;
  ctx.strokeStyle = IVORY; ctx.lineJoin = "miter"; ctx.lineCap = "butt"; ctx.miterLimit = 6;
  WORD.forEach((l, i) => l.arms.forEach((a, j) => {
    const p = ease("land", (t - p0 - i * 0.045 - j * 0.07) / 0.55);
    if (p <= 0) return;
    ctx.save(); ctx.translate(l.x, l.y);
    if (i === 6 || i === 1) { ctx.beginPath(); ctx.rect(-l.S / 2, -l.H / 2, l.w + 20, l.H); ctx.clip(); }
    ctx.lineWidth = l.S; line(ctx, trim(a, 0, p)); ctx.restore();
  }));
}

// ---------------------------------------------------------------- one frame
function paint(ctx, t, { nested = false, bare = false } = {}) {
  if (t < RELOAD) { const im = A.plates?.[chatFrame(t)]; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); if (im) ctx.drawImage(im, 0, 0, W, H); return; }
  ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
  const v = voice(t), c = cam(t), pool = R("pool", t) * (1 + 0.45 * v.env);
  const g = ctx.createRadialGradient(960, 330, 0, 960, 330, 980);
  g.addColorStop(0, ivory(0.075 * pool)); g.addColorStop(0.45, ivory(0.026 * pool)); g.addColorStop(1, ivory(0));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  const inStudio = t > TRACKS["studio.o"][0].t, leaving = R("studio.leave", t);
  const room = R("room", t); let dark = 0;
  if (room > 0.23 && t < 5) { // the light the page was photographed in, until the room steps back
    const q = clamp((room - 0.22) / 0.78), [px, py] = toScreen(c, 720, 400); ctx.save(); ctx.globalAlpha = q; ctx.save(); ctx.translate(px, py); ctx.scale(1320 * c.s, 900 * c.s);
    const l = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); l.addColorStop(0, ivory(0.085)); l.addColorStop(0.45, ivory(0.03)); l.addColorStop(1, ivory(0)); ctx.fillStyle = l; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill(); ctx.restore(); dark = q; ctx.restore();
  }
  if (room > 0.004 && t < 5.6) parent(ctx, { x: 960, y: 540, ax: c.x, ay: c.y, s: c.s, o: room }, () => thread(ctx, t));

  if (inStudio && leaving < 1) {
    const gp = R("gap", t), z = lerp(0.3, 1, gp) * lerp(1, 0.965, leaving), open = 150 * Math.exp(3.4 * gp);
    ctx.save();
    if (gp < 0.95) { // seen first through the core's opening, which the camera then passes
      poly(ctx, [[C.x - open, C.y - open * 0.8], [C.x, C.y - open * 1.35], [C.x + open, C.y - open * 0.8], [C.x + open, C.y + open * 0.8], [C.x, C.y + open * 1.35], [C.x - open, C.y + open * 0.8]]); ctx.clip();
    }
    parent(ctx, { x: C.x, y: C.y, ax: C.x, ay: C.y, s: z, o: R("studio.o", t) * (1 - leaving) }, () => studio(ctx, t, nested)); ctx.restore();
  }

  if (!bare) composer(ctx, t, c);
  if (t < T.wave) waveMatte(ctx, t, c); else paintStrips(ctx, t);

  // the mark: flat, whole, and the one thing that holds still
  if (t < TRACKS["mark.end"][0].t) {
    if (!(R("head", t) > 0.001)) { const [x, y] = toScreen(c, HERO.x, HERO.y); mark(ctx, x, y, HERO.h * c.s, ivory(ease("land", (t - 4.56) / 0.4))); }
  } else {
    const p = R("mark.end", t), sc = VIEW.w / W;
    mark(ctx, 960, lerp(VIEW.y + C.y * sc, MARK_END.y, p), lerp(84 * sc, MARK_END.h, p));
    word(ctx, t);
  }
  if (dark) { ctx.save(); ctx.translate(960, 540); ctx.scale(960 * Math.SQRT2, 540 * Math.SQRT2); const v2 = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); v2.addColorStop(0.52, "rgba(0,0,0,0)"); v2.addColorStop(1, `rgba(0,0,0,${0.5 * dark})`); ctx.fillStyle = v2; ctx.fillRect(-1, -1, 2, 2); ctx.restore(); }
  if (nested || bare) return;
  const po = R("ptr.o", t);
  if (po > 0) { ctx.save(); ctx.globalAlpha = po; if (t < 10) { const [x, y] = toScreen(c, R("ptr.x", t), R("ptr.y", t)); pointer(ctx, x, y, 1.7, R("btn.press", t)); } else pointer(ctx, R("ptr2.x", t), R("ptr2.y", t), 1.5, R("note.press", t)); ctx.restore(); }
  const held = 1 - clamp((t - RELOAD - 0.1) / 0.25); if (held > 0) { ctx.fillStyle = `rgba(8,8,8,${0.86 * held})`; pill(ctx, 1424, 37, 452, 43); ctx.fill(); }
  text(ctx, "FREEDOM CONCEPT · NOT SHIPPED", 1856, 66, 21, { w: 500, c: ivory(0.72), align: "right", track: 1 });
}
export const draw = (ctx, t) => paint(ctx, t);
export const plate = (ctx, t) => paint(ctx, t, { bare: true });

/** Points the renderer watches to decide how many sub-frames this moment's motion blur needs. */
export function probe(t) {
  const c = cam(t), a = [...toScreen(c, COMPOSER.x, COMPOSER.y), ...toScreen(c, BTN.x, BTN.y)];
  const early = t < 5.6 ? 1 : 0; a.push(...toScreen(c, 360, 392).map((v) => v * early));
  for (const s of strips(t)) for (const p of skeleton(s)) a.push(...p);
  const gp = t > 20.8 && t < 23.2 ? lerp(0.3, 1, R("gap", t)) : 1; a.push(C.x - 896 * gp, 0);
  if (t > 23) a.push(R("ptr2.x", t), R("ptr2.y", t)); else a.push(1300, 1010);
  if (t < 4.8) a.push(...toScreen(c, R("ptr.x", t), R("ptr.y", t))); else a.push(0, 0);
  a.push(R("btn.w", t) * c.s, 0);
  return a;
}
