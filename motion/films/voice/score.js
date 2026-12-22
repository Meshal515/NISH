// The voiced film begins where voice does not exist yet. It is asked for in writing, built, tested, reloaded, and then used.
import * as studio from "../studio/score.js"; import { spline } from "../studio/scene.js";
export const LEAD = 0.28; // the studio is already this far in when it is uncovered
export const R = 7.4; // the reload: everything in films/studio/score.js counts from here
// film time, page time. The page was performed for eleven seconds; here it is told in seven, quicker where nothing is being read.
const PACE = [[0, 0.5], [1.3, 2.25], [1.72, 2.66], [2.3, 3.35], [3.0, 4.7], [3.75, 6.05], [4.85, 8.05], [5.65, 9.45], [6.4, 10.4], [6.95, 10.95], [R, 11.4]].map(([a, b]) => [a, b, 0, 1, 0]);
export const page = (t) => (t >= R ? 11.4 + (t - R) : spline(PACE, Math.max(0, t))[0]);
export const AUDIO = studio.AUDIO, VOICES = studio.VOICES.map((v) => ({ ...v, at: v.at + R - LEAD })), SOUNDS = [{ file: "click.wav", at: 1.72 }, { file: "click.wav", at: R }, ...studio.SOUNDS.map((s) => ({ ...s, at: s.at + R - LEAD }))], DUR = studio.DUR + R - LEAD;
