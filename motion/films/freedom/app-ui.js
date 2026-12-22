// NISH's own screen, redrawn from the running app (branch design/nish-own, phone composer): every size,
// colour, radius and icon path below was read from the live DOM, then widened for the desktop.
import { pill } from "../../kernel/shape.js";
export const INK = "#080808", IVORY = "#f5f3ed", MUTED = "#999999", CORAL = "#e8927c", RED = "#ff7a68";
export const ivory = (a) => `rgba(245,243,237,${a})`;
export const FONT = (size, weight = 400) => `${weight} ${size}px Inter`;
export const CLAUDE = "m50.228 170.321 50.357-28.257.843-2.463-.843-1.361h-2.462l-8.426-.518-28.775-.778-24.952-1.037-24.175-1.296-6.092-1.297L0 125.796l.583-3.759 5.12-3.434 7.324.648 16.202 1.101 24.304 1.685 17.629 1.037 26.118 2.722h4.148l.583-1.685-1.426-1.037-1.101-1.037-25.147-17.045-27.22-18.017-14.258-10.37-7.713-5.25-3.888-4.925-1.685-10.758 7-7.713 9.397.649 2.398.648 9.527 7.323 20.35 15.75L94.817 91.9l3.889 3.24 1.555-1.102.195-.777-1.75-2.917-14.453-26.118-15.425-26.572-6.87-11.018-1.814-6.61c-.648-2.723-1.102-4.991-1.102-7.778l7.972-10.823L71.42 0 82.05 1.426l4.472 3.888 6.61 15.101 10.694 23.786 16.591 32.34 4.861 9.592 2.592 8.879.973 2.722h1.685v-1.556l1.36-18.211 2.528-22.36 2.463-28.776.843-8.1 4.018-9.722 7.971-5.25 6.222 2.981 5.12 7.324-.713 4.73-3.046 19.768-5.962 30.98-3.889 20.739h2.268l2.593-2.593 10.499-13.934 17.628-22.036 7.778-8.749 9.073-9.657 5.833-4.601h11.018l8.1 12.055-3.628 12.443-11.342 14.388-9.398 12.184-13.48 18.147-8.426 14.518.778 1.166 2.01-.194 30.46-6.481 16.462-2.982 19.637-3.37 8.88 4.148.971 4.213-3.5 8.62-20.998 5.184-24.628 4.926-36.682 8.685-.454.324.519.648 16.526 1.555 7.065.389h17.304l32.21 2.398 8.426 5.574 5.055 6.805-.843 5.184-12.962 6.611-17.498-4.148-40.83-9.721-14-3.5h-1.944v1.167l11.666 11.406 21.387 19.314 26.767 24.887 1.36 6.157-3.434 4.86-3.63-.518-23.526-17.693-9.073-7.972-20.545-17.304h-1.36v1.814l4.73 6.935 25.017 37.59 1.296 11.536-1.814 3.76-6.481 2.268-7.13-1.297-14.647-20.544-15.1-23.138-12.185-20.739-1.49.843-7.194 77.448-3.37 3.953-7.778 2.981-6.48-4.925-3.436-7.972 3.435-15.749 4.148-20.544 3.37-16.333 3.046-20.285 1.815-6.74-.13-.454-1.49.194-15.295 20.999-23.267 31.433-18.406 19.702-4.407 1.75-7.648-3.954.713-7.064 4.277-6.286 25.47-32.405 15.36-20.092 9.917-11.6-.065-1.686h-.583L44.07 198.125l-12.055 1.555-5.185-4.86.648-7.972 2.463-2.593 20.35-13.999-.064.065Z";
export const MARK = [
  "M362 401L486 327L765 508V602L486 411L435 443V812L549 885L484 928L362 852Z",
  "M704 371L771 327L892 401V851L739 945L490 784V700L739 862L817 812V443Z",
  "M490 571L537 540L765 695V744L730 766L490 609Z",
];
const ICON = {
  plus: "M12 5v14M5 12h14", mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM6 11a6 6 0 0 0 12 0M12 17v4",
  chev: "M10 7l5 5-5 5", shield: "M12 3l8 3v6l-3 6-5 3-5-3-3-6V6zM4 3l16 18",
  branch: "M7 4v16M17 4v3l-4 5H7", folder: "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2z",
  close: "M6 6l12 12M18 6L6 18", back: "M14 7l-5 5 5 5", fwd: "M10 7l5 5-5 5",
};
let P2D;
const cache = new Map();
export const usePath2D = (c) => { P2D = c; };
const path = (d) => cache.get(d) ?? (cache.set(d, new P2D(d)), cache.get(d));

/** The official mark: flat, whole, never redrawn or bent. Placed by its centre and height. */
export function mark(ctx, x, y, h, color = IVORY) {
  ctx.save(); ctx.translate(x, y); ctx.scale(h / 618, h / 618); ctx.translate(-627, -636);
  ctx.fillStyle = color; for (const d of MARK) ctx.fill(path(d)); ctx.restore();
}
mark.strokes = MARK; mark.path = (d) => path(d);
export function icon(ctx, name, x, y, size, color, width = 1.8, turn = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(size / 24, size / 24); ctx.translate(-12, -12);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = "round"; ctx.stroke(path(ICON[name])); ctx.restore();
}
export function text(ctx, s, x, y, size, { w = 400, c = IVORY, align = "left", track = 0, tnum = false } = {}) {
  ctx.font = FONT(size, w); ctx.fillStyle = c; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = `${track}px`; ctx.fontVariantCaps = "normal";
  if (tnum) return digits(ctx, s, x, y, size, align);
  ctx.fillText(s, x, y); ctx.letterSpacing = "0px";
}
/** Numbers that run must not jitter: each figure sits in a cell of its own. */
function digits(ctx, s, x, y, size, align) {
  const cell = (ch) => (/[0-9]/.test(ch) ? size * 0.635 : ctx.measureText(ch).width + size * 0.02);
  const total = [...s].reduce((a, ch) => a + cell(ch), 0);
  let at = align === "right" ? x - total : align === "center" ? x - total / 2 : x;
  ctx.textAlign = "center";
  for (const ch of s) { const w = cell(ch); ctx.fillText(ch, at + w / 2, y); at += w; }
}

export const COMPOSER = { x: 360, y: 560, w: 720, h: 58, r: 29 };
export const BTN = { x: 1051, y: 589 };
export const HERO = { x: 720, y: 250, h: 56 };

export function hero(ctx) {
  text(ctx, "What are we building today?", 720, 320, 24, { w: 500, align: "center", track: -0.2 });
  icon(ctx, "folder", 703, 346, 15, MUTED); text(ctx, "nish", 716, 351, 14, { w: 500 });
  ctx.lineWidth = 1; ctx.strokeStyle = ivory(0.11); pill(ctx, 360.5, 392.5, 719, 65, 18); ctx.stroke();
  text(ctx, "Release notes, Beta 55", 378, 420, 15); text(ctx, "nish", 378, 440, 12.5, { c: MUTED });
  text(ctx, "5m ago", 1062, 430, 12.5, { c: MUTED, align: "right" });
}
export function chips(ctx) {
  const y = 514, box = "#1b1b1a";
  ctx.fillStyle = box; pill(ctx, 360, y, 181, 36, 18); ctx.fill();
  text(ctx, "Opus 5.6", 370, y + 22.7, 13, { w: 500 });
  ctx.save(); ctx.translate(431.4, y + 8); ctx.scale(20 / 257, 20 / 257); ctx.fillStyle = "#d97757"; ctx.fill(path(CLAUDE)); ctx.restore();
  text(ctx, "Medium", 461.4, y + 22.7, 13, { c: MUTED }); icon(ctx, "chev", 523.9, y + 18, 14, MUTED, 1.8, -Math.PI / 2);
  const chip = (x, w) => { ctx.fillStyle = box; pill(ctx, x, y, w, 36, 12); ctx.fill(); };
  chip(547, 36); icon(ctx, "shield", 565, y + 18, 16.5, RED);
  chip(1015.7, 64.3); icon(ctx, "folder", 1031.7, y + 18, 14, IVORY); text(ctx, "nish", 1043.7, y + 23, 14);
  chip(926.3, 83.4); icon(ctx, "branch", 942.2, y + 18, 14, IVORY); text(ctx, "master", 955.3, y + 23, 14);
}
/** The same chips over a composer of any size: the model and the shield hold to its left end, the branch and the folder to its right. */
export function chipsOver(ctx, b, o = 1, rise = 0) {
  if (o <= 0) return; const k = b.h / 58; for (const right of [0, 1]) { ctx.save(); ctx.globalAlpha *= o; ctx.translate(right ? b.x + b.w : b.x, b.y + rise * 40 * k); ctx.scale(k, k); ctx.translate(right ? -1080 : -360, -560); ctx.beginPath(); ctx.rect(right ? 920 : 350, 505, right ? 170 : 250, 50); ctx.clip(); chips(ctx); ctx.restore(); }
}
export function composerBox(ctx, x, y, w, h) {
  ctx.fillStyle = "#1f1f1e"; pill(ctx, x, y, w, h); ctx.fill();
  ctx.lineWidth = Math.max(1, h / 58); ctx.strokeStyle = "#343432"; pill(ctx, x + 0.5, y + 0.5, w - 1, h - 1); ctx.stroke();
}
export function pointer(ctx, x, y, s = 1, press = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s * press, s * press);
  const d = path("M0 0L0 21.5L5.4 16.6L8.9 24.6L12.6 23L9.2 15.2L16.6 15.2Z");
  ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 10 * s; ctx.shadowOffsetY = 3 * s;
  ctx.fillStyle = IVORY; ctx.fill(d); ctx.shadowColor = "transparent";
  ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.lineJoin = "round"; ctx.stroke(d); ctx.restore();
}
