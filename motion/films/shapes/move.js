// Where the lens is over the design page, and how far the hand has pulled. Shared by the film and by the tool that photographs the page.
import { bezier, clamp, lerp, surge } from "../../kernel/curve.js"; import { spline } from "../studio/scene.js";
export const AT = { type: [0.42, 1.5], send: 1.72, open: 1.78, hold: 2.78, drag: 3.1, use: 5.12, out: 6.05 };
const near = [[AT.open, 604, 122, 4.7, 0], [3.4, 602, 122, 5.5, 0], [9, 602, 122, 5.6, 0]], wide = [[AT.open, 664, 214, 2.75, 0], [3.7, 664, 218, 2.62, 0], [4.42, 671, 304, 1.58, 0], [4.98, 716, 402, 1.17, 0], [AT.out, 640, 360, 1, 0], [9, 640, 360, 1, 0]];
/** Page pixels at the middle of the picture, and how close: 1 shows the whole page. */
export function lens(t) { const p = surge(t - AT.drag), a = spline(near, t), b = spline(wide, t); return { x: lerp(a[0], b[0], p), y: lerp(a[1], b[1], p), z: Math.exp(lerp(Math.log(a[2]), Math.log(b[2]), p)) }; }
export const pull = (t) => surge(t - AT.drag), clock = (t) => 1.6 + (t - AT.open);
export const go = (t, a, d, f = bezier(0.5, 0, 0.1, 1)) => f(clamp((t - a) / d));
