// Time -> value. The same maths as a graph editor: keys, influence, speed, springs, and the
// asymmetric "whip" measured in the reference films. No dependencies, runs in Node and the browser.

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, p) => a + (b - a) * p;
export const mix = (a, b, p) =>
  Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], p)) : lerp(a, b, p);
export const remap = (v, a, b, c = 0, d = 1) => c + (d - c) * clamp((v - a) / (b - a));

/** Cubic bezier in the unit square, solved for x. Handles may leave 0..1 on y (overshoot). */
export function bezier(x1, y1, x2, y2) {
  const c = (a, b, s) => ((1 - 3 * b + 3 * a) * s + (3 * b - 6 * a)) * s * s + 3 * a * s;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1, s = x;
    for (let i = 0; i < 24; i++) {
      const e = c(x1, x2, s) - x;
      if (Math.abs(e) < 1e-6) break;
      if (e > 0) hi = s; else lo = s;
      s = (lo + hi) / 2;
    }
    return c(y1, y2, s);
  };
}

/** Damped spring from 0 to 1. `f` cycles per second, `z` damping ratio, `v0` starting speed (1/s). */
export function spring(t, f = 2, z = 0.5, v0 = 0) {
  if (t <= 0) return 0;
  const w = 2 * Math.PI * f;
  if (z >= 1) return 1 - Math.exp(-w * t) * (1 + (w - v0) * t);
  const d = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w - v0) / d) * Math.sin(d * t));
}

/**
 * Exponential in, exponential out, joined at `peak` with equal speed. `k` is how many time constants
 * each side spends: high k means a long still hold, one violent moment, and a long soft landing.
 */
export function whip(p, peak = 0.4, k = 5) {
  p = clamp(p);
  const g = (u) => (Math.exp(k * u) - 1) / (Math.exp(k) - 1);
  // Both halves leave the join at the same speed when the distance splits like the time does.
  return p < peak ? peak * g(p / peak) : 1 - (1 - peak) * g((1 - p) / (1 - peak));
}

/** Named eases. Each entry says when to use it; there is deliberately no plain "ease in out". */
export const EASE = {
  linear: (p) => p,
  land: bezier(0.05, 0.7, 0.1, 1), // arrives: fast, then a long quiet tail
  leave: bezier(0.7, 0, 0.95, 0.45), // departs: weight first, speed last
  travel: bezier(0.62, 0.02, 0.12, 1), // camera moves: short pull, long brake
  push: bezier(0.3, 0, 0.1, 1),
  snap: bezier(0.2, 1.25, 0.35, 1), // controls: small overshoot
  drift: bezier(0.35, 0.3, 0.7, 0.75), // never quite still
};

/** After Effects' own four numbers -> a unit bezier. Speeds are multiples of the average speed. */
export const ae = (outInfluence, outSpeed, inInfluence, inSpeed) =>
  bezier(outInfluence, outInfluence * outSpeed, 1 - inInfluence, 1 - inInfluence * inSpeed);

export function easeFn(e) {
  if (!e) return EASE.linear;
  if (typeof e === "string") {
    if (!EASE[e]) throw new Error(`unknown ease "${e}"`);
    return EASE[e];
  }
  if (Array.isArray(e)) return (e.fn ??= bezier(...e));
  if (e.ae) return (e.fn ??= ae(...e.ae));
  if (e.whip) return (p) => whip(p, ...e.whip);
  throw new Error("unknown ease " + JSON.stringify(e));
}

/**
 * keys: [{ t, v, ease }] sorted by time. `ease` shapes the segment that ARRIVES at the key:
 * a name, [x1,y1,x2,y2], {ae:[..]}, {whip:[peak,k]}, "hold", or {spring:[f,z,v0]} or {strike:[ramp,to,f,z]},
 * which start at the previous key and keep ringing past their own until the next segment begins.
 */
const rings = (e) => Array.isArray(e?.spring) || Array.isArray(e?.strike); // strings have an old .strike()
export function evalKeys(keys, t) {
  if (t <= keys[0].t) return keys[0].v;
  let i = 1;
  while (i < keys.length && t > keys[i].t) i++;
  const at = (n, time) => {
    if (n === 0) return keys[0].v;
    const a = keys[n - 1], b = keys[n];
    const from = rings(a.ease) && n > 1 ? at(n - 1, a.t) : a.v;
    if (b.ease === "hold") return time >= b.t ? b.v : from;
    if (b.ease?.spring) return mix(from, b.v, spring(time - a.t, ...b.ease.spring));
    if (Array.isArray(b.ease?.strike)) return mix(from, b.v, strike(time - a.t, ...b.ease.strike));
    return mix(from, b.v, easeFn(b.ease)(clamp((time - a.t) / (b.t - a.t))));
  };
  return at(Math.min(i, keys.length - 1), t);
}

/** A score is { name: keys }. Returns a reader: read("cam.x", t). Unknown names fail loudly. */
export function score(tracks) {
  return (name, t) => {
    const keys = tracks[name];
    if (!keys) throw new Error(`no track "${name}"`);
    return evalKeys(keys, t);
  };
}

export const speed = (f, t, d = 1 / 240) => (f(t + d) - f(t - d)) / (2 * d);

/** Repeatable noise for hand-made irregularity. Never Math.random in a film. */
export const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export function wander(t, seed = 0) {
  return (Math.sin(t * 0.71 + seed * 1.7) + Math.sin(t * 1.13 + seed * 3.1) * 0.6 + Math.sin(t * 0.37 + seed) * 0.8) / 2.4;
}

/** A struck object: driven at constant speed to `to` in `ramp` seconds, then let go to ring around 1. */
export function strike(t, ramp = 0.23, to = 0.93, f = 2.07, z = 0.3) {
  if (t <= 0) return 0;
  if (t < ramp) return (to * t) / ramp;
  const w = 2 * Math.PI * f, d = w * Math.sqrt(1 - z * z), s = t - ramp, A = to - 1;
  return 1 + Math.exp(-z * w * s) * (A * Math.cos(d * s) + ((to / ramp + z * w * A) / d) * Math.sin(d * s));
}
/** Pure exponential arrival: `tau` seconds to cover 63% of what is left. The oldest soft landing there is. */
export const settleTo = (t, tau = 0.07) => (t <= 0 ? 0 : 1 - Math.exp(-t / tau));

/** The rush, measured frame by frame in a reference: a lean nobody notices (0.42 s, already speeding up), forty per cent of the way in three
 *  frames, a long slide that never stops, and at its end the start of the next move. Zero is the moment it goes; the slide ends at 1.25 s. */
const SURGE = [[-0.42, 0], [-0.33, 0.014], [-0.25, 0.05], [-0.167, 0.084], [-0.083, 0.119], [-0.042, 0.142], [0, 0.186], [0.042, 0.408], [0.083, 0.609], [0.125, 0.656], [0.167, 0.69], [0.208, 0.709], [0.25, 0.73], [0.333, 0.759], [0.417, 0.783], [0.5, 0.8], [0.667, 0.833], [0.833, 0.869], [1, 0.902], [1.125, 0.94], [1.25, 1]];
export function surge(t) {
  const K = SURGE; if (t <= K[0][0]) return 0; if (t >= K.at(-1)[0]) return 1; let i = 0; while (t > K[i + 1][0]) i++;
  const d = (j) => (K[j + 1][1] - K[j][1]) / (K[j + 1][0] - K[j][0]), m = (j) => (j === 0 ? 0 : j === K.length - 1 ? d(j - 1) : (2 * d(j - 1) * d(j)) / (d(j - 1) + d(j))), h = K[i + 1][0] - K[i][0], u = (t - K[i][0]) / h;
  return (2 * u ** 3 - 3 * u * u + 1) * K[i][1] + (u ** 3 - 2 * u * u + u) * h * m(i) + (3 * u * u - 2 * u ** 3) * K[i + 1][1] + (u ** 3 - u * u) * h * m(i + 1);
}
