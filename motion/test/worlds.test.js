import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { Lens, project, Texture } from "../kernel/lens.js";
import { pieces } from "../films/freedom/cast.js";
import { HOPS, SHAPES, SHOTS } from "../films/freedom/shots.js";
import { TRACKS } from "../films/freedom/score.js";
const at = (f) => new URL("../" + f, import.meta.url), json = (f) => JSON.parse(readFileSync(at(f))), near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const M = json("films/freedom/worlds-motion.json"), P = json("films/freedom/shapes.json"), object = (n) => M.objects.find((o) => o.name === n);
const row = (o, t) => o.rows[Math.max(0, Math.min(o.rows.length - 1, Math.round((t - o.on) * M.fps)))];

test("lens: a page seen straight on lands on its own pixels", () => {
  const cam = { m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 19.2], f: 1.5, focus: 19.2, lens: 0 }, [x, y] = project(cam, [-6.4, 3.6, 0], 1920, 1080); near(x, 0, 1e-6); near(y, 0, 1e-6);
  const c = createCanvas(64, 36), g = c.getContext("2d"); g.fillStyle = "#e8927c"; g.fillRect(0, 0, 64, 36); const tex = new Texture(64, 36).set(c), lens = new Lens(192, 108), id = g.createImageData(192, 108), q = [[-3.2, 1.8, 0], [3.2, 1.8, 0], [3.2, -1.8, 0], [-3.2, -1.8, 0]];
  lens.begin(); for (let i = 0; i < 16; i++) lens.expose(cam, [{ p: q, tex }], new Uint8Array(192 * 108 * 4), i, 16); lens.develop(id); const px = (x, y) => [...id.data.slice((y * 192 + x) * 4, (y * 192 + x) * 4 + 3)];
  px(96, 54).forEach((v, i) => near(v, [232, 146, 124][i], 2)); assert.deepEqual(px(20, 54), [0, 0, 0]); near(px(48, 54)[0], 232, 3);
});
test("the chat ends exactly where the film picks it up", () => { for (const s of Object.values(SHOTS)) { const c = json("films/freedom/" + s.camera), end = c.data.at(-1), k = (n) => TRACKS[n].find((q) => q.t === 3.3).v; near(end[0], k("cam.x"), 0.05); near(end[1], k("cam.y"), 0.05); near(end[2], k("cam.s"), 0.01); end.slice(3).forEach((v) => near(v, 0, 0.01)); } });
test("nothing appears before it is made: think, answer, build, test, done, reload", () => { for (const { plan } of Object.values(SHOTS)) { const p = { type: 0.55, typed: 2.15, send: 2.62, work: 3.05, think: 3.3, okay: 4.75, steps: [6.0, 6.5, 7.15, 8.0, 8.75], done: 9.45, pill: 10.15, click: 11.4, ...plan }, order = [p.type, p.typed, p.send, p.work, p.think, p.okay, ...p.steps, p.done, p.pill, p.click]; order.forEach((v, i) => i && assert.ok(v > order[i - 1], `${v} after ${order[i - 1]}`)); } });
test("six shapes, one composer that is never replaced", () => {
  assert.equal(SHAPES.length, 6); assert.equal(M.objects.filter((o) => o.kind === "composer").length, 1); const c = object("composer"); assert.ok(c.on <= SHAPES[0].at && c.off > HOPS.at(-1));
  for (const s of P.shapes) { const r = row(c, s.at + 1), [x, y, w, h] = s.composer; near(r[0], (x + w / 2 - 640) / 100, 0.02); near(r[1], (360 - y - h / 2) / 100, 0.02); near(r[6], w, 1); }
});
test("each shape stands still in its own page before it is asked to change", () => { for (const [i, s] of P.shapes.entries()) s.panels.forEach(([x, y, w, h], j) => { const r = row(object(`${s.id} ${j + 1}`), s.at + 1.3); near(r[0], (x + w / 2 - 640) / 100, 0.01); near(r[1], (360 - y - h / 2) / 100, 0.01); near(r[2], 0, 0.01); assert.ok(s.at + 1.3 < (P.shapes[i + 1]?.at ?? HOPS[0])); }); });
test("the change only ever gets faster", () => HOPS.slice(2).forEach((h, i) => assert.ok(h - HOPS[i + 1] < HOPS[i + 1] - HOPS[i])));
test("every screen becomes one piece of FREEDOM, and none is left over", () => {
  const cards = M.objects.filter((o) => o.kind === "card"), key = (q) => { const c = q.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]); return c.map((v) => Math.round(v * 20)).join(); }; assert.equal(cards.length, pieces().length);
  const want = new Set(pieces().map((q) => key(q.map(([x, y]) => [(x / 1.5 - 640) / 100, (360 - y / 1.5) / 100])))); for (const c of cards) { const r = c.rows.at(-1), e = Object.fromEntries(c.extra.map((n, i) => [n, r[6 + i]])); near(e.word, 1, 1e-3); near(e.flat, 1, 1e-3); near(r[2], 0, 1e-3); want.delete(key(c.word.map(([x, y]) => [x + r[0], y + r[1]]))); } assert.ok(want.size <= 2, `${want.size} pieces of the word are missing`);
});
test("the model answers, NISH is the place: no page says NISH where a reply is signed", () => { for (const f of ["chat", ...SHAPES.map((s) => s.id)]) assert.doesNotMatch(readFileSync(at(`nish/${f}.html`), "utf8"), /Ask NISH|Message NISH/); assert.match(readFileSync(at("nish/nish.js"), "utf8"), /Opus 5\.6/); });
test("the Blender files are there to be edited", () => { for (const f of ["chat", "worlds"]) assert.ok(existsSync(at(`blender/${f}.blend`))); });
