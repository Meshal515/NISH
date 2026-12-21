// The seven strips. One material plays every part: the approval button's slices, the wave, the core
// around the mark, the studio's rules, brackets, playhead and note flags, and the stems of FREEDOM.
import { strip } from "../../kernel/shape.js";
export const C = { x: 960, y: 412 };
const at = (o) => strip({ ...o, x: C.x + (o.x ?? 0), y: C.y + (o.y ?? 0) });
const turned = (o) => ({ ...o, x: -(o.x ?? 0), y: -(o.y ?? 0), r: (o.r ?? 90) + 180 });

export const N = 7;
// order: 0 left bracket, 1 right bracket, 2 upper diagonal, 3 lower diagonal, 4 inner right, 5 inner left, 6 the loose one
export const WAVE = [9, 16, 12, 26, 19, 13, 7]; // bar heights in the icon, app units
export const SLOT = [0, 6, 2, 4, 5, 1, 3]; // which bar of the icon each strip is

const W = 46;
// Angles come from the mark: 33° diagonals, -31° shoulders, ends cut upright.
const bracket = { x: -262, r: 90, l: 300, w: W, l1: 168, b1: 59, l2: 132, b2: -57, c1: 121, c2: 114 };
const rest = [
  bracket, turned(bracket),
  { x: 104, y: -148, r: 33, l: 330, w: W, c1: 57, c2: 57 },
  { x: -104, y: 148, r: 213, l: 330, w: W, c1: 57, c2: 57 },
  { x: 172, y: 62, r: 90, l: 132, w: W * 0.72, c1: 57, c2: 57 },
  { x: -172, y: -62, r: 90, l: 132, w: W * 0.72, c1: 57, c2: 57 },
  { x: 6, y: 262, r: 33, l: 150, w: W * 0.6, c1: 57, c2: 57 },
];
// Listening: everything turns its tips toward the mark.
const listen = [
  { ...bracket, x: -226, l: 250, l1: 176, b1: 74, l2: 150, b2: -74 },
  turned({ ...bracket, x: -226, l: 250, l1: 176, b1: 74, l2: 150, b2: -74 }),
  { x: 88, y: -124, r: 45, l: 268, w: W, c1: 45, c2: 57 },
  { x: -88, y: 124, r: 225, l: 268, w: W, c1: 45, c2: 57 },
  { x: 140, y: 40, r: 70, l: 112, w: W * 0.72, c1: 70, c2: 70 },
  { x: -140, y: -40, r: 70, l: 112, w: W * 0.72, c1: 70, c2: 70 },
  { x: 2, y: 208, r: 90, l: 118, w: W * 0.6, c1: 57, c2: 57 },
];
// "a scene board": the core squares up into cells, the mark in the middle one.
const board = [
  { x: -300, r: 90, l: 380, w: 30, l1: 70, b1: 90, l2: 70, b2: -90 }, turned({ x: -300, r: 90, l: 380, w: 30, l1: 70, b1: 90, l2: 70, b2: -90 }),
  { y: -104, r: 0, l: 470, w: 22 }, { y: 104, r: 180, l: 470, w: 22 },
  { x: 118, r: 90, l: 372, w: 22 }, { x: -118, r: 90, l: 372, w: 22 }, { y: 206, r: 90, l: 60, w: 22 },
];
// "frame by frame": upright slats, stepping sideways once per word.
const frames = [
  { x: -330, r: 90, l: 300, w: 30 }, { x: 330, r: 270, l: 300, w: 30 },
  { x: -258, r: 90, l: 300, w: 30 }, { x: 258, r: 270, l: 300, w: 30 },
  { x: 186, r: 90, l: 300, w: 30 }, { x: -186, r: 90, l: 300, w: 30 }, { x: -114, r: 90, l: 300, w: 30 },
];
// "every note opens the shot": the loose strip points in; the rest make room.
const note = [
  { ...bracket, x: -300, l: 330, l1: 120, b1: 74, l2: 110, b2: -74 }, turned({ ...bracket, x: -300, l: 330, l1: 120, b1: 74, l2: 110, b2: -74 }),
  { x: 138, y: -186, r: 33, l: 250, w: W * 0.8, c1: 57, c2: 57 }, { x: -168, y: 190, r: 213, l: 230, w: W * 0.8, c1: 57, c2: 57 },
  { x: 214, y: 70, r: 90, l: 110, w: W * 0.6, c1: 57, c2: 57 }, { x: -214, y: -70, r: 90, l: 110, w: W * 0.6, c1: 57, c2: 57 },
  { x: 0, y: 176, r: 90, l: 150, w: W * 0.8, c1: 57, c2: 90 },
];
const grip = rest.map((s, i) => ({ ...listen[i], x: (listen[i].x ?? 0) * 0.86, y: (listen[i].y ?? 0) * 0.84, w: W * (i > 3 ? 0.66 : 0.92) }));
export const POSES = Object.fromEntries(Object.entries({ rest, listen, board, frames, note, grip }).map(([k, v]) => [k, v.map(at)]));

export const VIEW = { x: 530, y: 170, w: 860, h: 483.75 }; // its middle is C, so the mark never moves
export const LINE = { x: 64, y: 786, w: 1792, h: 64, dur: 30 };
export const NOTES = [
  { t: 5.04, text: ["Let the wave open", "one beat longer."], y: 170 },
  { t: 12.48, text: ["Lean in here,", "right on “NISH”."], y: 336 },
  { t: 21.0, text: ["Hold the mark still", "while we go through."], y: 502 },
];
export const NOTE = { x: 1464, w: 392, h: 150 };
const flag = (n) => strip({ x: NOTE.x + 2.5, y: NOTES[n].y + NOTE.h / 2, l: NOTE.h, w: 5 });
const corner = { l: 190, w: 5, l1: 250, b1: 90 };
export const STUDIO = [
  strip({ x: VIEW.x - 14, y: VIEW.y - 14 + 95, r: 90, ...corner }),
  strip({ x: VIEW.x + VIEW.w + 14, y: VIEW.y + VIEW.h + 14 - 95, r: 270, ...corner }),
  strip({ x: 486, y: C.y, r: 90, l: VIEW.h, w: 3 }),
  { ...flag(2), r: 270 },
  strip({ x: LINE.x, y: LINE.y + LINE.h / 2, l: LINE.h + 36, w: 5 }),
  flag(0), flag(1),
];

// FREEDOM in the grammar of NISH's own wordmark: 25 units thick on 152 tall, square corners.
const K = 1.2, S = 30, H = 182, g = 32, t = (H - S) / 2;
const F = [[[0, -t], [88 * K - S / 2, -t]], [[0, 0], [72 * K - S / 2, 0]]];
const E = [[[0, -t], [88 * K - S / 2, -t]], [[0, 0], [76 * K - S / 2, 0]], [[0, t], [88 * K - S / 2, t]]];
const w = 96 * K - S;
const LETTERS = [
  { w: 86, arms: F },
  { w: 96, arms: [[[0, -t], [w, -t], [w, 4 * K], [0, 4 * K]], [[w * 0.42, 4 * K], [w + 2 * K, H / 2 + 14 * K]]] },
  { w: 88, arms: E }, { w: 88, arms: E },
  { w: 98, arms: [[[0, -t], [w - 20 * K, -t], [w, -t + 24 * K], [w, t - 24 * K], [w - 20 * K, t], [0, t]]] },
  { w: 96, arms: [[[0, -t], [w, -t], [w, t], [0, t]]] },
  { w: 128, arms: [[[0, -H / 2 - 6 * K], [(128 * K - S) / 2, 30 * K], [128 * K - S, -H / 2 - 6 * K]], [[128 * K - S, -H / 2], [128 * K - S, H / 2]]] },
];
const total = LETTERS.reduce((a, l) => a + l.w * K, 0) + g * 6;
let pen = 960 - total / 2;
export const WORD = LETTERS.map((l) => { const o = { x: Math.round(pen) + S / 2, y: 641, arms: l.arms, S, H, w: l.w * K }; pen += l.w * K + g; return o; });
export const STEM_OF = [1, 5, 0, 6, 2, 3, 4]; // strip -> letter, chosen so paths don't cross
export const STEMS = STEM_OF.map((n, i) => strip({ x: WORD[n].x, y: WORD[n].y, r: STUDIO[i].r, l: H, w: S }));
export const MARK_END = { x: 960, y: 380, h: 190 };

/** FREEDOM as flat four-cornered pieces that tile its strokes exactly, so that screens can become them. */
export function pieces(longest = 76) {
  const out = [], h = S / 2, add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k], unit = (a, b) => { const m = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / m, (b[1] - a[1]) / m]; };
  // one stroke: `lo`/`hi` cut its ends level (the letters' feet and shoulders), corners are mitred
  const stroke = (pts, lo, hi) => {
    const edge = pts.map((p, i) => {
      const d = i < pts.length - 1 ? unit(p, pts[i + 1]) : unit(pts[i - 1], p), n = [-d[1], d[0]], level = i === 0 ? lo : i === pts.length - 1 ? hi : null;
      if (level != null) return [1, -1].map((s) => { const q = add(p, mul(n, h * s)), k = (level - q[1]) / d[1]; return add(q, mul(d, k)); });
      if (i === 0 || i === pts.length - 1) return [add(p, mul(n, h)), add(p, mul(n, -h))];
      const e = unit(pts[i - 1], p), m = [-(e[1] + d[1]), e[0] + d[0]], l = Math.hypot(...m), v = mul(m, 1 / l), k = h / (v[0] * n[0] + v[1] * n[1]); return [add(p, mul(v, k)), add(p, mul(v, -k))];
    });
    for (let i = 0; i < edge.length - 1; i++) { const [A, B] = [edge[i], edge[i + 1]], len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), n = Math.max(1, Math.round(len / longest)), at = (k, s) => add(mul(A[s], 1 - k / n), mul(B[s], k / n)); for (let k = 0; k < n; k++) out.push([at(k, 1), at(k + 1, 1), at(k + 1, 0), at(k, 0)]); }
  };
  WORD.forEach((l, i) => { const at = (p) => [l.x + p[0], l.y + p[1]], foot = l.y + H / 2, top = l.y - H / 2; stroke([[l.x, top], [l.x, foot]]); l.arms.forEach((a, j) => stroke(a.map(at), i === 6 && j === 0 ? top : null, i === 6 && j === 0 ? top : i === 1 && j === 1 ? foot : null)); });
  return out;
}
