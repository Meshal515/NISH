// harbour.mp4: the video somebody drops into the studio. Thirty seconds, four shots, one lamp that comes on at 00:12.480.
import { clamp, hash, lerp } from "../../kernel/curve.js";
export const FW = 1136, FH = 639, LAMP = 12.48;
export const SHOTS = [{ at: 0, name: "The pier" }, { at: 6, name: "The crossing" }, { at: 11, name: "The light" }, { at: 20, name: "Home" }];
const P = (n) => Array.from({ length: n }, (_, i) => i), sky = (g, y0, y1, ...stops) => { const l = g.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, c]) => l.addColorStop(o, c)); return l; };
function sea(g, y, t, c, light, n = 34) { // water: its colour, then short strokes of whatever light is above it
  g.fillStyle = c; g.fillRect(0, y, FW, FH - y); if (!light) return;
  for (const i of P(n)) { const d = (i + 0.5) / n, w = lerp(18, 190, d * d) * (0.5 + hash(i)), x = light.x + (hash(i + 7) - 0.5) * lerp(30, light.spread, d) + Math.sin(t * 1.3 + i) * 9, h = lerp(1.6, 6, d); g.globalAlpha = light.a * (1 - d * 0.55) * (0.45 + 0.55 * hash(i * 3 + Math.floor(t * 2.5 + hash(i)))); g.fillStyle = light.c; g.beginPath(); g.roundRect(x - w / 2, y + d * d * (FH - y), w, h, h / 2); g.fill(); } g.globalAlpha = 1;
}
const glow = (g, x, y, r, c, a) => { const l = g.createRadialGradient(x, y, 0, x, y, r); l.addColorStop(0, `rgba(${c},${a})`); l.addColorStop(0.35, `rgba(${c},${a * 0.38})`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.fillRect(x - r, y - r, r * 2, r * 2); };
function pier(g, t) {
  g.fillStyle = sky(g, 0, 380, [0, "#1c2550"], [0.55, "#a4476a"], [1, "#ff9a5c"]); g.fillRect(0, 0, FW, FH); glow(g, 760, 372, 420, "255,214,150", 0.75); g.fillStyle = "#fff0c9"; g.beginPath(); g.arc(760, 366 + t * 2.5, 62, 0, 7); g.fill();
  sea(g, 384, t, "#3a2348", { x: 760, spread: 420, c: "#ffb978", a: 0.8 }); g.fillStyle = "#120d1f"; g.beginPath(); g.moveTo(0, 452); g.lineTo(560 - t * 5, 424); g.lineTo(560 - t * 5, 440); g.lineTo(0, 500); g.fill();
  for (const i of P(7)) { const x = 50 + i * 82 - t * 5; g.fillRect(x, 436 - i * 3, 13 - i, 150 - i * 15); g.fillRect(x, 398 - i * 1.5, 6, 52); } g.lineWidth = 3; g.strokeStyle = "#120d1f"; g.beginPath(); g.moveTo(0, 406); g.lineTo(556 - t * 5, 388); g.stroke();
  for (const i of P(5)) { const x = 300 + i * 74 + t * 12, y = 150 + hash(i) * 90, f = Math.sin(t * 6 + i) * 7; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 17, y - f); g.quadraticCurveTo(x - 7, y - 9, x, y); g.quadraticCurveTo(x + 7, y - 9, x + 17, y - f); g.stroke(); }
}
function crossing(g, t) {
  g.fillStyle = sky(g, 0, 360, [0, "#070d24"], [1, "#25427a"]); g.fillRect(0, 0, FW, FH); g.fillStyle = "#fff"; for (const i of P(70)) { g.globalAlpha = 0.2 + hash(i) * 0.5; g.fillRect(hash(i + 3) * FW, hash(i + 11) * 300, 2, 2); } g.globalAlpha = 1;
  g.fillStyle = "#0b1636"; g.beginPath(); g.moveTo(860, 366); g.quadraticCurveTo(960, 300, FW, 286); g.lineTo(FW, 366); g.fill(); g.fillRect(1010, 236, 14, 64);
  const x = 330 + t * 26, y = 392 + Math.sin(t * 1.6) * 3; sea(g, 362, t, "#0c1a3e", { x, spread: 560, c: "#ffcf7a", a: 0.6 }); g.save(); g.translate(x, y); g.rotate(Math.sin(t * 1.6) * 0.012);
  g.fillStyle = "#f3eee2"; g.beginPath(); g.roundRect(-150, -66, 250, 44, 8); g.fill(); g.beginPath(); g.roundRect(-108, -104, 150, 44, 8); g.fill(); g.fillStyle = "#e8553a"; g.fillRect(-60, -144, 40, 42); g.fillStyle = "#0a1230"; g.beginPath(); g.moveTo(-190, -26); g.lineTo(200, -26); g.lineTo(158, 30); g.lineTo(-160, 30); g.fill(); g.fillStyle = "#ffd98a"; for (const i of P(7)) g.fillRect(-134 + i * 32, -54, 19, 18); for (const i of P(4)) g.fillRect(-94 + i * 32, -92, 19, 18); g.restore();
}
function light(g, t) { // a cliff, a tower, and nothing else until the lamp
  const on = clamp((t - LAMP + 0.03) / 0.05), X = 742, Y = 176, turn = (t - LAMP) * 0.22; g.fillStyle = sky(g, 0, 470, [0, on ? "#0a1130" : "#060a1c"], [1, on ? "#263c72" : "#13214a"]); g.fillRect(0, 0, FW, FH);
  g.fillStyle = "#fff"; for (const i of P(60)) { g.globalAlpha = (0.15 + hash(i) * 0.45) * (1 - on * 0.5); g.fillRect(hash(i + 3) * FW, hash(i + 11) * 360, 2, 2); } g.globalAlpha = 1;
  if (on) { g.save(); g.globalCompositeOperation = "lighter"; glow(g, X, Y, 640, "255,196,104", 0.55 * on); for (const [a, w, k] of [[Math.PI + 0.1 + turn, 0.115, 1], [0.16 + turn, 0.12, 0.8]]) for (const j of P(6)) { const q = w * (1 - j / 7), l = g.createRadialGradient(X, Y, 10, X, Y, 980); l.addColorStop(0, `rgba(255,226,160,${0.17 * k * on})`); l.addColorStop(1, "rgba(255,200,120,0)"); g.fillStyle = l; g.beginPath(); g.moveTo(X, Y); g.arc(X, Y, 1100, a - q, a + q); g.fill(); } g.restore(); }
  sea(g, 470, t, on ? "#101c42" : "#0a1230", { x: on ? 520 : 300, spread: 900, c: on ? "#ffc56e" : "#5f79b8", a: on ? 0.75 : 0.22 }, 40);
  g.fillStyle = "#050812"; g.beginPath(); g.moveTo(520, 520); g.quadraticCurveTo(600, 400, 690, 392); g.lineTo(820, 386); g.quadraticCurveTo(960, 392, FW, 352); g.lineTo(FW, FH); g.lineTo(470, FH); g.quadraticCurveTo(480, 560, 520, 520); g.fill();
  const body = g.createLinearGradient(700, 0, 790, 0); body.addColorStop(0, on ? "#ffe6bd" : "#4a557c"); body.addColorStop(0.55, on ? "#d9a873" : "#2c3557"); body.addColorStop(1, "#141a33"); g.fillStyle = body; g.beginPath(); g.moveTo(716, 212); g.lineTo(768, 212); g.lineTo(790, 394); g.lineTo(694, 394); g.fill(); g.fillStyle = on ? "#c4452f" : "#33203a"; g.beginPath(); g.moveTo(709, 268); g.lineTo(775, 268); g.lineTo(781, 318); g.lineTo(703, 318); g.fill();
  g.fillStyle = "#0b0f20"; g.fillRect(702, 204, 80, 10); g.fillStyle = on ? "#fff3d0" : "#1b2342"; g.fillRect(720, 152, 44, 52); g.fillStyle = "#0b0f20"; g.beginPath(); g.moveTo(710, 154); g.lineTo(742, 122); g.lineTo(774, 154); g.fill(); g.fillRect(739, 152, 5, 52); if (on) { g.save(); g.globalCompositeOperation = "lighter"; glow(g, X, Y, 190, "255,232,180", 0.95 * on); g.restore(); }
}
function home(g, t) {
  g.fillStyle = sky(g, 0, 400, [0, "#1a2f63"], [0.7, "#6f7fb6"], [1, "#f3c0a0"]); g.fillRect(0, 0, FW, FH); g.fillStyle = "#30406f"; g.beginPath(); g.moveTo(0, 330); g.quadraticCurveTo(300, 210, 640, 300); g.quadraticCurveTo(900, 230, FW, 290); g.lineTo(FW, 430); g.lineTo(0, 430); g.fill();
  const c = ["#e8553a", "#f4ecd9", "#f2b84b", "#6fa9b8", "#f4ecd9", "#d97f6a", "#87a878", "#f2b84b", "#f4ecd9"]; for (const i of P(9)) { const x = 60 + i * 116 - t * 2, h = 110 + hash(i) * 70, y = 420 - h; g.fillStyle = c[i]; g.fillRect(x, y, 104, h); g.fillStyle = "#1b2546"; g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + 52, y - 46); g.lineTo(x + 110, y); g.fill(); g.fillStyle = "#ffe2a0"; for (const j of P(4)) g.fillRect(x + 20 + (j % 2) * 42, y + 24 + Math.floor(j / 2) * 46, 20, 26); }
  sea(g, 420, t, "#233a6c", { x: 560, spread: 1000, c: "#ffd9a0", a: 0.65 }); g.fillStyle = "#101a38"; g.beginPath(); g.moveTo(330, 500); g.lineTo(660, 500); g.lineTo(626, 548); g.lineTo(356, 548); g.fill(); g.fillStyle = "#f3eee2"; g.beginPath(); g.roundRect(400, 458, 190, 42, 8); g.fill(); g.fillStyle = "#ffd98a"; for (const i of P(5)) g.fillRect(414 + i * 34, 470, 20, 18);
}
export function harbour(g, t) { const i = t < 6 ? 0 : t < 11 ? 1 : t < 20 ? 2 : 3; [pier, crossing, light, home][i](g, i === 2 ? t : t - SHOTS[i].at); }
/** What the picture throws on the room: colour, and how much. */
export const spill = (t) => (t < 6 ? ["255,160,110", 0.55] : t < 11 ? ["110,150,240", 0.3] : t < LAMP - 0.02 ? ["70,100,190", 0.16] : t < 20 ? ["255,196,110", 1] : ["240,200,170", 0.5]);
