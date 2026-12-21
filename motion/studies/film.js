// Four short studies. Each takes one movement measured in a reference film, performs it with NISH's own
// parts at full speed, then at a quarter, and draws our curve over the measured points.
import { bezier, clamp, EASE, lerp, settleTo, strike, whip } from "../kernel/curve.js";
import { matte, mixStrip, outline, parent, pill, poly, strip } from "../kernel/shape.js";
import * as UI from "../films/freedom/app-ui.js";
import { CORAL, INK, IVORY, ivory, mark, MUTED, pointer, text } from "../films/freedom/app-ui.js";
import { C, POSES, SLOT, WAVE } from "../films/freedom/cast.js";
import { readFileSync } from "node:fs";

export const W = 1920, H = 1080, FPS = 60, EACH = 6.4, DUR = EACH * 4;
const MEASURED = JSON.parse(readFileSync(new URL("./measured.json", import.meta.url)));
export const load = (a) => UI.usePath2D(a.Path2D);

const grow = bezier(0.267, 0.123, 0.086, 1.036), burst = (t) => settleTo(t, 0.195);
export const STUDIES = [
  { key: "pill", name: "Struck", say: "Driven at one speed, then let go. It rings because it was hit.", span: 1.3, curve: (t) => strike(t, 0.197, 0.789, 2.179, 0.361),
    draw(ctx, t, p) {
      const w = lerp(150, 402, p), hit = clamp((t + 0.32) / 0.32), x = 960, y = 400;
      ctx.save(); ctx.translate(x, y); ctx.rotate(((t > 0 ? Math.exp(-t * 4.3) * Math.sin(t * 13.6) : 0) * 7 * Math.PI) / 180);
      ctx.fillStyle = CORAL; pill(ctx, -w / 2, -75, w, 150); ctx.fill();
      const iv = clamp(p * 1.15); ctx.save(); ctx.globalAlpha = iv; ctx.fillStyle = IVORY; pill(ctx, -w / 2, -75, w, 150); ctx.fill(); ctx.restore();
      matte(ctx, () => pill(ctx, -w / 2, -75, w, 150), () => {
        ctx.save(); ctx.translate(0, -clamp(t / 0.16) * 110); ctx.strokeStyle = INK; ctx.lineWidth = 6.2; ctx.lineCap = ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(0, 17); ctx.lineTo(0, -14); ctx.moveTo(-14, 0); ctx.lineTo(0, -14); ctx.lineTo(14, 0); ctx.stroke(); ctx.restore();
        [..."Approve"].forEach((ch, i) => { ctx.font = UI.FONT(53, 600); const all = ctx.measureText("Approve").width, at = ctx.measureText("Approve".slice(0, i)).width, q = EASE.land((t - 0.1 - i * 0.022) / 0.3); text(ctx, ch, -all / 2 + at, 19 + (1 - q) * 100, 53, { w: 600, c: INK }); });
      });
      ctx.restore();
      const back = clamp((t - 0.03) / 0.5); pointer(ctx, lerp(560, x - 70, hit ** 3) - EASE.land(back) * 150, lerp(760, y + 20, hit ** 3) + EASE.land(back) * 120, 3.2);
    } },
  { key: "whip", name: "Whip", say: "Still, still, then all at once. The brake is longer than the pull.", span: 1.0333, curve: (t) => whip(t / 1.0333, 0.408, 6.011),
    draw(ctx, t, p) {
      parent(ctx, { x: 960, y: 400, ax: lerp(700, 2500, p), ay: lerp(590, 250, p), s: lerp(2.1, 1.7, p) }, () => {
        UI.composerBox(ctx, 360, 560, 720, 58); ctx.fillStyle = ivory(0.065); ctx.beginPath(); ctx.arc(389, 589, 22, 0, 7); ctx.fill(); UI.icon(ctx, "plus", 389, 589, 21, IVORY);
        text(ctx, "Message Opus", 423, 594.7, 16, { c: MUTED }); UI.icon(ctx, "mic", 1006, 589, 18, MUTED); ctx.fillStyle = CORAL; ctx.beginPath(); ctx.arc(1051, 589, 22, 0, 7); ctx.fill();
        for (let i = 0; i < 7; i++) { ctx.fillStyle = ivory(0.16); pill(ctx, 1240 + i * 150, 560 - i * 47, 90, 5); ctx.fill(); }
        mark(ctx, 2500, 250, 190);
      });
    } },
  { key: "dot", name: "Out of a dot", say: "Most of the way in three frames. The words arrive after the shape.", span: 0.34, curve: (t) => grow(t / 0.3),
    draw(ctx, t, p) {
      const w = lerp(116, 1160, p), x = 960 - w / 2; UI.composerBox(ctx, x, 342, w, 116);
      matte(ctx, () => pill(ctx, x, 342, w, 116), () => {
        ctx.font = UI.FONT(50, 500); const s = "Every note will open the shot,"; let i = 0;
        for (const ch of s) { const q = EASE.land((t - 0.07 - i * 0.02) / 0.34); ctx.save(); ctx.globalAlpha = clamp(q * 1.5); text(ctx, ch, 450 + widthOf(ctx, s.slice(0, i)), 418 + (1 - q) * 56, 50, { w: 500 }); ctx.restore(); i++; }
      });
      ctx.fillStyle = IVORY; ctx.beginPath(); ctx.arc(lerp(960, x + w - 58, p), 400, lerp(58, 42, p), 0, 7); ctx.fill();
    } },
  { key: "burst", name: "Burst", say: "One violent frame, then a long landing. Seven parts, seven delays.", span: 0.85, curve: burst,
    draw(ctx, t) {
      [5, 3, 1, 0, 2, 4, 6].forEach((i) => {
        const k = SLOT[i], to = POSES.rest[i], r = 90 + 180 * Math.round((to.r - 90) / 180), a = strip({ x: 960 + (k - 3) * 24, y: 412, r, l: WAVE[k] * 6, w: 15 });
        const u = t - [0.03, 0, 0.05, 0.07, 0.02, 0.09, 0.11][i], s = mixStrip(a, to, (f) => (f === "r" ? strike(u, 0.12, 0.8, 1.9, 0.5) : burst(u)));
        ctx.save(); ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 34; ctx.shadowOffsetY = 12; const v = lerp(1, [1, 0.93, 0.97, 0.8, 0.88, 0.72, 1][i], clamp(u * 3)); ctx.fillStyle = `rgb(${245 * v},${243 * v},${237 * v})`; poly(ctx, outline(s)); ctx.fill(); ctx.restore();
      });
      ctx.save(); ctx.globalAlpha = clamp((t - 0.12) * 5); mark(ctx, C.x, C.y, 84); ctx.restore();
    } },
];
const widthOf = (ctx, s) => { ctx.font = UI.FONT(50, 500); return ctx.measureText(s).width; };

/** Full speed first, then the same thing at a quarter. */
const local = (t) => (t < 2.3 ? t - 0.7 : (t - 2.3) * 0.25 - 0.09);
const EDGE = 1 / 120 + 1e-4; // cuts fall between shutters, never inside one
export function draw(ctx, time) {
  const T = Math.min(DUR - 1e-3, time + EDGE);
  const n = Math.min(3, Math.floor(T / EACH)), s = STUDIES[n], at = T - n * EACH, t = local(at), slow = at >= 2.3;
  ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, 790); ctx.clip(); const p = s.curve(t); s.draw(ctx, t, t <= 0 ? 0 : p); ctx.restore();
  text(ctx, s.name, 96, 870, 46, { w: 600 }); let y = 916;
  for (const l of s.say.split(/(?<=\.) /)) text(ctx, l, 96, (y += 0), 26, { c: MUTED }), (y += 36);
  text(ctx, slow ? "Quarter speed" : "Full speed", 96, 1010, 22, { c: slow ? IVORY : MUTED, w: 500 });
  // graph: dots are what was measured in the reference, the line is ours
  const gx = 1010, gw = 700, gy = 1010, gh = 150, end = s.span, X = (v) => gx + (v / end) * gw, Y = (v) => gy - v * gh;
  ctx.strokeStyle = ivory(0.18); ctx.lineWidth = 1; for (const v of [0, 1]) { ctx.beginPath(); ctx.moveTo(gx, Y(v)); ctx.lineTo(gx + gw, Y(v)); ctx.stroke(); }
  for (const [a, v] of MEASURED[s.key].samples) if (a <= end + 1e-6) { ctx.fillStyle = CORAL; ctx.beginPath(); ctx.arc(X(a), Y(v), 5.5, 0, 7); ctx.fill(); }
  ctx.strokeStyle = IVORY; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.beginPath(); for (let i = 0; i <= 200; i++) { const v = (i / 200) * end; ctx.lineTo(X(v), Y(s.curve(v))); } ctx.stroke();
  const now = clamp(t, 0, end); ctx.fillStyle = IVORY; ctx.beginPath(); ctx.arc(X(now), Y(s.curve(now)), 10, 0, 7); ctx.fill();
  ctx.fillStyle = CORAL; ctx.beginPath(); ctx.arc(1760, 936, 5.5, 0, 7); ctx.fill(); text(ctx, "Measured", 1776, 943, 20, { c: MUTED });
  ctx.fillStyle = IVORY; pill(ctx, 1752, 972, 16, 3); ctx.fill(); text(ctx, "Ours", 1776, 981, 20, { c: MUTED });
}

/** How far things travel, so still moments cost one sub-frame. */
export function probe(time) {
  const T = Math.min(DUR - 1e-3, time + EDGE);
  const n = Math.min(3, Math.floor(T / EACH)), at = T - n * EACH, t = local(at), p = t <= 0 ? 0 : STUDIES[n].curve(t), tail = clamp(t, -0.4, 1.3);
  return [n * 1e-9 + p * [140, 3200, 700, 420][n], tail * 420];
}
