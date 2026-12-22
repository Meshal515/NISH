// The typed script: no voice at all. The studio is the request, and Opus says its plan in the composer.
import { make } from "../studio/scene.js";
const T0 = 0.35, T1 = 3.0, K = 3.45, say = (a, s, gap = 0.11) => ({ a, who: "Opus", words: s.split(" ").map((w, i) => [w, a + i * gap]) });
export const AT = { click: K, open: K + 1.75, scenes: K + 3.0, frames: K + 4.35, notes: K + 5.75, second: K + 7.15, back: K + 8.75, steps: [K + 9.5, K + 10.4, K + 11.4, K + 12.15, K + 12.95], done: K + 13.0, pill: K + 13.25, reload: K + 14.55, live: K + 14.58, grab: K + 15.5, drop: K + 16.4, pick: K + 18.5 };
const cues = { scene: AT.scenes + 0.38, note: AT.notes + 0.2, opens: AT.notes + 0.75, exact: AT.second + 0.42 };
export const { W, H, FPS, SHUTTER, DUR, load, draw, probe } = make({
  dur: K + 22, at: AT, cues, ticks: [0.2, 0.42, 0.62, 0.86].map((d) => AT.frames + d), typed: [T0, T1],
  lines: [{ a: 0, first: 1, type: [T0, T1], text: "Add a studio to review my videos, note by note." }, { a: K + 0.45, quiet: "Thinking" }, say(AT.scenes + 0.3, "Your scenes on the left."), say(AT.frames + 0.45, "Every frame underneath."), say(AT.notes + 0.4, "Click a note, it opens the shot"), say(AT.second + 0.25, "at its exact second.")],
  start: { x: 210, y: 479, w: 1500, h: 122 },
  hand: (button, S, cam, note) => [{ p: [1760, 900] }, { t: T1 - 0.35, d: 0.7, p: [1664, 556] }, { t: AT.done, d: 0.01, p: [1700, 1120] }, { t: AT.reload - 1.05, d: 0.85, p: [1352, 988] }, { t: AT.grab - 0.35, d: 0.01, p: [1990, 700] }, { t: AT.grab - 0.3, d: 1.15, p: [900, 470] }, { t: AT.pick - 1.05, d: 0.95, p: (t) => S(cam(t), note(1).x + 190, note(1).y + 120) }],
  seen: [[T1 - 0.4, K + 0.45], [AT.reload - 1.1, AT.reload + 0.45], [AT.grab - 0.3, AT.drop + 0.3], [AT.pick - 1, AT.pick + 0.9]],
});
