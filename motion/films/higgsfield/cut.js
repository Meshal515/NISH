// The film that comes back: only the moments worth a cut, from a longer take. Frames live in cache/clips/hf, never in the repository.
//   mkdir -p cache/clips/hf && ffmpeg -i take.mp4 -q:v 2 -start_number 0 cache/clips/hf/%04d.jpg
// from, to: seconds in the take. d: seconds on screen. hit: how hard the cut lands. key: the frame that stands for it.
export const CUTS = [
  { from: 0.96, to: 1.7, d: 0.85, hit: 0.1, key: 26 }, { from: 3.05, to: 3.95, d: 0.75, hit: 0.05, key: 92 }, { from: 6.02, to: 6.7, d: 0.62, hit: 0.09, key: 152 }, { from: 7.1, to: 7.38, d: 0.28, hit: 0.14, key: 175 },
  { from: 8.2, to: 8.7, d: 0.5, hit: 0.06, key: 199 }, { from: 9.7, to: 10.5, d: 0.75, hit: 0.05, key: 247 }, { from: 10.6, to: 11.0, d: 0.36, hit: 0.2, key: 258 }, { from: 11.2, to: 12.0, d: 0.8, hit: 0.16, key: 280 },
  { from: 14.46, to: 14.85, d: 0.4, hit: 0.12, key: 351 }, { from: 16.2, to: 16.55, d: 0.36, hit: 0.14, key: 392 }, { from: 17.2, to: 17.55, d: 0.36, hit: 0.07, key: 419 }, { from: 19.1, to: 19.48, d: 0.4, hit: 0.13, key: 464 },
  { from: 21.2, to: 21.7, d: 0.52, hit: 0.09, key: 513 }, { from: 23.9, to: 24.24, d: 0.36, hit: 0.1, key: 579 }, { from: 25.1, to: 25.6, d: 0.46, hit: 0.2, key: 607 }, { from: 28.1, to: 28.7, d: 1.05, hit: 0.1, key: 679 },
];
let sum = 0; for (const c of CUTS) { c.at = sum; sum += c.d; } export const LENGTH = sum;
const END = [706, 775], n = (i) => `cache/clips/hf/${String(i).padStart(4, "0")}.jpg`, used = new Set(CUTS.map((c) => c.key));
for (const c of CUTS) for (let i = Math.floor(c.from * 24); i <= Math.ceil(c.to * 24); i++) used.add(i); for (let i = END[0]; i <= END[1]; i++) used.add(i);
export const FRAMES = Object.fromEntries([...used].map((i) => [`hf${i}`, n(i)]));
/** Which frame at u seconds into the film, and which cut it belongs to. After the last cut the ruin stays, in the rain. */
export function frameAt(u) { if (u >= LENGTH) return { cut: null, frame: Math.min(END[1], END[0] + Math.floor((u - LENGTH) * 20)), since: u - LENGTH }; const c = CUTS.findLast((x) => u >= x.at) ?? CUTS[0], p = Math.max(0, u - c.at) / c.d, a = Math.ceil(c.from * 24), b = Math.floor(c.to * 24); return { cut: c, frame: Math.min(b, a + Math.floor(p * (b - a + 1))), since: u - c.at }; }
