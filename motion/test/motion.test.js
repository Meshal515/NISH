import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { bezier, EASE, evalKeys, settleTo, spring, strike, whip } from "../kernel/curve.js";
import { mixStrip, outline, strip, trim } from "../kernel/shape.js";
import { fit } from "../tools/fit.mjs";
import { open } from "../tools/host.mjs";
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const { film, score } = await open(new URL("../films/freedom", import.meta.url).pathname);

test("every ease starts at 0 and ends at 1", () => { for (const [n, f] of Object.entries(EASE)) { near(f(0), 0); near(f(1), 1, 1e-4); assert.ok(Number.isFinite(f(0.5)), n); } });
test("bezier agrees with CSS ease at its middle", () => near(bezier(0.25, 0.1, 0.25, 1)(0.5), 0.8024, 1e-3));
test("whip has no speed jump where its halves meet", () => { const p = 0.37, h = 1e-5, v = (a) => (whip(a + h, p, 5) - whip(a, p, 5)) / h; near(v(p - 2 * h) / v(p + h), 1, 1e-2); });
test("spring overshoots, then comes to rest", () => { let top = 0; for (let t = 0; t < 2; t += 0.01) top = Math.max(top, spring(t, 2, 0.3)); assert.ok(top > 1.3); near(spring(6, 2, 0.3), 1, 1e-4); });
test("strike is continuous in place and speed at release", () => { const r = 0.2, h = 1e-6, f = (t) => strike(t, r, 0.8, 2.2, 0.36); near(f(r - h), f(r + h), 1e-4); near((f(r - h) - f(r - 2 * h)) / h, (f(r + 2 * h) - f(r + h)) / h, 1e-2); });
test("a spring key hands over without a jump", () => { const k = [{ t: 0, v: 0 }, { t: 0.2, v: 10, ease: { spring: [2, 0.4] } }, { t: 1, v: 3, ease: "land" }]; near(evalKeys(k, 0.2 - 1e-7), evalKeys(k, 0.2 + 1e-7), 1e-3); near(evalKeys(k, 5), 3); });
test("fit finds the numbers a curve was made with", () => { const s = Array.from({ length: 40 }, (_, i) => [i / 30, strike(i / 30, 0.2, 0.8, 2.2, 0.36)]); const b = fit(s)[0]; assert.equal(b.name, "strike"); assert.ok(b.rms < 0.005); });
test("trim keeps the length it was asked for", () => { const p = trim([[0, 0], [10, 0], [10, 10]], 0.25, 0.75), l = p.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0); near(l, 10); });
test("a strip can become any other strip", () => { const a = strip({ x: 5, l: 30, w: 4 }), b = strip({ x: 90, r: 33, l: 200, w: 40, l1: 80, b1: 60 }); assert.deepEqual(mixStrip(a, b, 1), b); for (let p = 0; p <= 1; p += 0.05) for (const q of outline(mixStrip(a, b, p))) assert.ok(q.every(Number.isFinite)); });
test("settleTo covers 63% in one tau", () => near(settleTo(0.07, 0.07), 1 - 1 / Math.E));

test("score: keys are in order and nothing outlives the film", () => { for (const [n, k] of Object.entries(score.TRACKS)) for (let i = 0; i < k.length; i++) { assert.ok(k[i].t <= film.DUR, n); if (i) assert.ok(k[i].t > k[i - 1].t, `${n} key ${i}`); } });
test("film: thirty seconds, and no strip ever jumps", () => {
  assert.equal(film.DUR, 30); let was = film.strips(0), worst = [0];
  for (let f = 1; f < film.DUR * 240; f++) { const now = film.strips(f / 240); now.forEach((s, i) => { const d = Math.hypot(s.x - was[i].x, s.y - was[i].y); assert.ok(Number.isFinite(d)); if (d > worst[0]) worst = [d, f / 240, i]; }); was = now; }
  assert.ok(worst[0] < 45, `strip ${worst[2]} moves ${worst[0].toFixed(0)}px in 1/240s at ${worst[1].toFixed(3)}`);
});
test("the wave sits exactly where send was, and answers the click within two frames", () => {
  const { T } = score, mid = (t) => { const s = film.strips(t); return (Math.min(...s.map((q) => q.x)) + Math.max(...s.map((q) => q.x))) / 2; }, spread = (t) => { const x = film.strips(t).map((q) => q.x); return Math.max(...x) - Math.min(...x); };
  near(mid(T.wave - 0.001), 960 + (1051 - score.TRACKS["cam.x"].find((k) => k.t === T.wave).v) * score.TRACKS["cam.s"].find((k) => k.t === T.wave).v, 1);
  assert.ok(spread(T.wave + 2 / 60) > spread(T.wave) * 1.15);
});
test("the proof is held for at least two seconds, on the note's own time", () => { const at = (t) => evalKeys(score.TRACKS.head, t); near(at(25), 12.48); near(at(score.T.end), 12.48); assert.ok(score.T.end - 24.92 >= 2); });
test("voices never overlap", () => { const L = { NISH_01_Hope: 3.196, USER_02_Daniel: 11.952, NISH_03_Hope: 4.272 }; score.VOICES.forEach((v, i, a) => { if (i) assert.ok(v.at >= a[i - 1].at + L[a[i - 1].id]); }); });
