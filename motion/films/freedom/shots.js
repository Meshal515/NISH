// What the page camera photographs, and when things happen in front of it.
// quick: [from, to, moments per frame] where the page itself moves fast while the camera may not.
import { page } from "../voice/score.js";
export const SHOTS = {
  chat: { camera: "chat-camera.json", end: 11.4, plan: {}, quick: [[2.62, 3.25, 14], [10.1, 10.5, 8], [6.0, 7.0, 3], [2.0, 2.66, 5], [10.4, 11.3, 5]] },
  voice: { camera: "chat-camera.json", end: 7.5, pace: page, plan: {}, quick: [[1.68, 2.25, 14], [6.2, 6.7, 8], [3.7, 4.4, 3], [1.1, 1.74, 5], [6.4, 7.5, 5]] },
  "chat-30": { camera: "chat-camera-30.json", end: 3.3, plan: { type: 0.0, typed: 0.74, send: 0.86, work: 1.06, think: 1.12, okay: 1.5, rate: 2.1, steps: [1.72, 1.79, 1.86, 1.93, 2.0], done: 2.2, pill: 2.5, click: 3.3 }, quick: [[0.86, 1.45, 14], [2.45, 3.2, 8], [1.7, 2.3, 4]] },
};

// The six shapes: when each is asked for (film seconds), how long it lives, and the words that made it.
export const SHAPES = [
  { id: "study", at: 35.7, dur: 3.5, ask: "Make NISH my biology class." },
  { id: "repo", at: 38.5, dur: 3.3, ask: "Now a home for my repositories. Keep it on this computer." },
  { id: "design", at: 41.1, dur: 3.1, ask: "Give me a canvas. I’ll point, you build." },
  { id: "code", at: 43.5, dur: 2.9, ask: "Show me every agent, and the code." },
  { id: "write", at: 45.7, dur: 2.7, ask: "I’m writing a novel. Stay in the margin." },
  { id: "desk", at: 47.7, dur: 2.6, ask: "Run my bakery’s day." },
];
// Then faster than anyone can ask: real moments of the same six, from up close. Light, dark and colour take turns.
export const VARIANTS = [
  { id: "study", clip: [920, 26, 356] }, { id: "code", clip: [352, 92, 560] }, { id: "design", clip: [556, 90, 224] }, { id: "write", clip: [330, 100, 560] }, { id: "desk", clip: [20, 170, 470] }, { id: "design", clip: [818, 90, 224] },
  { id: "repo", clip: [424, 474, 392] }, { id: "code", clip: [930, 130, 330] }, { id: "desk", flip: 1 }, { id: "repo", clip: [846, 114, 408] }, { id: "study", clip: [226, 10, 690] }, { id: "desk", clip: [20, 55, 520] },
  { id: "write", clip: [930, 120, 340] }, { id: "code", clip: [352, 516, 330] }, { id: "study", clip: [0, 72, 330] }, { id: "design", clip: [288, 70, 236] }, { id: "code", clip: [930, 500, 330] }, { id: "repo", clip: [20, 150, 560] },
  { id: "desk", clip: [890, 170, 380] }, { id: "write", clip: [0, 270, 440] }, { id: "study", clip: [910, 380, 366] }, { id: "code" }, { id: "design" }, { id: "study" }, { id: "repo" }, { id: "write" }, { id: "desk" },
];
export const HOPS = (() => { const a = [49.5]; let d = 0.38; for (let i = 0; i < 21; i++, d *= 0.885) a.push(a.at(-1) + d); return a; })();
export const WALL = HOPS.at(-1), DUR = 58;
