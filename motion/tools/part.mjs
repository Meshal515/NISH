// node tools/part.mjs <recording> <second>: one recording as two, parted inside a silence. Nothing is sped up, trimmed or changed: the breath
// between two sentences becomes as long as the picture needs. Writes <recording>_a and _b, sound and analysis, next to the original.
import { execFileSync } from "node:child_process"; import { readFileSync, writeFileSync } from "node:fs"; import { ROOT } from "./host.mjs";
const [, , id, at] = process.argv, cut = +at, dir = `${ROOT}/films/freedom/audio/`, d = JSON.parse(readFileSync(`${dir}${id}.json`, "utf8")), k = Math.round(cut * d.rate);
for (const [s, a, b] of [["a", 0, k], ["b", k, d.env.length]]) { execFileSync("ffmpeg", ["-v", "error", "-y", "-i", `${dir}${id}.wav`, "-af", s === "a" ? `atrim=0:${cut}` : `atrim=${cut},asetpts=PTS-STARTPTS`, "-c:a", "pcm_s24le", `${dir}${id}_${s}.wav`]); writeFileSync(`${dir}${id}_${s}.json`, JSON.stringify({ rate: d.rate, dur: (b - a) / d.rate, env: d.env.slice(a, b), bands: d.bands.map((v) => v.slice(a, b)), voice: d.voice.slice(a, b), onsets: d.onsets.filter((t) => (s === "a" ? t < cut : t >= cut)).map((t) => +(t - a / d.rate).toFixed(3)) })); }
console.log(id, "parted at", cut);
