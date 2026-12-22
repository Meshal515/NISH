// node tools/render.mjs <film dir> <out.mp4> [--from s --to s --scale 1 --max 40 --jobs 4]
// Splits the film between workers, blurs each frame by its own speed, lays the recordings in untouched.
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { Worker, isMainThread, workerData } from "node:worker_threads";
import { open, settle, shoot } from "./host.mjs";

if (!isMainThread) {
  const { dir, part, from, to, scale, max } = workerData, { film, createCanvas } = await open(dir), { W, H, FPS } = film;
  const c = createCanvas(W, H), ctx = c.getContext("2d", { willReadFrequently: true }), sum = new Float32Array(W * H * 4), id = ctx.createImageData(W, H);
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", FPS, "-i", "-", "-vf", `scale=${W * scale}:-2:out_color_matrix=bt709:out_range=tv,format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", scale < 1 ? "20" : "12", "-g", "30", "-threads", "1", part], { stdio: ["pipe", "inherit", "inherit"] });
  for (let f = from; f < to; f++) {
    settle(sum, shoot(film, ctx, sum, f / FPS, { max }), id.data, f);
    if (!ff.stdin.write(Buffer.from(id.data))) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end(); await new Promise((r, x) => ff.on("close", (c) => (c ? x(new Error("ffmpeg " + c)) : r())));
} else {
  const [, , dir, out, ...rest] = process.argv, opt = (k, d) => { const i = rest.indexOf("--" + k); return i < 0 ? d : Number(rest[i + 1]); };
  const { film, score } = await open(dir), { FPS, DUR } = film, jobs = opt("jobs", availableParallelism()), t0 = Date.now();
  const a = Math.round(opt("from", 0) * FPS), b = Math.round(opt("to", DUR) * FPS), tmp = mkdtempSync(join(resolve(out, ".."), ".render-"));
  const size = Math.max(10, Math.ceil((b - a) / (jobs * 5))), parts = [];
  for (let f = a; f < b; f += size) parts.push({ from: f, to: Math.min(b, f + size), part: join(tmp, `${String(parts.length).padStart(3, "0")}.mp4`) });
  const todo = [...parts];
  await Promise.all(Array.from({ length: jobs }, async () => { for (let p; (p = todo.shift()); ) await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { dir, scale: opt("scale", 1), max: opt("max", 40), ...p } }).on("error", no).on("exit", (c) => (c ? no(new Error("worker " + c)) : ok()))); }));
  writeFileSync(join(tmp, "list"), parts.map((p) => `file '${p.part}'`).join("\n"));
  if (rest.includes("--silent")) { execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(tmp, "list"), "-c", "copy", out], { stdio: "inherit" }); rmSync(tmp, { recursive: true }); console.log(`${out}: ${b - a} frames, silent, in ${((Date.now() - t0) / 1000).toFixed(0)}s`); process.exit(0); }
  // Sound: every recording at its own speed and level, only placed in time.
  const from = a / FPS, sounds = [...(score.VOICES ?? []).map((v) => ({ file: v.id + ".wav", at: v.at })), ...(score.SOUNDS ?? [])].map((s) => ({ ...s, path: resolve(dir, score.AUDIO ?? "audio", s.file) }));
  for (const s of sounds) if (!existsSync(s.path)) console.log(`left silent at ${s.at}s: ${s.file} is not in audio/`);
  const have = sounds.filter((s) => existsSync(s.path) && s.at >= from), len = (b - a) / FPS;
  if (!have.length) { execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(tmp, "list"), "-c", "copy", "-movflags", "+faststart", out], { stdio: "inherit" }); rmSync(tmp, { recursive: true }); console.log(`${out}: ${b - a} frames, no sound`); process.exit(0); }
  const inputs = have.flatMap((s) => ["-i", s.path]);
  const mix = have.map((s, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round((s.at - from) * 48000)}S:all=1[a${i}]`).join(";") + `;${have.map((_, i) => `[a${i}]`).join("")}amix=inputs=${have.length}:normalize=0,apad,atrim=0:${len}[a]`;
  const grade = opt("scale", 1) < 1 ? ["-c:v", "copy"] : ["-c:v", "libx264", "-preset", "slow", "-crf", "15", "-pix_fmt", "yuv420p"];
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(tmp, "list"), ...inputs, ...(have.length ? ["-filter_complex", mix, "-map", "0:v", "-map", "[a]", "-c:a", "aac", "-b:a", "320k"] : []), ...grade, "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart", "-t", String(len), out], { stdio: "inherit" });
  rmSync(tmp, { recursive: true }); console.log(`${out}: ${b - a} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
