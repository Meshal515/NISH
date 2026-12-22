# python3 tools/sketch.py : the storyboard, drawn in white pencil from the video's own frames (cache/clips/duel).
# Lines are the difference of two blurs, bent along the light; the shade is hatching, denser where the frame is brighter.
import cv2, numpy as np
D, W, H = "cache/clips/duel/", 1136, 640
# frame, centre x, centre y, width of the crop: the same shots as films/studio/footage.js
SHOTS = [(10, .5, .5, .96), (86, .48, .5, .93), (206, .45, .5, .85), (232, .5, .5, .88)]
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); rng = np.random.default_rng(4)
grain = cv2.GaussianBlur(rng.random((H, W)).astype(np.float32), (0, 0), 0.9); grain = np.clip((grain - grain.mean()) / grain.std() * .3 + .8, 0, 1)
def hatch(a, gap, wob): u = xx * np.cos(a) + yy * np.sin(a) + wob * np.sin(yy / 47 + xx / 83); return np.clip(1.25 - np.abs((u % gap) - gap / 2) * 1.15, 0, 1)
for i, (f, x, y, w) in enumerate(SHOTS):
    im = cv2.imread(D + f"{f:04d}.jpg"); h0, w0 = im.shape[:2]; cw = w * w0; ch = cw * 9 / 16; x0 = min(max(0, x * w0 - cw / 2), w0 - cw); y0 = min(max(0, y * h0 - ch / 2), h0 - ch)
    a = cv2.resize(im[int(y0):int(y0 + ch), int(x0):int(x0 + cw)], (W, H), interpolation=cv2.INTER_CUBIC); g = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY); g = cv2.createCLAHE(2.6, (5, 5)).apply(g)
    for _ in range(3): g = cv2.bilateralFilter(g, 9, 38, 7)
    v = g.astype(np.float32) / 255; line = 0
    for s, k in ((1.3, 22), (2.4, 15)): dog = cv2.GaussianBlur(v, (0, 0), s) - .985 * cv2.GaussianBlur(v, (0, 0), s * 1.6); line = np.maximum(line, np.clip((dog - .012) * k, 0, 1))
    tone = cv2.GaussianBlur(v, (0, 0), 3); shade = np.clip((tone - .42) * 2.4, 0, 1) * hatch(.95, 7, 2) * .5 + np.clip((tone - .66) * 3, 0, 1) * hatch(2.2, 7, 2) * .45
    p = np.clip(line * 1.5 + shade * 1.35, 0, 1) * grain; out = np.zeros((H, W, 4), np.uint8); out[..., :3] = (237, 243, 245); out[..., 3] = p * 255; cv2.imwrite(D + f"sketch{i}.png", out)
