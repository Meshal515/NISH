// node tools/shoot-worlds.mjs <out dir> <fps|times t,t,..> [from to]: photographs blender/worlds.blend, as baked, through the lens.
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { Lens, project, Texture } from "../kernel/lens.js";
import * as UI from "../films/freedom/app-ui.js";
import { ROOT, open } from "./host.mjs";
const [, , out, what, a, z, part] = process.argv, JOBS = 4, W = 1920, H = 1080, FPS = 60, SHUTTER = 0.62;
const M = JSON.parse(readFileSync(`${ROOT}/films/freedom/worlds-motion.json`)), P = JSON.parse(readFileSync(`${ROOT}/films/freedom/shapes.json`));
const times = what === "60" ? Array.from({ length: Math.round((+z - +a) * FPS) }, (_, i) => Math.round(+a * FPS) + i) : what.split(",").map((t) => Math.round(+t * FPS));
if (what === "60" && part === undefined) {
  mkdirSync(out, { recursive: true }); const t0 = Date.now(); await Promise.all(Array.from({ length: JOBS }, (_, k) => new Promise((ok, no) => spawn(process.execPath, [process.argv[1], out, what, a, z, k], { stdio: "inherit" }).on("exit", (c) => (c ? no(new Error("part " + k)) : ok()))))); console.log(`worlds: ${times.length} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} else {
  await open(`${ROOT}/films/freedom`); const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), land = (p) => 1 - (1 - clamp(p)) ** 4;
  const row = (R, x) => { const i = Math.max(0, Math.min(R.length - 1, Math.floor(x))), j = Math.min(R.length - 1, i + 1), f = clamp(x - i); return R[i].map((v, k) => v * (1 - f) + R[j][k] * f); };
  const spin = ([rx, ry, rz], [x, y, z]) => { let c = Math.cos(rx), s = Math.sin(rx); [y, z] = [y * c - z * s, y * s + z * c]; c = Math.cos(ry); s = Math.sin(ry); [x, z] = [x * c + z * s, -x * s + z * c]; c = Math.cos(rz); s = Math.sin(rz); return [x * c - y * s, x * s + y * c, z]; };
  // Orbit turns YXZ, the lens sits on its z: camera to world
  const camera = (t) => { const [tx, ty, d, rx, ry] = row(M.camera, (t - M.start) * M.fps), turn = (v) => { let [x, y, z] = v, c = Math.cos(ry), s = Math.sin(ry); [x, z] = [x * c + z * s, -x * s + z * c]; c = Math.cos(rx); s = Math.sin(rx); return [x, y * c - z * s, y * s + z * c]; }, X = turn([1, 0, 0]), Y = turn([0, 1, 0]), Z = turn([0, 0, 1]); return { m: [X[0], Y[0], Z[0], tx + Z[0] * d, X[1], Y[1], Z[1], ty + Z[1] * d, X[2], Y[2], Z[2], Z[2] * d], f: M.f, focus: d, lens: 0.018 }; };
  const OVER = { ground: 0, grid: 1, panel: 2, leaving: 3, card: 2, mark: 5, composer: 4 };
  const corners = (o, t) => {
    const r = row(o.rows, (t - o.on) * M.fps), e = Object.fromEntries(o.extra.map((n, i) => [n, r[6 + i]])); let w = o.w / 2, h = o.h / 2, q;
    if (o.kind === "ground") { w *= e.wide; h *= e.tall; } if (o.kind === "mark") { w *= e.size; h *= e.size; } if (o.kind === "composer") { w = CW / 200; h = CH / 200; }
    q = [[-w, h], [w, h], [w, -h], [-w, -h]]; if (o.word) q = q.map((p, i) => [p[0] + (o.word[i][0] - p[0]) * e.word, p[1] + (o.word[i][1] - p[1]) * e.word]);
    return { e, p: q.map(([x, y]) => { const v = spin(r.slice(3, 6), [x, y, 0]); return [v[0] + r[0], v[1] + r[1], v[2] + r[2]]; }) };
  };
  // pictures, taken once and kept while they are needed
  const kept = new Map(), take = async (file) => { if (kept.has(file)) { const v = kept.get(file); kept.delete(file); kept.set(file, v); return v; } const im = await loadImage(file), c = createCanvas(im.width, im.height); c.getContext("2d").drawImage(im, 0, 0); const tex = new Texture(im.width, im.height).set(c); kept.set(file, tex); if (kept.size > 48) { const [k, v] = kept.entries().next().value; v.free(); kept.delete(k); } return tex; };
  // a panel is its own piece of the page, with the page's own round corners
  const pages = new Map(), cuts = new Map(), cut = async (o, file) => {
    if (!pages.has(file)) { pages.set(file, await loadImage(file)); if (pages.size > 6) pages.delete(pages.keys().next().value); }
    const im = pages.get(file), [a, b, d, e] = o.uv, w = Math.round((d - a) * im.width), h = Math.round((e - b) * im.height), r = o.radius * (im.width / 1280); let k = cuts.get(o.name); if (!k) { const c = createCanvas(w, h); cuts.set(o.name, (k = { c, x: c.getContext("2d"), tex: new Texture(w, h), file: "" })); }
    if (k.file !== file) { k.file = file; k.x.clearRect(0, 0, w, h); k.x.save(); k.x.beginPath(); k.x.roundRect(0, 0, w, h, r); k.x.clip(); k.x.drawImage(im, -a * im.width, -b * im.height); k.x.restore(); k.tex.set(k.c); } return k.tex;
  };
  const CW = 760, CH = 78, K = 3, cc = createCanvas(CW * K, CH * K), cx = cc.getContext("2d"), ct = new Texture(CW * K, CH * K);
  const asks = P.shapes.map((s, i) => ({ text: s.ask, from: s.at - [0.98, 0.95, 1.12, 0.92, 0.86, 0.84][i], to: s.at - 0.2, send: s.at, ph: P.shapes[i - 1]?.ph ?? "Listening" }));
  asks.push({ text: "One conversation. Infinite possibilities.", from: P.hops[0] - 0.86, to: P.hops[0] - 0.12, send: M.go, ph: P.shapes.at(-1).ph });
  function composer(t, width) {
    cx.setTransform(K, 0, 0, K, 0, 0); cx.clearRect(0, 0, CW, CH); const h = 52 + 2 * land((t - P.shapes[0].at) / 0.4), x = (CW - width) / 2, y = (CH - h) / 2, cy = CH / 2, k = asks.findIndex((q) => t < q.send), q = asks[k], last = asks[k < 0 ? asks.length - 1 : k - 1], done = q ? 0 : clamp((t - M.go) / 0.3), small = clamp((width - 60) / 90);
    cx.shadowColor = "rgba(8,8,8,.34)"; cx.shadowBlur = 9 * K; cx.shadowOffsetY = 4 * K; cx.fillStyle = "#1f1f1e"; cx.beginPath(); cx.roundRect(x, y, width, h, h / 2); cx.fill(); cx.shadowColor = "transparent"; cx.lineWidth = 1; cx.strokeStyle = "#343432"; cx.beginPath(); cx.roundRect(x + 0.5, y + 0.5, width - 1, h - 1, h / 2); cx.stroke();
    cx.save(); cx.beginPath(); cx.roundRect(x, y, width, h, h / 2); cx.clip(); cx.globalAlpha = small; cx.fillStyle = UI.ivory(0.065); cx.beginPath(); cx.arc(x + 27, cy, 21, 0, 7); cx.fill(); UI.icon(cx, "plus", x + 27, cy, 20, UI.IVORY);
    // what was asked leaves upward as the answer comes in; the next ask is typed by a person
    if (last && t - last.send < 0.3) { const g = clamp((t - last.send) / 0.2); cx.globalAlpha = small * (1 - g); UI.text(cx, last.text, x + 60, cy + 5.4 - 22 * g * g, fit(last.text, width), {}); }
    if (q) {
      const n = q.text.length, u = clamp((t - q.from) / (q.to - q.from)), i = t < q.from ? 0 : Math.min(n, Math.floor(u * n) + 1), size = fit(q.text, width), g = k ? land((t - last.send - 0.3) / 0.4) : 1;
      if (!i) { cx.globalAlpha = small * g; k ? UI.text(cx, q.ph, x + 60, cy + 5.4 + (1 - g) * 12, 15.5, { c: UI.MUTED }) : UI.text(cx, q.ph, x + 59.2, cy + 6.3, 17.93, { c: UI.MUTED }); }
      else { cx.globalAlpha = small; UI.text(cx, q.text.slice(0, i), x + 60, cy + 5.4, size); cx.font = UI.FONT(size); const w = cx.measureText(q.text.slice(0, i)).width; if (t < q.to + 0.1 || (t * 1.1) % 1 < 0.55) { cx.fillStyle = UI.CORAL; cx.beginPath(); cx.roundRect(x + 61 + w, cy - 10, 1.7, 20, 1); cx.fill(); } }
      const on = i > 0 ? clamp((t - q.from) / 0.12) : 0, m = (a, b) => Math.round(a + (b - a) * on), pr = Math.exp(-(((t - q.send + 0.02) / 0.05) ** 2)), r = 21 * (1 - 0.12 * pr); cx.globalAlpha = small; cx.fillStyle = `rgb(${m(56, 232)},${m(56, 146)},${m(54, 124)})`; cx.beginPath(); cx.arc(x + width - 27, cy, r, 0, 7); cx.fill(); if (!k && on < 1) { cx.globalAlpha = small * (1 - on); UI.icon(cx, "close", x + width - 27, cy, 17, UI.IVORY); cx.globalAlpha = small * on; } arrow(x + width - 27, cy, on ? "#0b0a08" : UI.MUTED);
    } else { cx.globalAlpha = 1 - done; cx.fillStyle = "#e8927c"; cx.beginPath(); cx.arc(x + width - 27, cy, 21, 0, 7); cx.fill(); arrow(x + width - 27, cy, "#0b0a08"); }
    cx.restore(); ct.set(cc);
  }
  const fit = (s, width) => { cx.font = UI.FONT(15.5); return Math.min(15.5, (15.5 * (width - 122)) / cx.measureText(s).width); }, arrow = (x, y, c) => { cx.strokeStyle = c; cx.lineWidth = 1.9; cx.lineCap = cx.lineJoin = "round"; cx.beginPath(); cx.moveTo(x, y + 6); cx.lineTo(x, y - 5); cx.moveTo(x - 5, y); cx.lineTo(x, y - 5); cx.lineTo(x + 5, y); cx.stroke(); };
  const mt = (() => { const c = createCanvas(900, 900); UI.mark(c.getContext("2d"), 450, 450, 900 * (190 / 300)); return new Texture(900, 900).set(c); })();
  const lens = new Lens(W, H), c = createCanvas(W, H), x = c.getContext("2d", { willReadFrequently: true }), id = x.createImageData(W, H);
  // the film's own room, with the light the studio was left in
  x.fillStyle = UI.INK; x.fillRect(0, 0, W, H); { const g = x.createRadialGradient(960, 330, 0, 960, 330, 980); g.addColorStop(0, UI.ivory(0.041)); g.addColorStop(0.45, UI.ivory(0.0143)); g.addColorStop(1, UI.ivory(0)); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  const bg0 = new Uint8Array(x.getImageData(0, 0, W, H).data);
  for (const [i, f] of times.entries()) {
    if (part !== undefined && i % JOBS !== +part) continue;
    const t = f / FPS, live = M.objects.filter((o) => t >= o.on && t <= o.off), half = SHUTTER / FPS / 2, tex = new Map(), next = P.shapes.findIndex((s) => t < s.at), floor = live.filter((o) => o.kind === "ground");
    for (const o of live) {
      if (o.kind === "panel") { const s = P.shapes.find((s) => s.id === o.page); tex.set(o, await cut(o, s ? `${ROOT}/cache/${s.id}/${String(Math.max(0, Math.min(Math.round(s.dur * 60) - 1, Math.round((t - s.at - 0.16) * 60)))).padStart(4, "0")}.jpg` : `${ROOT}/cache/studio.png`)); }
      if (o.kind === "card") tex.set(o, await take(`${ROOT}/cache/variants/${String(o.variant).padStart(2, "0")}.png`));
      if (o.kind === "composer") { composer(t, corners(o, t).e.width); tex.set(o, ct); } if (o.kind === "mark") tex.set(o, mt);
    }
    // how far anything on screen travels while the shutter is open decides how many moments make the frame
    let far = 0; const A = camera(t - half), B = camera(t + half); for (const o of live) { if (o.kind === "ground") continue; const p = corners(o, t - half).p, q = corners(o, t + half).p; for (let j = 0; j < 4; j++) { const u = project(A, p[j], W, H), v = project(B, q[j], W, H); if (u[2] > 2 && v[2] > 2 && Math.abs(u[0] - 960) < 1900 && Math.abs(u[1] - 540) < 1200) far = Math.max(far, Math.hypot(u[0] - v[0], u[1] - v[1])); } }
    const n = Math.max(10, Math.min(72, Math.ceil(far / 6))), step = far / n; lens.begin();
    for (let k = 0; k < n; k++) {
      const s = t + ((k + 0.5) / n - 0.5) * 2 * half, quads = live.map((o) => { const { p, e } = corners(o, s), ex = o.kind === "panel" && s > o.off - 0.8; return { p, tex: tex.get(o), over: OVER[ex ? "leaving" : o.kind], soft: Math.max(1, step * 0.9), flat: o.kind === "ground" ? 1 : e.flat ?? 0, color: o.color, on: o.on }; });
      quads.sort((a, b) => a.on - b.on); quads.forEach((q, i) => { if (q.over === 0) q.over = i * 0.001; }); lens.expose(camera(s), quads, bg0, k, n);
    }
    lens.develop(id); x.putImageData(id, 0, 0); label(x, floor.at(-1), t);
    writeFileSync(what === "60" ? `${out}/${String(f).padStart(5, "0")}.jpg` : `${out}-${String(i).padStart(2, "0")}.png`, what === "60" ? c.toBuffer("image/jpeg", 97) : c.toBuffer("image/png"));
  }
  function label(x, g, t) { const k = clamp((t - P.shapes[0].at) / 0.2) * (1 - clamp((t - M.go) / 0.4)); if (k > 0) { x.fillStyle = `rgba(8,8,8,${0.86 * k})`; x.beginPath(); x.roundRect(1424, 37, 452, 43, 21.5); x.fill(); } UI.text(x, "FREEDOM CONCEPT · NOT SHIPPED", 1856, 66, 21, { w: 500, c: UI.ivory(0.72 + 0.2 * k), align: "right", track: 1 }); }
}
