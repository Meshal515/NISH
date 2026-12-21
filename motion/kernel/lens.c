// The camera's glass: textured quads in true perspective, summed over many instants and many points of the
// lens. That one sum is motion blur, depth of field and smooth edges together, the way film does it.
// cc -O3 -march=native -ffast-math -shared -fPIC -o lens.so lens.c -lm
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define MIPS 12
typedef struct { int w, h, n; uint8_t *px[MIPS]; int mw[MIPS], mh[MIPS]; } Tex;

Tex *tex_new(int w, int h) {
  Tex *t = calloc(1, sizeof *t); t->w = w; t->h = h;
  while (t->n < MIPS && w > 0 && h > 0) {
    t->px[t->n] = malloc((size_t)w * h * 4); t->mw[t->n] = w; t->mh[t->n] = h; t->n++;
    if (w == 1 && h == 1) break; w = w > 1 ? w / 2 : 1; h = h > 1 ? h / 2 : 1;
  }
  return t;
}
void tex_free(Tex *t) { for (int i = 0; i < t->n; i++) free(t->px[i]); free(t); }
// px: premultiplied RGBA
void tex_set(Tex *t, const uint8_t *px) {
  memcpy(t->px[0], px, (size_t)t->w * t->h * 4);
  for (int l = 1; l < t->n; l++) {
    const uint8_t *s = t->px[l - 1]; int sw = t->mw[l - 1], sh = t->mh[l - 1], w = t->mw[l], h = t->mh[l]; uint8_t *d = t->px[l];
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
      int x0 = 2 * x < sw ? 2 * x : sw - 1, x1 = x0 + 1 < sw ? x0 + 1 : x0, y0 = 2 * y < sh ? 2 * y : sh - 1, y1 = y0 + 1 < sh ? y0 + 1 : y0;
      const uint8_t *a = s + 4 * (y0 * sw + x0), *b = s + 4 * (y0 * sw + x1), *c = s + 4 * (y1 * sw + x0), *e = s + 4 * (y1 * sw + x1);
      for (int k = 0; k < 4; k++) d[4 * (y * w + x) + k] = (a[k] + b[k] + c[k] + e[k] + 2) >> 2;
    }
  }
}
static inline void bilinear(const Tex *t, int l, float u, float v, float *o) {
  int w = t->mw[l], h = t->mh[l]; float x = u * w - .5f, y = v * h - .5f; x = x < 0 ? 0 : x > w - 1 ? w - 1 : x; y = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
  int xi = (int)x, yi = (int)y, x1 = xi + 1 < w ? xi + 1 : xi, y1 = yi + 1 < h ? yi + 1 : yi; float fx = x - xi, fy = y - yi; const uint8_t *p = t->px[l];
  const uint8_t *a = p + 4 * (yi * w + xi), *b = p + 4 * (yi * w + x1), *c = p + 4 * (y1 * w + xi), *d = p + 4 * (y1 * w + x1);
  float wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wc = (1 - fx) * fy, wd = fx * fy;
  for (int k = 0; k < 4; k++) o[k] = a[k] * wa + b[k] * wb + c[k] * wc + d[k] * wd;
}
typedef struct { float x, y, z, u, v; } V; // camera space, z forward

static void tri(float *fb, int W, int H, const Tex *t, const V *p, float f, const float *mat) {
  float sx[3], sy[3], iw[3], uw[3], vw[3];
  for (int i = 0; i < 3; i++) { iw[i] = 1 / p[i].z; sx[i] = W * .5f + f * p[i].x * iw[i]; sy[i] = H * .5f + f * p[i].y * iw[i]; uw[i] = p[i].u * iw[i]; vw[i] = p[i].v * iw[i]; }
  float area = (sx[1] - sx[0]) * (sy[2] - sy[0]) - (sx[2] - sx[0]) * (sy[1] - sy[0]); if (fabsf(area) < 1e-6f) return; float ia = 1 / area;
  float x0 = fminf(sx[0], fminf(sx[1], sx[2])), x1 = fmaxf(sx[0], fmaxf(sx[1], sx[2])), y0 = fminf(sy[0], fminf(sy[1], sy[2])), y1 = fmaxf(sy[0], fmaxf(sy[1], sy[2]));
  if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) return;
  int ya = (int)fmaxf(0, floorf(y0)), yb = (int)fminf(H - 1, ceilf(y1)), xa = (int)fmaxf(0, floorf(x0)), xb = (int)fminf(W - 1, ceilf(x1));
#define GRAD(q, gx, gy) float gx = ((q[1] - q[0]) * (sy[2] - sy[0]) - (q[2] - q[0]) * (sy[1] - sy[0])) * ia, gy = ((q[2] - q[0]) * (sx[1] - sx[0]) - (q[1] - q[0]) * (sx[2] - sx[0])) * ia;
  GRAD(iw, ix, iy) GRAD(uw, ux, uy) GRAD(vw, vx, vy)
  float light = mat[0], flat = mat[1], alpha = mat[2]; const float *fc = mat + 3, *fog = mat + 6; int cw = area > 0;
  for (int y = ya; y <= yb; y++) {
    float py = y + .5f, lo = xa, hi = xb + 1;
    for (int e = 0; e < 3; e++) { // the span where all three edges agree
      int n = (e + 1) % 3; float ex = sx[n] - sx[e], ey = sy[n] - sy[e], c0 = ex * (py - sy[e]) + ey * sx[e]; if (!cw) { ey = -ey; c0 = -c0; } // inside: c0 - ey*x >= 0
      if (ey > 0) { float m = c0 / ey; if (m < hi) hi = m; } else if (ey < 0) { float m = c0 / ey; if (m > lo) lo = m; } else if (c0 < 0) hi = lo;
    }
    int a = (int)ceilf(lo - .5f), b = (int)ceilf(hi - .5f) - 1; if (a < xa) a = xa; if (b > xb) b = xb; if (a > b) continue;
    float dx = a + .5f - sx[0], dy = py - sy[0], q = iw[0] + ix * dx + iy * dy, s = uw[0] + ux * dx + uy * dy, r = vw[0] + vx * dx + vy * dy; float *o = fb + 4 * (y * W + a);
    float lod = 0; int l0 = 0; float lf = 0;
    if (t) { float z = 1 / q, u = s * z, v = r * z, a1 = (ux - u * ix) * z * t->w, a2 = (vx - v * ix) * z * t->h, b1 = (uy - u * iy) * z * t->w, b2 = (vy - v * iy) * z * t->h; float d = fmaxf(a1 * a1 + a2 * a2, b1 * b1 + b2 * b2); lod = .5f * log2f(d + 1e-9f) - .35f + mat[9]; if (lod < 0) lod = 0; if (lod > t->n - 1.001f) lod = t->n - 1.001f; l0 = (int)lod; lf = lod - l0; }
    for (int x = a; x <= b; x++, o += 4, q += ix, s += ux, r += vx) {
      float c[4] = {255, 255, 255, 255};
      if (t && flat < 1) { float z = 1 / q; bilinear(t, l0, s * z, r * z, c); if (lf > .02f && l0 + 1 < t->n) { float g[4]; bilinear(t, l0 + 1, s * z, r * z, g); for (int k = 0; k < 4; k++) c[k] += (g[k] - c[k]) * lf; } }
      float al = c[3] * (1 / 255.f), k = al * alpha;
      for (int j = 0; j < 3; j++) { float col = c[j] * light + fog[j] * al * (1 - light); if (flat > 0) col += (fc[j] * al - col) * flat; o[j] += col * alpha - o[j] * k; }
    }
  }
}
// quads: per quad 20 floats = four corners (x y z u v) in camera space. mats: 10 floats. order: back to front.
void lens_quads(float *fb, int W, int H, float f, int n, const float *quads, Tex **tex, const float *mats) {
  const float NEAR = .05f;
  for (int i = 0; i < n; i++) {
    V in[4], out[8]; memcpy(in, quads + 20 * i, sizeof in); int m = 0;
    for (int k = 0; k < 4; k++) { V a = in[k], b = in[(k + 1) & 3]; int ia = a.z > NEAR, ib = b.z > NEAR; if (ia) out[m++] = a; if (ia != ib) { float s = (NEAR - a.z) / (b.z - a.z); out[m++] = (V){a.x + (b.x - a.x) * s, a.y + (b.y - a.y) * s, NEAR + 1e-4f, a.u + (b.u - a.u) * s, a.v + (b.v - a.v) * s}; } }
    for (int k = 2; k < m; k++) { V t[3] = {out[0], out[k - 1], out[k]}; tri(fb, W, H, tex[i], t, f, mats + 10 * i); }
  }
}
void lens_clear(float *fb, const uint8_t *bg, int n) { for (int i = 0; i < n; i++) fb[i] = bg[i]; }
void lens_add(float *sum, const float *fb, int n) { for (int i = 0; i < n; i++) sum[i] += fb[i]; }
void lens_scale(float *sum, float k, int n) { for (int i = 0; i < n; i++) sum[i] *= k; }
void lens_bytes(uint8_t *out, const float *sum, float k, int n) { for (int i = 0; i < n; i += 4) { for (int j = 0; j < 3; j++) { float v = sum[i + j] * k + .5f; out[i + j] = v < 0 ? 0 : v > 255 ? 255 : (uint8_t)v; } out[i + 3] = 255; } }
