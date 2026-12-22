// node tools/pace.mjs: is the camera ever parked by accident? Its own speed along every scene, in screens per second, from the paths themselves.
import { ROOT } from "./host.mjs"; import * as studio from "../films/studio/film.js";
const c = studio.cam, V = []; for (let t = 0.95; t < 17.5; t += 1 / 60) { const a = c(t), b = c(t + 1 / 60), s = a.s; V.push([t, 60 * (Math.hypot(b.x - a.x, b.y - a.y) * s / 1920 + Math.abs(Math.log(b.s / a.s)) * 0.5)]); }
const parked = V.filter(([, v]) => v < 0.006).length / V.length, peak = [...V].sort((a, b) => b[1] - a[1])[0]; let jerk = 0; for (let i = 2; i < V.length; i++) jerk = Math.max(jerk, Math.abs(V[i][1] - V[i - 1][1])); let turns = 0; for (let i = 3; i < V.length - 3; i++) if (V[i][1] < 0.02 && V[i - 3][1] >= 0.02) turns++;
console.log(`parked ${(parked * 100).toFixed(0)}% of the time, rests ${turns}, fastest ${peak[1].toFixed(2)} screens/s at ${peak[0].toFixed(2)}s, biggest change between two frames ${jerk.toFixed(3)}`);
