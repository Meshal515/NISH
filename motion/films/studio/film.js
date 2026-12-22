import { readFileSync } from "node:fs";
import { make } from "./scene.js"; import { AT, CUES, DUR as D, TICKS, VOICES } from "./score.js";
const words = JSON.parse(readFileSync(new URL("../freedom/audio/words.json", import.meta.url), "utf8")), CUT = { NISH_01_Hope: [5, 9], USER_02_Daniel: [3, 9, 15, 20, 24, 30, 34], NISH_03_Hope: [2] };
const lines = VOICES.flatMap((v) => { let from = 0; return CUT[v.id].map((to) => { const w = words[v.id].slice(from, to); from = to; return { a: v.at + w[0][1], who: v.who, words: w.map(([s, a]) => [s.replace("Nish", "NISH"), v.at + a]) }; }); });
const v3 = VOICES[2], tail = words.NISH_03_Hope.slice(2); lines.push({ a: v3.at + tail[0][1] - 0.02, who: "Opus", words: tail.map(([s, a]) => [s, v3.at + a]), long: 1 });
// The camera is one path from the first frame to the last. While they talk it only comes closer, once, and slowly. Then the screen opens,
// everything rushes out of the mark, and it goes with the line round the studio. It rests where the story does: the screen, the drawing, the click.
const X = 960, path = [[0, X, 455, 1.02, 0], [AT.click, X, 455, 1.025, 0], [2.4, X, 452, 1.14, 0], [5, X, 448, 1.24, 0], [7.8, X, 436, 1.42, 0], [9.75, X, 412, 1.8, 0], [10.4, X, 470, 1.02, 0], [10.7, 800, 430, 0.94, -1.4], [11.35, 610, 420, 1.06, -0.4], [11.95, 470, 440, 1.42, 0], [12.4, 490, 600, 1.5, 0], [13.35, 1400, 680, 1.52, 0], [14.3, 1540, 440, 1.5, 0], [15.05, 1400, 440, 1.4, 0], [15.95, 1010, 560, 1.18, 0], [17.05, X, 540, 1, 0],
  [18.4, 620, 480, 1.28, 0], [20.5, 1320, 480, 1.3, 0], [21.5, X, 540, 1, 0], [22.4, X, 540, 1.005, 0], [24.3, 990, 545, 1.05, 0], [25.15, 1230, 575, 1.34, 0], [25.35, 1232, 575, 1.345, 0], [26.5, X, 540, 1, 0], [27.9, X, 540, 1.035, 0]];
const pen = [11.12, 11.42, 12.32, 13.3, 14.55, 14.95, 15.9]; // leaves the mark, scenes, frames, notes, back, the shot, the second
const rush = { at: 10.36, shut: 11.08, end: 11.42 }, film = ["duel86-0", "hf280-0", "street-0", "duel206-0", "hf26-0", "desert-low-0", "hf607-0", "duel10-0", "snow-0", "hf351-0", "ring-0", "hf579-0", "duel230-0", "hf152-0", "desert-crash-0", "hf679-0"];
const scene = make({
  dur: D, wave: 1, at: AT, cues: CUES, ticks: TICKS, voices: VOICES, lines: [{ a: 0, first: 1, quiet: "Message Opus" }, ...lines], path, pen, rush, film, start: { x: 107, y: 508, w: 1678, h: 131 },
  hand: (button, S, cam, note) => [{ p: [1668, 590] }, { t: 0.3, d: 0.5, p: [1728, 590] }, { t: AT.done, d: 0.01, p: [1700, 1120] }, { t: AT.reload - 0.8, d: 0.7, p: [1352, 988] }, { t: AT.grab - 0.35, d: 0.01, p: [1990, 700] }, { t: AT.grab - 0.3, d: 0.9, p: [900, 470] }, { t: AT.pick - 0.8, d: 0.7, p: (t) => S(cam(t), note(1).x + 190, note(1).y + 120) }],
  seen: [[0, AT.click + 0.45], [AT.reload - 0.85, AT.reload + 0.45], [AT.grab - 0.3, AT.drop + 0.3], [AT.pick - 0.8, AT.pick + 0.9]],
});
export const { W, H, FPS, SHUTTER, DUR, load, draw, probe } = scene, PLATES = { ...scene.PLATES, ...Object.fromEntries(film.map((k) => [k, `cache/all/${k}.jpg`])) };
