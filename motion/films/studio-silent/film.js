// The typed script: no voice at all. The studio is the request, and Opus says its plan in the composer.
import { make } from "../studio/scene.js";
const T0 = 0.35, T1 = 3.0, K = 3.45, say = (a, s, gap = 0.11) => ({ a, who: "Opus", words: s.split(" ").map((w, i) => [w, a + i * gap]) });
export const AT = { click: K, turn: K + 0.95, open: K + 1.75, scenes: K + 2.65, frames: K + 3.85, notes: K + 5.1, second: K + 6.35, back: K + 7.75, steps: [K + 8.5, K + 9.4, K + 10.35, K + 11.1, K + 11.8], done: K + 11.85, pill: K + 12.05, reload: K + 13.2, live: K + 13.22, grab: K + 13.8, drop: K + 14.5, pick: K + 16.05 };
const cues = { scene: AT.scenes + 0.38, note: AT.notes + 0.2, opens: AT.notes + 0.75, exact: AT.second + 0.42 };
export const { W, H, FPS, SHUTTER, DUR, PLATES, load, draw, probe } = make({
  dur: K + 19.5, at: AT, cues, ticks: [0.2, 0.42, 0.62, 0.86].map((d) => AT.frames + d), typed: [T0, T1],
  lines: [{ a: 0, first: 1, type: [T0, T1], text: "Add a studio to review my videos, note by note." }, { a: K + 0.45, quiet: "Thinking" }, say(AT.scenes + 0.3, "Your scenes on the left."), say(AT.frames + 0.45, "Every frame underneath."), say(AT.notes + 0.4, "Click a note, it opens the shot"), say(AT.second + 0.25, "at its exact second.")],
  start: { x: 210, y: 479, w: 1500, h: 122 },
  hand: (button, S, cam, note) => [{ p: [1760, 900] }, { t: T1 - 0.35, d: 0.7, p: [1664, 556] }, { t: AT.done, d: 0.01, p: [1700, 1120] }, { t: AT.reload - 0.8, d: 0.7, p: [1352, 988] }, { t: AT.grab - 0.35, d: 0.01, p: [1990, 700] }, { t: AT.grab - 0.3, d: 0.9, p: [900, 470] }, { t: AT.pick - 0.8, d: 0.7, p: (t) => S(cam(t), note(1).x + 190, note(1).y + 120) }],
  seen: [[T1 - 0.4, K + 0.45], [AT.reload - 0.85, AT.reload + 0.45], [AT.grab - 0.3, AT.drop + 0.3], [AT.pick - 0.8, AT.pick + 0.9]],
});
