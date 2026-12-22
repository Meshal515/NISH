import { readFileSync } from "node:fs";
import { make } from "./scene.js"; import { AT, CUES, DUR as D, TICKS, VOICES } from "./score.js";
const words = JSON.parse(readFileSync(new URL("../freedom/audio/words.json", import.meta.url), "utf8")), CUT = { NISH_01_Hope: [5, 9], USER_02_Daniel: [3, 9, 15, 20, 24, 30, 34], NISH_03_Hope_a: [2], NISH_03_Hope_b: [6, 10] };
words.NISH_03_Hope_a = words.NISH_03_Hope.slice(0, 2); words.NISH_03_Hope_b = words.NISH_03_Hope.slice(2).map(([w, a, b]) => [w, a - 0.78, b - 0.78]);
const lines = VOICES.flatMap((v) => { let from = 0; return CUT[v.id].map((to) => { const w = words[v.id].slice(from, to); from = to; return { a: v.at + w[0][1], who: v.who, words: w.map(([s, a]) => [s.replace("Nish", "NISH"), v.at + a]) }; }); });
// Until the screen opens the words are the picture, so the composer only says who has the line. After that they move down into it.
const said = (id, a, b) => { const v = VOICES.find((q) => q.id === id); return words[id].slice(a, b).map(([s, p, q]) => [s.replace("Nish", "NISH"), v.at + p, v.at + q]); }, u0 = VOICES[1].at, later = lines.filter((l) => l.a > AT.open);
const speech = [{ out: 1, words: said("NISH_01_Hope", 0, 9), gone: u0 - 0.42 }, { words: said("USER_02_Daniel", 0, 3), gone: u0 + 1.66 }, { words: said("USER_02_Daniel", 3, 9), gone: u0 + 3.84 }, { words: said("USER_02_Daniel", 9, 15), gone: AT.open - 0.02 }];
// The camera is one path from the first frame to the last. It goes to the side of whoever is speaking, once each, and is pulled back to the
// mark by the last sentence. Then it goes with the line round the studio. When the drawing turns over, and when the spark lights the room,
// it keeps still: something else moves.
const X = 960, path = [[0, X, 455, 1.02, 0], [AT.click, X, 455, 1.025, 0], [1.9, X - 190, 450, 1.12, 0], [3, X - 500, 448, 1.03, 0], [4.05, X - 540, 448, 1.05, 0], [5.05, X + 440, 448, 1.06, 0], [6.2, X + 420, 446, 1.16, 0], [7.25, X + 545, 450, 1, 0], [8.55, X + 585, 447, 1.07, 0], [9.75, X + 610, 448, 0.985, 0], [10.24, X + 575, 447, 1.0, 0], [AT.open + 0.02, X, 440, 1.46, 0], [11.12, X - 20, 505, 1.03, 0], [11.95, 470, 430, 1.42, 0], [12.4, 490, 600, 1.5, 0], [13.35, 1400, 680, 1.52, 0], [14.3, 1540, 440, 1.5, 0], [15.05, 1400, 440, 1.4, 0], [15.95, 1010, 560, 1.18, 0], [17.05, X, 540, 1, 0], [20.1, X, 540, 1.035, 0], [20.3, X, 540, 1.03, 0], [23.0, X, 540, 1.0, 0], [23.6, X, 540, 1.0, 0], [25.75, X, 530, 1.055, 0]];
const pen = [11.12, 11.44, 12.36, 13.3, 14.55, 14.95, 15.9]; // leaves the mark, scenes, frames, notes, back, the shot, the second
const turn = [17.32, 18.5, 18.95]; // the first part turns, the last part turns, everything passes
const scene = make({
  dur: D, wave: 1, at: AT, cues: CUES, ticks: TICKS, voices: VOICES, lines: [{ a: 0, first: 1, quiet: "Message Opus" }, { a: VOICES[0].at - 0.1, quiet: "Opus is talking" }, { a: u0 - 0.3, quiet: "Opus is listening" }, ...later, { a: 24.86, quiet: "Message Opus" }], speech, path, pen, turn, hints: [21.28, 21.52, 21.76], start: { x: 107, y: 508, w: 1678, h: 131 },
  hand: (button, S, cam, note) => [{ p: [1668, 590] }, { t: 0.3, d: 0.5, p: [1728, 590] }, { t: AT.done, d: 0.01, p: [1700, 1120] }, { t: AT.reload - 0.8, d: 0.7, p: [1352, 988] }, { t: AT.grab - 0.35, d: 0.01, p: [1990, 700] }, { t: AT.grab - 0.3, d: 0.9, p: [900, 470] }, { t: AT.pick - 0.8, d: 0.7, p: (t) => S(cam(t), note(1).x + 190, note(1).y + 120) }],
  seen: [[0, AT.click + 0.45], [AT.reload - 0.85, AT.reload + 0.45], [AT.grab - 0.3, AT.drop + 0.3], [AT.pick - 0.8, AT.pick + 0.9]],
});
export const { W, H, FPS, SHUTTER, DUR, load, draw, probe, cam } = scene, PLATES = scene.PLATES;
