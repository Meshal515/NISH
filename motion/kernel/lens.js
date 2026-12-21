// Node's side of the lens: textures from canvases, a camera from Blender (or from anywhere), frames out.
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import koffi from "koffi";
const src = new URL("./lens.c", import.meta.url).pathname, so = src.replace(/c$/, "so");
export function build() { if (!existsSync(so) || statSync(so).mtimeMs < statSync(src).mtimeMs) execFileSync("cc", ["-O3", "-march=native", "-ffast-math", "-shared", "-fPIC", "-o", so, src, "-lm"]); }
build();
const L = koffi.load(so), P = "void *";
const C = {
  tex_new: L.func("void *tex_new(int, int)"), tex_free: L.func("void tex_free(void *)"), tex_set: L.func("tex_set", "void", [P, P]),
  quads: L.func("lens_quads", "void", [P, "int", "int", "float", "int", P, P, P]), clear: L.func("lens_clear", "void", [P, P, "int"]), add: L.func("lens_add", "void", [P, P, "int"]), bytes: L.func("lens_bytes", "void", [P, P, "float", "int"]),
};
export class Texture {
  constructor(w, h) { this.w = w; this.h = h; this.ptr = C.tex_new(w, h); }
  /** Takes what the canvas holds now. napi canvas keeps premultiplied RGBA, which is what the lens wants. */
  set(canvas) { C.tex_set(this.ptr, canvas.data()); return this; }
  free() { C.tex_free(this.ptr); }
}
/**
 * cam: { m: 16 numbers, camera to world, Blender's way (looks along -z, y up), f: focal in widths of the frame,
 * focus: distance that is sharp, lens: radius of the glass in world units }
 */
export function toCamera(cam, p, dx = 0, dy = 0) {
  const m = cam.m, x = p[0] - m[3], y = p[1] - m[7], z = p[2] - m[11];
  const cx = m[0] * x + m[4] * y + m[8] * z, cy = m[1] * x + m[5] * y + m[9] * z, cz = -(m[2] * x + m[6] * y + m[10] * z);
  // A point off the lens axis sees the focal plane in the same place, and everything else displaced.
  const k = cz / cam.focus; return [cx - dx * (1 - k), -(cy - dy * (1 - k)), cz];
}
export const project = (cam, p, W, H) => { const [x, y, z] = toCamera(cam, p); return [W / 2 + (cam.f * W * x) / z, H / 2 + (cam.f * W * y) / z, z]; };

export class Lens {
  constructor(W, H) { this.W = W; this.H = H; this.n = W * H * 4; this.fb = new Float32Array(this.n); this.sum = new Float32Array(this.n); this.shots = 0; }
  begin() { this.sum.fill(0); this.shots = 0; }
  /** One instant seen from one point of the lens. quads: [{ p: 4 corners from top left clockwise, tex, light, flat,
   * color, alpha, uv, soft: pixels between two neighbouring exposures, so blur stays smooth instead of strobing }] */
  expose(cam, quads, bg, i = 0, n = 1) {
    const r = Math.sqrt((i + 0.5) / n) * (cam.lens ?? 0), a = i * 2.399963, dx = Math.cos(a) * r, dy = Math.sin(a) * r;
    const jx = (((i * 0.754877666 + 0.5) % 1) - 0.5) / (cam.f * this.W), jy = (((i * 0.569840296 + 0.5) % 1) - 0.5) / (cam.f * this.W); // sub-pixel, smooth edges
    const list = quads.filter((q) => (q.alpha ?? 1) > 0.002).map((q) => { const v = q.p.map((p) => toCamera(cam, p, dx, dy)); return { q, v, z: (v[0][2] + v[1][2] + v[2][2] + v[3][2]) / 4 }; }).filter((o) => o.v.some((c) => c[2] > 0.05)).sort((s, t) => (t.q.over ?? 0) < (s.q.over ?? 0) ? 1 : (t.q.over ?? 0) > (s.q.over ?? 0) ? -1 : t.z - s.z);
    C.clear(this.fb, bg, this.n); const N = list.length;
    if (N) {
      const V = new Float32Array(N * 20), M = new Float32Array(N * 10), T = new BigUint64Array(N), U = [0, 0, 1, 0, 1, 1, 0, 1];
      list.forEach(({ q, v }, k) => { const u = q.uv ?? U; for (let c = 0; c < 4; c++) { const z = v[c][2]; V.set([v[c][0] + jx * z, v[c][1] + jy * z, z, u[2 * c], u[2 * c + 1]], k * 20 + c * 5); } M.set([q.light ?? 1, q.flat ?? 0, q.alpha ?? 1, ...(q.color ?? [245, 243, 237]), ...(q.fog ?? [8, 8, 8]), Math.log2(Math.max(1, q.soft ?? 1))], k * 10); T[k] = q.tex ? BigInt(koffi.address(q.tex.ptr)) : 0n; });
      C.quads(this.fb, this.W, this.H, cam.f * this.W, N, V, T, M);
    }
    C.add(this.sum, this.fb, this.n); this.shots++;
  }
  /** The finished picture, into a canvas ImageData. */
  develop(id) { C.bytes(new Uint8Array(id.data.buffer, id.data.byteOffset, id.data.length), this.sum, 1 / Math.max(1, this.shots), this.n); return id; }
}
