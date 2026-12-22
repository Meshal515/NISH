import { readFileSync } from "node:fs";
import { make } from "./scene.js"; import { AT, CUES, DUR as D, TICKS, VOICES } from "./score.js";
const words = JSON.parse(readFileSync(new URL("../freedom/audio/words.json", import.meta.url), "utf8")), CUT = { NISH_01_Hope: [5, 9], USER_02_Daniel: [3, 9, 15, 20, 24, 30, 34], NISH_03_Hope: [2] };
const lines = VOICES.flatMap((v) => { let from = 0; return CUT[v.id].map((to) => { const w = words[v.id].slice(from, to); from = to; return { a: v.at + w[0][1], who: v.who, words: w.map(([s, a]) => [s.replace("Nish", "NISH"), v.at + a]) }; }); });
const v3 = VOICES[2], tail = words.NISH_03_Hope.slice(2); lines.push({ a: v3.at + tail[0][1] - 0.02, who: "Opus", words: tail.map(([s, a]) => [s, v3.at + a]), long: 1 });
export const { W, H, FPS, SHUTTER, DUR, PLATES, load, draw, probe } = make({
  dur: D, wave: 1, at: AT, cues: CUES, ticks: TICKS, voices: VOICES, lean: VOICES[1].at + 1.9, beats: [{ t: VOICES[0].at + 1.95, d: 0.75, x: 960, y: 470, s: 1.42, roll: 1.8 }, { t: VOICES[1].at - 0.12, d: 0.8, x: 960, y: 450, s: 1.12, roll: -2.4 }], lines: [{ a: 0, first: 1, quiet: "Message Opus" }, ...lines], start: { x: 210, y: 479, w: 1500, h: 122 },
  hand: (button, S, cam, note) => [{ p: [1800, 930] }, { t: 0.05, d: 0.75, p: [1664, 556] }, { t: AT.done, d: 0.01, p: [1700, 1120] }, { t: AT.reload - 0.8, d: 0.7, p: [1352, 988] }, { t: AT.grab - 0.35, d: 0.01, p: [1990, 700] }, { t: AT.grab - 0.3, d: 0.9, p: [900, 470] }, { t: AT.pick - 0.8, d: 0.7, p: (t) => S(cam(t), note(1).x + 190, note(1).y + 120) }],
  seen: [[0, AT.click + 0.45], [AT.reload - 0.85, AT.reload + 0.45], [AT.grab - 0.3, AT.drop + 0.3], [AT.pick - 0.8, AT.pick + 0.9]],
});
