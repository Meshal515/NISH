"""Six shapes of one NISH, then faster than anyone can ask, then the word they make.
Every panel, card and piece is an object with its own keys. 1 unit = 100 page pixels; the page is 12.8 x 7.2 at z = 0.
The composer is the one object that is never replaced."""
import sys, os, json, math, random; sys.path.insert(0, os.path.dirname(__file__))
from rig import *
HERE = os.path.dirname(os.path.abspath(__file__)); MOTION = os.path.dirname(HERE); J = json.load(open(f"{MOTION}/films/freedom/shapes.json"))
F, D, START, END = 1.5, 19.2, 34.3, J["dur"]
X, Y = (lambda x: (x - 640) / 100), (lambda y: (360 - y) / 100)
ARRIVE, OUT, POP = [0.08, 0.72, 0.16, 1], [0.62, 0, 0.88, 0.5], [0.12, 0.7, 0.2, 1]
R = random.Random(7); things, CARD = [], [(-6.4, 3.6), (6.4, 3.6), (6.4, -3.6), (-6.4, -3.6)]
STUDIO = dict(id="studio", composer=[320, 618.7, 640, 52], panels=[[0, 0, 500, 84], [0, 84, 324, 408], [324, 84, 628, 408], [952, 84, 328, 408], [0, 492, 1280, 108]])
# What the eye is taken to in each shape: page point, how close, and from which side
LOOK = dict(study=(850, 290, 1.34, 9, 4), repo=(960, 400, 1.36, -10, 5), design=(690, 300, 1.42, 8, -4), code=(760, 330, 1.3, -9, 6), write=(840, 300, 1.36, 8, 4), desk=(330, 400, 1.36, -9, 5))

def rect(s, name, x, y, w, h, kind, **k):
    img = k.pop("image", None) or (f"{MOTION}/cache/{k['page']}/0150.jpg" if k.get("page") else None)
    o = picture(s, name, img, w / 100, h / 100, (X(x + w / 2), Y(y + h / 2), 0), uv=k.get("uv", (0, 0, 1, 1))); o.rotation_mode = "XYZ"
    things.append(dict(o=o, name=name, kind=kind, w=w / 100, h=h / 100, **k)); return o
def keys(o, **c): # x=, y=, z=, rx=, ry=, rz= and any property of the object
    for n, ks in c.items():
        if n in "xyz": animate(o, "location", "xyz".index(n), ks)
        elif n in ("rx", "ry", "rz"): animate(o, "rotation_euler", "xyz".index(n[1]), [(k[0], math.radians(k[1]), *k[2:]) for k in ks])
        else: animate(o, f'["{n}"]', None, ks)

def panels(s, shape, prev, A, B):
    """Panels are dealt out from behind the composer and leave past the camera, nearest first."""
    cx, cy = shape["composer"][0] + shape["composer"][2] / 2, shape["composer"][1]; P = sorted(enumerate(shape["panels"]), key=lambda p: math.hypot(p[1][0] + p[1][2] / 2 - cx, p[1][1] + p[1][3] / 2 - cy)); n = len(P)
    for k, (j, (x, y, w, h, *radius)) in enumerate(P):
        o = rect(s, f"{shape['id']} {j + 1}", x, y, w, h, "panel", page=shape["id"], uv=[x / 1280, y / 720, (x + w) / 1280, (y + h) / 720], radius=(radius or [0])[0], on=(A or START) - 0.02, off=B + 0.75)
        hx, hy = o.location[0], o.location[1]; dx, dy = hx / 6.4, hy / 3.6; side = 1 if hx > X(cx) else -1; tilt = R.uniform(0.7, 1.2)
        zk, xk, yk, rx, ry = [], [], [], [], []
        if A is not None:
            e = A + 0.05 + 0.055 * k; z0 = -9 - 2.2 * k
            zk = [(e, z0), (e + 0.46, 0.34, ARRIVE), (e + 0.86, 0, [0.35, 0, 0.3, 1])]; xk = [(e, X(cx) * 0.6 + hx * 0.7), (e + 0.56, hx, [0.2, 0.55, 0.14, 1])]; yk = [(e, hy - 5.2), (e + 0.5, hy, [0.12, 0.8, 0.2, 1])]
            rx = [(e, -34 * tilt), (e + 0.62, 0, ARRIVE)]; ry = [(e + 0.02, 30 * side * tilt), (e + 0.7, 0, ARRIVE)]
        q = B - 0.03 + 0.035 * (n - 1 - k); at = lambda ks, v: ks + [(q, v)] if not ks or q > ks[-1][0] else ks
        lane = (0.35 + abs(dx)) * (1 if dx >= 0 else -1)
        keys(o, z=at(zk, 0) + [(q + 0.4, 25, OUT)], x=at(xk, hx) + [(q + 0.4, hx + 19 * lane, [0.7, 0.05, 0.9, 0.6])], y=at(yk, hy) + [(q + 0.4, hy + 9 * dy + 1.5, OUT)], ry=at(ry, 0) + [(q + 0.4, -46 * (1 if dx >= 0 else -1), OUT)], rx=at(rx, 0) + [(q + 0.4, 12 * tilt, OUT)])

def ground(s, name, prev, A, B, colour):
    """The next shape's floor opens out of the composer the request was sent from."""
    x, y, w, h = prev; o = rect(s, f"ground {name}", x, y, w, h, "ground", on=A - 0.01, off=B + 0.8, color=colour); o.location[2] = -0.9
    keys(o, wide=[(A - 0.01, 1), (A + 0.46, 4600 / w, [0.6, 0, 0.3, 1])], tall=[(A - 0.01, 0.9), (A + 0.42, 2700 / h, [0.5, 0, 0.24, 1])])

def build(s):
    shapes = J["shapes"]; hops = J["hops"]; wall = J["wall"]; cut = [x["at"] for x in shapes] + [hops[0]]
    panels(s, STUDIO, None, None, cut[0]); chain = [STUDIO] + shapes; END_C = [330, 640, 620, 54]
    for i, sh in enumerate(shapes): c = [int(v) for v in sh["bg"][4:-1].split(",")]; ground(s, sh["id"], chain[i]["composer"], cut[i], cut[i + 1], c); panels(s, sh, chain[i], cut[i], cut[i + 1])
    ground(s, "finale", shapes[-1]["composer"], cut[-1], END, [8, 8, 8])
    # the composer: place, height and width each on a curve of their own, so it swings instead of sliding
    c = rect(s, "composer", *STUDIO["composer"][:2], 100, 100, "composer", on=START, off=wall + 1.6); xs, ys, zs, ws, rz = [], [], [], [], []
    route = chain + [dict(composer=END_C)]
    for i, sh in enumerate(route):
        x, y, w, h = sh["composer"]; mx, my = X(x + w / 2), Y(y + h / 2)
        if i == 0: xs, ys, zs, ws, rz = [(START, mx)], [(START, my)], [(START, 0)], [(START, w)], [(START, 0)]; continue
        a = cut[i - 1]; px = xs[-1][1]; lean = max(-1, min(1, (mx - px) / 4)); xs += [(a, px), (a + 0.6, mx, "whip")]; ys += [(a, ys[-1][1]), (a + 0.52, my, [0.3, 0, 0.1, 1])]; ws += [(a + 0.05, ws[-1][1]), (a + 0.46, w + (12 if w > ws[-1][1] else -12), [0.5, 0, 0.15, 1]), (a + 0.74, w, [0.4, 0, 0.4, 1])]
        zs += [(a - 0.06, 0), (a, -0.28, "land"), (a + 0.26, 1.7, [0.3, 0, 0.3, 1]), (a + 0.7, 0, [0.4, 0, 0.12, 1])]; rz += [(a, 0), (a + 0.24, -5 * lean, [0.4, 0, 0.4, 1]), (a + 0.74, 0, [0.3, 0, 0.12, 1])]
    go = wall + 0.42 # the last request is sent: the composer draws itself in, up to where the mark will stand
    zs += [(go - 0.07, 0), (go, -0.3, "land"), (go + 0.5, 0, "land")]; ws += [(go, ws[-1][1]), (go + 0.42, 54, "whip")]; ys += [(go + 0.1, ys[-1][1]), (go + 0.72, Y(253.3), [0.62, 0, 0.1, 1])]; xs += [(go, xs[-1][1]), (go + 0.5, 0, "glide")]
    keys(c, x=xs, y=ys, z=zs, rz=rz, width=ws)
    # cards: each lands in front of the last, which falls back into its place on the wall
    P = [dict(q=[(X(p[0] / 1.5), Y(p[1] / 1.5)) for p in q]) for q in J["pieces"]]; N = len(P); cols, rows = 7, N // 7
    for p in P: p["c"] = (sum(v[0] for v in p["q"]) / 4, sum(v[1] for v in p["q"]) / 4)
    P.sort(key=lambda p: p["c"][0]); letters = [sorted(P[i * rows:(i + 1) * rows], key=lambda p: -p["c"][1]) for i in range(cols)]
    slots = [(i, j) for i in range(cols) for j in range(rows)]; order = sorted(slots, key=lambda s: math.hypot((s[0] - 3) * 1.4, s[1] - (rows - 1) / 2) + R.uniform(0, 2.2)); far = -118
    for k, (i, j) in enumerate(order):
        p = letters[i][j]; sx, sy = (i - 3) * 13.5, ((rows - 1) / 2 - j) * 7.95; h = hops[k] if k < len(hops) - 1 else None; first = h if h is not None else wall - 0.62 + 0.012 * (k - len(hops))
        o = rect(s, f"card {k + 1:02d}", 0, 0, 1280, 720, "card", image=f"{MOTION}/cache/variants/{k % J['variants']:02d}.png", variant=k % J["variants"], on=first - 0.02, off=END)
        o.shape_key_add(name="Screen"); w = o.shape_key_add(name="Word"); ring = [3, 2, 1, 0] # mesh runs from bottom left, pieces from top left
        for v, n in enumerate(ring): w.data[v].co = (p["q"][n][0] - p["c"][0], p["q"][n][1] - p["c"][1], 0)
        things[-1]["word"] = [[a - p["c"][0], b - p["c"][1]] for a, b in p["q"]]; side = -1 if k % 2 else 1; xs, ys, zs, rx, ry = [], [], [], [], []
        if h is not None:
            gap = hops[k + 1] - h; q = min(0.3, gap * 1.1 + 0.03); back = h + max(gap, 0.05) + 0.02; up = [0.7, -0.5, 0.15][k % 3]
            xs = [(h, 11 * side), (h + q, 0, POP), (back, 0), (back + 0.72, sx, [0.45, 0, 0.12, 1])]; ys = [(h, 5 * up), (h + q, 0, POP), (back, 0), (back + 0.66, sy, [0.3, 0, 0.12, 1])]; zs = [(h, 9), (h + q, 0, POP), (back, 0), (back + 0.78, far, [0.42, 0, 0.1, 1])]
            ry = [(h, -52 * side), (h + q * 1.1, 0, POP), (back, 0), (back + 0.3, 14 * side, "glide"), (back + 0.8, 0, "glide")]; rx = [(h, 14 * up), (h + q, 0, POP)]
            if k == len(hops) - 2: xs, ys, zs = xs[:-1] + [(back + 0.4, sx, "travel")], ys[:-1] + [(back + 0.4, sy, "travel")], zs[:-1] + [(back + 0.42, far, "travel")]
        else: e = first; xs = [(e, sx * 1.7), (e + 0.7, sx, ARRIVE)]; ys = [(e, sy * 1.9), (e + 0.66, sy, ARRIVE)]; zs = [(e, 26), (e + 0.72, far, [0.2, 0.4, 0.12, 1])]; ry = [(e, 40 * side), (e + 0.72, 0, "travel")]; rx = [(e, 0)]
        # the wall becomes the word: column by column a letter, each piece turning over once on its way
        g = go + 0.03 + abs(i - 3) * 0.05 + j * 0.028 + R.uniform(0, 0.05); l = g + 0.98; cx, cy = p["c"]; turn = 180 * (1 if (i + j) % 2 else -1)
        xs += [(g, sx), (l - 0.04, cx, [0.5, 0, 0.14, 1])]; ys += [(g, sy), (l, cy + 0.0, [0.42, 0, 0.1, 1])]; zs += [(g - 0.1, far), (g, far - 5, [0.4, 0, 0.6, 1]), (l - 0.06, 0.42, [0.5, 0, 0.12, 0.98]), (l + 0.3, 0, [0.4, 0, 0.3, 1])]
        rx += [(g, 0), (l - 0.08, turn * 2, [0.36, 0, 0.14, 1])]; ry += [(g, 0), (g + 0.4, R.uniform(-30, 30), "glide"), (l - 0.05, 0, "glide")]
        keys(o, x=xs, y=ys, z=zs, rx=rx, ry=ry, flat=[(g + 0.16, 0), (g + 0.56, 1, "glide")], word=[(g + 0.08, 0), (l - 0.1, 1, [0.5, 0, 0.12, 1])])
        kb = w; d = kb.driver_add("value").driver; d.type = "AVERAGE"; v = d.variables.new(); v.targets[0].id = o; v.targets[0].data_path = '["word"]'
    m = rect(s, "mark", 640 - 100, 253.3 - 100, 200, 200, "mark", on=go + 0.6, off=END); keys(m, size=[(go + 0.6, 0.27), (go + 0.76, 1.07, [0.3, 0, 0.3, 1]), (go + 1.12, 1, [0.4, 0, 0.3, 1])])
    # the camera
    t = empty(s, "Target"); o = empty(s, "Orbit", t, "ARROWS"); cam = camera(s, "Camera", o, F * 1920); o.rotation_mode = "YXZ"; xs, ys, zs, ry, rx = [(START, 640)], [(START, 360)], [(START, 1)], [(START, 0)], [(START, 0)]
    first = STUDIO["composer"]; a = cut[0]; xs += [(a - 0.95, 640), (a - 0.1, 640, "travel")]; ys += [(a - 0.95, 360), (a - 0.1, 446, "travel")]; zs += [(a - 0.95, 1), (a - 0.05, 1.3, "travel")]; rx += [(a - 0.9, 0), (a - 0.1, 7, "travel")]; ry += [(a - 0.9, 0), (a - 0.05, -5, "travel")]
    for i, sh in enumerate(shapes):
        A, B = cut[i], cut[i + 1]; lx, ly, ls, yaw, pit = LOOK[sh["id"]]; c = sh["composer"]; ccx = 640 + (c[0] + c[2] / 2 - 640) * 0.72; ccy = 360 + (c[1] - 360) * 0.6; inside = lambda v, s, full: max(full / 2 / s, min(full - full / 2 / s, v)); lx, ly, ccx, ccy = inside(lx, ls, 1280), inside(ly, ls, 720), inside(ccx, 1.4, 1280), inside(ccy, 1.36, 720); r = 1 if i < 4 else 0.86
        xs += [(A + 0.5 * r, 640, "whip"), (A + 1.12 * r, lx, "glide"), (B - 0.78 * r, lx + (640 - lx) * 0.05, "drift"), (B - 0.12, ccx, "travel")]; ys += [(A + 0.46 * r, 360, "whip"), (A + 1.2 * r, ly, "glide"), (B - 0.8 * r, ly, "drift"), (B - 0.16, ccy, "travel")]
        zs += [(A + 0.4 * r, 0.93, [0.5, 0, 0.2, 1]), (A + 1.16 * r, ls, "glide"), (B - 0.8 * r, ls * 1.035, "drift"), (B - 0.1, 1.42, "travel")]; ry += [(A + 0.52 * r, -yaw * 0.3, "glide"), (A + 1.24 * r, yaw, "glide"), (B - 0.74 * r, yaw * 0.7, "drift"), (B - 0.06, -yaw * 0.55, "travel")]; rx += [(A + 0.5 * r, 0, "glide"), (A + 1.2 * r, pit, "glide"), (B - 0.76 * r, pit * 0.8, "drift"), (B - 0.1, 6, "travel")]
    h = hops[0]; xs += [(h + 0.5, 640, "whip")]; ys += [(h + 0.46, 360, "whip")]; zs += [(h + 0.45, 0.96, "travel"), (wall, 0.9, "drift"), (wall + 0.4, 0.93, "drift"), (go + 1.0, 1, "travel")]; ry += [(h + 0.5, 4, "glide"), (wall - 0.5, -1.7, "drift"), (go, -1.1, "drift"), (go + 0.95, 0, "travel")]; rx += [(h + 0.5, 0, "glide"), (wall - 0.4, 1.2, "drift"), (go, 0.9, "drift"), (go + 0.9, 0, "travel")]
    animate(t, "location", 0, [(k[0], X(k[1]), *k[2:]) for k in xs]); animate(t, "location", 1, [(k[0], Y(k[1]), *k[2:]) for k in ys]); animate(cam, "location", 2, [(k[0], D / k[1], *k[2:]) for k in zs])
    animate(o, "rotation_euler", 1, [(k[0], -math.radians(k[1]), *k[2:]) for k in ry]); animate(o, "rotation_euler", 0, [(k[0], math.radians(k[1]), *k[2:]) for k in rx]); s.frame_start, s.frame_end = round(START * FPS), round(END * FPS)
    return t, o, cam

def remember(): # the plan of every object travels with it, so the file can be baked without this script's build
    for th in things: th["o"]["plan"] = json.dumps({k: v for k, v in th.items() if k != "o"})
def recall():
    things[:] = [dict(json.loads(o["plan"]), o=o) for o in sorted((o for o in bpy.data.objects if "plan" in o.keys()), key=lambda o: o["order"])]; return bpy.data.objects["Target"], bpy.data.objects["Orbit"], bpy.data.objects["Camera"]
def bake(t, o, cam, out, fps=120):
    def sampler(ob, path, i, rest):
        try: c = curve(ob, path, i)
        except (StopIteration, AttributeError): return lambda s: rest
        return lambda s: c.evaluate(s * FPS)
    objs = []
    for th in things:
        ob = th["o"]; f = [sampler(ob, "location", i, ob.location[i]) for i in range(3)] + [sampler(ob, "rotation_euler", i, 0) for i in range(3)]; extra = [n for n in ("wide", "tall", "width", "flat", "word", "size") if n in ob.keys()]; f += [sampler(ob, f'["{n}"]', 0, 0) for n in extra]
        a, b = max(START, th["on"]), min(END, th["off"]); n = round((b - a) * fps) + 2; still = [g(b) for g in f]; rows = []
        for i in range(n): rows.append([round(g(a + i / fps), 4) for g in f])
        while len(rows) > 2 and rows[-1] == rows[-2]: rows.pop() # nothing moves any more
        objs.append({**{k: v for k, v in th.items() if k not in ("o",)}, "on": a, "off": b, "extra": extra, "rows": rows})
    c = [sampler(t, "location", 0, 0), sampler(t, "location", 1, 0), sampler(cam, "location", 2, D), sampler(o, "rotation_euler", 0, 0), sampler(o, "rotation_euler", 1, 0)]
    json.dump({"fps": fps, "start": START, "end": END, "f": F, "go": J["wall"] + 0.42, "camera": [[round(g(START + i / fps), 5) for g in c] for i in range(round((END - START) * fps) + 2)], "objects": objs}, open(out, "w"), separators=(",", ":"))
if __name__ == "__main__":
    s = reset(); s.name = "Six shapes and the word"; r = build(s); remember(); [th["o"].__setitem__("order", i) for i, th in enumerate(things)]; bake(*r, f"{MOTION}/films/freedom/worlds-motion.json")
    bpy.ops.wm.save_as_mainfile(filepath=f"{HERE}/worlds.blend"); print(len(things), "objects")
