// The film that comes back: only the moments worth a cut, from a longer take, in two breaths: up to the white one where the swords meet, which holds, and then the rest. Frames live in cache/clips/hf, never in the repository.
//   mkdir -p cache/clips/hf && ffmpeg -i take.mp4 -q:v 2 -start_number 0 cache/clips/hf/%04d.jpg
// from, to: seconds in the take. d: seconds on screen. hit: how hard the cut lands. key: the frame that stands for it.
export const CUTS = [
  { from: 0.96, to: 1.7, d: 0.85, hit: 0.1, key: 26 }, { from: 3.05, to: 3.95, d: 0.75, hit: 0.05, key: 92 }, { from: 6.02, to: 6.7, d: 0.62, hit: 0.09, key: 152 }, { from: 7.1, to: 7.38, d: 0.28, hit: 0.14, key: 175 },
  { from: 8.2, to: 8.7, d: 0.5, hit: 0.06, key: 199 }, { from: 9.7, to: 10.5, d: 0.75, hit: 0.05, key: 247 }, { from: 10.6, to: 11.0, d: 0.66, hold: 0.32, hit: 0.2, key: 258 },
  { from: 11.2, to: 11.95, d: 0.62, hit: 0.16, key: 280 }, { from: 14.46, to: 14.85, d: 0.34, hit: 0.12, key: 351 }, { from: 19.1, to: 19.45, d: 0.34, hit: 0.12, key: 464 }, { from: 23.9, to: 24.24, d: 0.34, hit: 0.1, key: 579 }, { from: 28.1, to: 28.75, d: 0.95, hit: 0.1, key: 679 },
];
export const EXTRA = [175, 199, 392, 419, 513, 607]; // more of the same film, for the shots that fly past
let sum = 0; for (const c of CUTS) { c.at = sum; sum += c.d; } export const LENGTH = sum, IMPACT = CUTS.find((c) => c.hold);
const n = (i) => `cache/clips/hf/${String(i).padStart(4, "0")}.jpg`, used = new Set([...CUTS.map((c) => c.key), ...EXTRA.flatMap((k) => [0, 1, 2, 3, 4, 5].map((i) => k + i))]), span = (c) => [Math.ceil(c.from * 24), Math.floor(c.to * 24)];
for (const c of CUTS) for (let i = span(c)[0]; i <= span(c)[1]; i++) used.add(i);
export const FRAMES = Object.fromEntries([...used].map((i) => [`hf${i}`, n(i)]));
/** Which frame at u seconds into the film, and which cut it belongs to. A cut with `hold` plays, then stands still for that long. */
export function frameAt(u) { const c = CUTS.findLast((x) => u >= x.at) ?? CUTS[0], [a, b] = span(c), p = Math.max(0, u - c.at) / (c.d - (c.hold ?? 0)); return { cut: c, frame: Math.min(b, a + Math.floor(p * (b - a + 1))), since: Math.max(0, u - c.at) }; }
