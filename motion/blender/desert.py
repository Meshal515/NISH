"""One desert, one figure in red, nine cameras. The footage inside NISH's film shape, and the picture behind NISH's new look.
   python blender/desert.py <out dir> [scale] [names…]"""
import bpy, math, sys, os
import numpy as np
from mathutils import Vector
out, scale, only = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 1.0, sys.argv[3:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
rng = np.random.default_rng(4); G = rng.random((64, 64))
def noise(x, y):
    i, j = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x - i, y - j; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v); g = lambda a, b: G[a % 64, b % 64]
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v
def dune(x, y, L, H, seed, skew=0.74):
    w = x + 0.42 * L * (noise(x / L * 0.55 + seed, y / L * 0.45) - 0.5) * 2 + 0.5 * L * (noise(x / L * 0.2 + 9 + seed, y / L * 0.23) - 0.5) * 2 + y * 0.22
    p = (w / L) % 1.0; up = p < skew; h = np.where(up, np.sin(p / skew * math.pi / 2) ** 1.7, np.cos((p - skew) / (1 - skew) * math.pi / 2) ** 1.05)
    return H * h * (0.35 + 0.95 * noise(x / L * 0.42 + 3 + seed, y / L * 0.36 + 5))
def ground(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float); far = np.clip((np.hypot(x, y) - 60) / 240, 0, 1)
    return dune(x, y, 46, 7.5, 1) + dune(x + 13, y, 17, 1.0, 4) * 0.7 + dune(x, y, 130, 26, 7) * far
def sheet(n, size, hole=0):
    a = np.linspace(-1, 1, n); a = np.sign(a) * np.abs(a) ** 1.9 * size; X, Y = np.meshgrid(a, a, indexing="ij"); Z = ground(X, Y); v = np.stack([X, Y, Z], -1).reshape(-1, 3); i = np.arange(n * n).reshape(n, n); f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    m = bpy.data.meshes.new("sand"); m.from_pydata(v.tolist(), [], f.tolist()); m.polygons.foreach_set("use_smooth", np.ones(len(f), bool)); o = bpy.data.objects.new("sand", m); sc.collection.objects.link(o); return o
def material(name, colour, rough, build=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = (*colour, 1); b.inputs["Roughness"].default_value = rough
    if build: build(m.node_tree, b)
    return m
def sandy(t, b):
    N = t.nodes; g = N.new("ShaderNodeNewGeometry"); w = N.new("ShaderNodeTexWave"); w.wave_type = "BANDS"; w.bands_direction = "X"; w.inputs["Scale"].default_value = 2.6; w.inputs["Distortion"].default_value = 5.5; w.inputs["Detail"].default_value = 2.5; w.inputs["Detail Scale"].default_value = 0.55
    z = N.new("ShaderNodeTexNoise"); z.inputs["Scale"].default_value = 60; bp = N.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.32; bp.inputs["Distance"].default_value = 0.05; b2 = N.new("ShaderNodeBump"); b2.inputs["Strength"].default_value = 0.12; b2.inputs["Distance"].default_value = 0.01
    L = t.links; L.new(g.outputs["Position"], w.inputs["Vector"]); L.new(g.outputs["Position"], z.inputs["Vector"]); L.new(w.outputs["Fac"], bp.inputs["Height"]); L.new(z.outputs[0], b2.inputs["Height"]); L.new(bp.outputs[0], b2.inputs["Normal"]); L.new(b2.outputs[0], b.inputs["Normal"])
sand = sheet(1000, 900); sand.data.materials.append(material("sand", (0.62, 0.33, 0.16), 0.9, sandy))
# the figure: a hooded cloak in the wind, on the nearest crest
best = max(((float(ground(x, 0.0)), x) for x in np.linspace(-20, 20, 400))); fx, fz = best[1], best[0]
def cloak():
    nu, nv = 200, 160; V, F = [], []; qs = np.linspace(0, 1, 600); prof = np.interp(qs, [0, 0.025, 0.09, 0.15, 0.2, 0.28, 0.55, 1], [0.0, 0.085, 0.142, 0.128, 0.14, 0.235, 0.33, 0.52]); prof = np.convolve(np.pad(np.concatenate([-prof[14:0:-1], prof]), (0, 14), mode="edge"), np.hanning(29) / np.hanning(29).sum(), "valid")[-600:]
    for j in range(nv):
        q = j / (nv - 1); z = 1.86 * (1 - q) ** 1.0; r = max(0.0, float(np.interp(q, qs, prof)))
        for i in range(nu):
            a = 2 * math.pi * i / nu; fold = max(0, q - 0.2) ** 1.2; rr = r * (1 + fold * (0.13 * math.sin(a * 9 + 2.3 * math.sin(a * 2) + q * 2.4) + 0.07 * math.sin(a * 17 + 1 + q * 3))); wind = fold ** 1.5 * (0.62 + 0.4 * math.cos(a) + 0.1 * math.sin(a * 5 + q * 6))
            V.append((rr * math.cos(a) * 0.92 + wind * 0.95 + (0.05 if q < 0.16 else 0), rr * math.sin(a) * 1.08 + 0.05 * math.sin(q * 7) * fold, z + wind * 0.16))
    for j in range(nv - 1):
        for i in range(nu): k = (i + 1) % nu; F.append((j * nu + i, (j + 1) * nu + i, (j + 1) * nu + k, j * nu + k))
    m = bpy.data.meshes.new("cloak"); m.from_pydata(V, [], F); m.polygons.foreach_set("use_smooth", np.ones(len(F), bool)); o = bpy.data.objects.new("cloak", m); sc.collection.objects.link(o); return o
def weave(t, b):
    N, L = t.nodes, t.links; z = N.new("ShaderNodeTexNoise"); z.inputs["Scale"].default_value = 220; bp = N.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.25; bp.inputs["Distance"].default_value = 0.004; L.new(z.outputs[0], bp.inputs["Height"]); L.new(bp.outputs[0], b.inputs["Normal"])
red = material("wool", (0.55, 0.018, 0.012), 0.82, weave); c = cloak(); c.data.materials.append(red); c.location = (fx, 0, fz - 0.06)
def scarf(n=120, w=12):
    V, F = [], []
    for i in range(n):
        q = i / (n - 1); x = 0.05 + q * 2.7; y = 0.12 * math.sin(q * 9) * q + 0.02; z = 1.58 + 0.16 * math.sin(q * 7.5) * (0.3 + q) - 0.32 * q * q
        for j in range(w): k = j / (w - 1) - 0.5; V.append((x, y + 0.05 * math.sin(q * 14 + k * 3) * q, z + k * 0.26 * (1 - 0.35 * q) + 0.05 * math.sin(q * 17 + k * 5) * q))
    for i in range(n - 1):
        for j in range(w - 1): F.append((i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1))
    m = bpy.data.meshes.new("scarf"); m.from_pydata(V, [], F); m.polygons.foreach_set("use_smooth", np.ones(len(F), bool)); o = bpy.data.objects.new("scarf", m); sc.collection.objects.link(o); return o
s = scarf(); s.data.materials.append(red); s.location = c.location
# footsteps up the windward side
for k in range(26):
    x = fx - 0.7 - k * 0.62; y = 0.15 * (-1) ** k + 0.02 * k; bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.14, location=(x, y, float(ground(x, y)) - 0.045)); o = bpy.context.object; o.scale = (1.35, 0.72, 0.42); o.data.materials.append(sand.data.materials[0])
# dusk: a low sun behind, and a sky that knows where it is
sun_dir = Vector((math.cos(math.radians(112)), math.sin(math.radians(112)), math.tan(math.radians(7.5)))).normalized()
L = bpy.data.lights.new("sun", "SUN"); L.energy = 5.2; L.angle = 0.02; L.color = (1.0, 0.56, 0.27); lo = bpy.data.objects.new("sun", L); lo.rotation_euler = sun_dir.to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(lo)
wd = bpy.data.worlds.new("dusk"); sc.world = wd; wd.use_nodes = True; T = wd.node_tree; N, K = T.nodes, T.links; bg = next(n for n in N if n.type == "BACKGROUND"); tc = N.new("ShaderNodeTexCoord"); sx = N.new("ShaderNodeSeparateXYZ"); K.new(tc.outputs["Generated"], sx.inputs[0]); rp = N.new("ShaderNodeValToRGB"); K.new(sx.outputs[2], rp.inputs[0]); e = rp.color_ramp.elements
for p, col in [(0.0, (1.0, 0.42, 0.2)), (0.07, (0.86, 0.33, 0.27)), (0.17, (0.42, 0.23, 0.36)), (0.36, (0.115, 0.13, 0.33)), (1.0, (0.02, 0.035, 0.13))]:
    k = e[0] if p == 0 else e[-1] if p == 1 else e.new(p); k.position = p; k.color = (*col, 1)
dt = N.new("ShaderNodeVectorMath"); dt.operation = "DOT_PRODUCT"; dt.inputs[1].default_value = sun_dir; K.new(tc.outputs["Generated"], dt.inputs[0]); pw = N.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 26; mxn = N.new("ShaderNodeMath"); mxn.operation = "MAXIMUM"; mxn.inputs[1].default_value = 0; K.new(dt.outputs["Value"], mxn.inputs[0]); K.new(mxn.outputs[0], pw.inputs[0])
gl = N.new("ShaderNodeVectorMath"); gl.operation = "SCALE"; gl.inputs[0].default_value = (1.5, 0.72, 0.3); K.new(pw.outputs[0], gl.inputs["Scale"]); ad = N.new("ShaderNodeVectorMath"); ad.operation = "ADD"; K.new(rp.outputs[0], ad.inputs[0]); K.new(gl.outputs[0], ad.inputs[1]); K.new(ad.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 0.75
P = Vector((fx, 0, fz + 1.0))
def camera(name, off, look=(0, 0, 0), lens=35, roll=0, blur=None, size=(960, 540), clear=0.4):
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.clip_end = 4000; o = bpy.data.objects.new(name, cd); p = P + Vector(off); p.z = max(p.z, float(ground(p.x, p.y)) + clear); o.location = p; q = (P + Vector(look) - p).to_track_quat("-Z", "Y"); o.rotation_euler = q.to_euler(); o.rotation_euler.rotate_axis("Z", math.radians(roll)); sc.collection.objects.link(o)
    if blur: cd.dof.use_dof = True; cd.dof.focus_distance = (P - p).length; cd.dof.aperture_fstop = blur
    return o, size
SHOTS = {"crane": ((-4, -13, 6.5), (0, 0, 0.6), 30), "crash": ((-2.6, -3.1, 0.85), (0.45, 0, 0.45), 58, 0, 1.6), "orbit": ((8.5, -7.5, 1.4), (0, 0, 0.3), 50, 0, 2.2), "low": ((-2.1, -3.4, -0.75), (0, 0, 0.35), 22), "top": ((0.6, -0.8, 13), (0.5, 0, 0), 38), "dolly": ((-15, -24, 5), (2, 0, 1), 110, 0, 4), "dutch": ((3.2, -5.2, 0.4), (0.4, 0, 0.35), 35, 17), "follow": ((-7.5, -1.6, 0.9), (2, 0, 0.5), 32, 0, 2.8)}
cams = {k: camera(k, *v) for k, v in SHOTS.items()}; cams["wide"] = camera("wide", (-16, -46, 9), (7, 0, 6.5), 27, size=(2560, 1440), clear=3)
r = sc.render; r.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.use_denoising = True; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.03; cy.max_bounces = 4; r.threads_mode = "AUTO"; r.use_persistent_data = True; r.image_settings.file_format = "PNG"; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = 0.15
os.makedirs(out, exist_ok=True)
for k, (o, size) in cams.items():
    if only and k not in only: continue
    sc.camera = o; r.resolution_x, r.resolution_y = int(size[0] * scale), int(size[1] * scale); cy.samples = 48 if scale < 1 else 72; r.filepath = os.path.join(os.path.abspath(out), k + ".png"); bpy.ops.render.render(write_still=True); print("made", k, flush=True)
