// node tools/still.mjs <film dir> <out.png> <t,t,...> [columns] [width]: finished frames, on one sheet if several.
import { writeFileSync } from "node:fs";
import { open, settle, shoot } from "./host.mjs";
const [, , dir, out, times, cols = "4", width] = process.argv;
const { film, createCanvas } = await open(dir), { W, H } = film;
const ts = times.includes(":") ? (([a, b, n]) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1)))(times.split(":").map(Number)) : times.split(",").map(Number);
const c = createCanvas(W, H), ctx = c.getContext("2d", { willReadFrequently: true }), sum = new Float32Array(W * H * 4), id = ctx.createImageData(W, H);
const k = ts.length === 1 ? 1 : (Number(width) || 640) / W, n = Math.min(Number(cols), ts.length), sheet = createCanvas(W * k * n, H * k * Math.ceil(ts.length / n)), s = sheet.getContext("2d");
ts.forEach((t, i) => {
  settle(sum, shoot(film, ctx, sum, t), id.data, i); ctx.putImageData(id, 0, 0);
  const x = (i % n) * W * k, y = Math.floor(i / n) * H * k; s.drawImage(c, x, y, W * k, H * k);
  if (ts.length > 1) { s.font = "500 15px Inter"; s.fillStyle = "#ff7a68"; s.fillText(t.toFixed(2), x + 8, y + H * k - 8); }
});
writeFileSync(out, sheet.toBuffer("image/png"));
