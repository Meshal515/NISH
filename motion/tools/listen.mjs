// Reads a recording and writes what motion needs from it: loudness, 7 speech bands, voice/pause, syllable
// starts. 100 readings a second. node tools/listen.mjs <in.wav> <out.json>
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const [, , src, out] = process.argv, SR = 16000, HOP = 160, N = 512;
const buf = execFileSync("ffmpeg", ["-v", "error", "-i", src, "-ac", "1", "-ar", SR, "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
const x = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
const EDGES = [90, 220, 420, 750, 1250, 2100, 3600, 7000];
const frames = Math.floor(x.length / HOP), rms = [], bands = EDGES.slice(1).map(() => []);
for (let f = 0; f < frames; f++) {
  const w = new Float64Array(N); let e = 0;
  for (let i = 0; i < N; i++) { const v = x[f * HOP - N / 2 + i] ?? 0; w[i] = v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); e += w[i] ** 2; }
  rms.push(Math.sqrt(e / N));
  const p = power(w);
  EDGES.slice(1).forEach((hi, b) => { let s = 0; for (let k = Math.ceil((EDGES[b] * N) / SR); k < (hi * N) / SR; k++) s += p[k]; bands[b].push(Math.sqrt(s)); });
}
function power(w) { // radix-2 FFT
  const re = Float64Array.from(w), im = new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) [re[i], re[j]] = [re[j], re[i]]; }
  for (let L = 2; L <= N; L <<= 1) for (let i = 0; i < N; i += L) for (let k = 0; k < L / 2; k++) {
    const a = (-2 * Math.PI * k) / L, c = Math.cos(a), s = Math.sin(a), q = i + k + L / 2, r = re[q] * c - im[q] * s, m = re[q] * s + im[q] * c;
    re[q] = re[i + k] - r; im[q] = im[i + k] - m; re[i + k] += r; im[i + k] += m;
  }
  return re.map((v, i) => v * v + im[i] ** 2);
}
// Fast up, slow down, like a needle with weight.
const needle = (a, up, down) => { let y = 0; return a.map((v) => (y += (v - y) * (1 - Math.exp(-0.01 / (v > y ? up : down))))); };
const norm = (a, q = 0.97) => { const m = [...a].sort((p, r) => p - r)[Math.floor(a.length * q)] || 1; return a.map((v) => Math.min(1.15, v / m)); };
const env = needle(norm(rms), 0.018, 0.09), raw = norm(rms);
const voice = raw.map((v, i) => Math.max(...raw.slice(Math.max(0, i - 7), i + 8)) > 0.045 ? 1 : 0);
const on = [];
for (let i = 3; i < frames - 3; i++) { const d = env[i + 2] - env[i - 3]; if (d > 0.13 && (!on.length || i - on.at(-1) > 11)) on.push(i); }
const r3 = (a) => a.map((v) => Math.round(v * 1000) / 1000);
writeFileSync(out, JSON.stringify({ rate: 100, dur: x.length / SR, env: r3(env), bands: bands.map((b) => r3(needle(norm(b), 0.014, 0.11))), voice, onsets: on.map((i) => i / 100) }));
console.log(out, frames / 100 + "s", on.length, "syllable starts,", (100 * voice.reduce((a, b) => a + b, 0) / frames).toFixed(0) + "% voiced");
