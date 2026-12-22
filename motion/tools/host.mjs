// Loads a film into Node: fonts, voices, canvas. Shared by every tool.
import { createCanvas, GlobalFonts, loadImage, Path2D } from "@napi-rs/canvas";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
export const ROOT = resolve(import.meta.dirname, "..");
export async function open(dir) {
  for (const [f, n] of [["Inter.ttf", "Inter"], ["Mono.woff2", "Mono"], ["Serif.woff2", "Serif"], ["SerifItalic.woff2", "Serif"]]) GlobalFonts.registerFromPath(resolve(ROOT, "fonts", f), n);
  const film = await import(pathToFileURL(resolve(dir, "film.js")));
  const score = existsSync(resolve(dir, "score.js")) ? await import(pathToFileURL(resolve(dir, "score.js"))) : {};
  const json = (f) => JSON.parse(readFileSync(resolve(dir, score.AUDIO ?? "audio", f), "utf8"));
  if (existsSync(resolve(dir, "score.edits.json"))) film.setTracks?.({ ...score.TRACKS, ...JSON.parse(readFileSync(resolve(dir, "score.edits.json"), "utf8")) });
  const plates = {}; for (const [k, f] of Object.entries(film.PLATES ?? {})) if (existsSync(resolve(ROOT, f))) plates[k] = await loadImage(resolve(ROOT, f));
  film.load?.({ plates, Path2D, canvas: createCanvas, voices: Object.fromEntries((score.VOICES ?? []).map((v) => [v.id, json(v.id + ".json")])), words: score.VOICES ? json("words.json") : {} });
  return { film, score, createCanvas };
}
/** One finished frame: sub-frames across the shutter, averaged, more of them the faster things move. */
export function shoot(film, ctx, sum, t, { shutter = film.SHUTTER ?? 1, max = 40, min = 1 } = {}) {
  const { W, H, FPS } = film, d = shutter / FPS;
  const a = film.probe?.(t - d / 2), b = film.probe?.(t + d / 2); let far = a ? 0 : 26;
  if (a) for (let i = 0; i < a.length; i += 2) far = Math.max(far, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1]));
  if (!Number.isFinite(far)) throw new Error(`probe() must return the same numbers of points at every moment (t=${t})`);
  const n = Math.max(min, Math.min(max, far < 0.6 ? 1 : Math.ceil(far / 2.2) + 1));
  sum.fill(0);
  for (let k = 0; k < n; k++) {
    ctx.save(); film.draw(ctx, Math.max(0, Math.min(film.DUR, n === 1 ? t : t - d / 2 + (d * (k + 0.5)) / n))); ctx.restore();
    const px = ctx.getImageData(0, 0, W, H).data;
    for (let i = 0; i < sum.length; i++) sum[i] += px[i];
  }
  return n;
}
/** Averages, and breaks up banding in the dark gradients with fixed one-level noise. */
export function settle(sum, n, out, frame) {
  let s = (frame * 7919 + 1) | 0;
  for (let i = 0; i < sum.length; i += 4) {
    s = (Math.imul(s, 1103515245) + 12345) | 0; const r = ((s >>> 16) & 255) / 255 - 0.5;
    out[i] = sum[i] / n + r + 0.5; out[i + 1] = sum[i + 1] / n + r + 0.5; out[i + 2] = sum[i + 2] / n + r + 0.5; out[i + 3] = 255;
  }
}
