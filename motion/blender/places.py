"""Three more places for the red figure: a wet street at night, a ring of light over a lake, a lantern in the snow.
   python blender/places.py <out dir> [scale] [names…]"""
import bpy, math, sys, os
import numpy as np
from mathutils import Vector
out, scale, only = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 1.0, sys.argv[3:]
rng = np.random.default_rng(7)
def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; r = sc.render; r.engine = "CYCLES"; c = sc.cycles; c.device = "CPU"; c.use_denoising = True; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.04; c.max_bounces = 5; c.samples = 40 if scale < 1 else 80; r.image_settings.file_format = "PNG"; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; return sc
def mat(name, colour=(0.5, 0.5, 0.5), rough=0.6, glow=0, metal=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = (*colour, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if glow: b.inputs["Emission Color"].default_value = (*colour, 1); b.inputs["Emission Strength"].default_value = glow
    return m
def world(sc, top, low, k=1.0):
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; N, L = w.node_tree.nodes, w.node_tree.links; bg = next(n for n in N if n.type == "BACKGROUND"); t = N.new("ShaderNodeTexCoord"); s = N.new("ShaderNodeSeparateXYZ"); r = N.new("ShaderNodeValToRGB"); L.new(t.outputs["Generated"], s.inputs[0]); L.new(s.outputs[2], r.inputs[0]); L.new(r.outputs[0], bg.inputs[0]); r.color_ramp.elements[0].color = (*low, 1); r.color_ramp.elements[1].color = (*top, 1); r.color_ramp.elements[1].position = 0.45; bg.inputs[1].default_value = k
def mesh(sc, name, V, F, m, smooth=True):
    d = bpy.data.meshes.new(name); d.from_pydata(V, [], F); d.polygons.foreach_set("use_smooth", np.full(len(F), smooth)); o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); d.materials.append(m); return o
def fog(sc, size, density, colour=(1, 1, 1), z=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, size[2] / 2 - 0.5)); o = bpy.context.object; o.scale = size; m = bpy.data.materials.new("fog"); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); a = t.nodes.new("ShaderNodeOutputMaterial"); v = t.nodes.new("ShaderNodeVolumeScatter"); v.inputs["Density"].default_value = density; v.inputs["Color"].default_value = (*colour, 1); v.inputs["Anisotropy"].default_value = 0.35; t.links.new(v.outputs[0], a.inputs["Volume"]); o.data.materials.append(m)
def figure(sc, at, wind=0.35, scarf=True, turn=0):
    q0 = np.linspace(0, 1, 600); pr = np.interp(q0, [0, 0.025, 0.09, 0.15, 0.2, 0.28, 0.55, 1], [0, 0.085, 0.142, 0.128, 0.14, 0.235, 0.33, 0.5]); k = np.hanning(29); pr = np.convolve(np.pad(np.concatenate([-pr[14:0:-1], pr]), (0, 14), mode="edge"), k / k.sum(), "valid")[-600:]; V, F, nu, nv = [], [], 160, 120
    for j in range(nv):
        q = j / (nv - 1); r = max(0, float(np.interp(q, q0, pr)))
        for i in range(nu): a = 2 * math.pi * i / nu; f = max(0, q - 0.2) ** 1.2; rr = r * (1 + f * (0.13 * math.sin(a * 9 + 2.3 * math.sin(a * 2) + q * 2.4) + 0.07 * math.sin(a * 17 + 1 + q * 3))); w = f ** 1.5 * wind * (1 + 0.6 * math.cos(a)); V.append((rr * math.cos(a) * 0.92 + w, rr * math.sin(a) * 1.08, 1.86 * (1 - q)))
    F = [(j * nu + i, (j + 1) * nu + i, (j + 1) * nu + (i + 1) % nu, j * nu + (i + 1) % nu) for j in range(nv - 1) for i in range(nu)]; red = mat("red", (0.6, 0.02, 0.012), 0.8); o = mesh(sc, "cloak", V, F, red); o.location = at; o.rotation_euler[2] = turn
    if scarf:
        V, n, w = [], 90, 10
        for i in range(n):
            q = i / (n - 1)
            for j in range(w): k = j / (w - 1) - 0.5; V.append((0.05 + q * 1.9, 0.12 * math.sin(q * 9) * q + 0.05 * math.sin(q * 14 + k * 3) * q, 1.58 + 0.14 * math.sin(q * 7.5) * (0.3 + q) - 0.35 * q * q + k * 0.26 * (1 - 0.35 * q)))
        s = mesh(sc, "scarf", V, [(i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1) for i in range(n - 1) for j in range(w - 1)], red); s.location = at; s.rotation_euler[2] = turn
def shoot(sc, name, eye, look, lens, size=(960, 540), stop=None):
    c = bpy.data.cameras.new(name); c.lens = lens; o = bpy.data.objects.new(name, c); o.location = eye; o.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat("-Z", "Y").to_euler(); sc.collection.objects.link(o); sc.camera = o; c.clip_end = 3000
    if stop: c.dof.use_dof = True; c.dof.focus_distance = (Vector(look) - Vector(eye)).length; c.dof.aperture_fstop = stop
    sc.render.resolution_x, sc.render.resolution_y = int(size[0] * scale), int(size[1] * scale); sc.render.filepath = os.path.join(os.path.abspath(out), name + ".png"); bpy.ops.render.render(write_still=True); print("made", name, flush=True)
def street():
    sc = fresh(); world(sc, (0.004, 0.007, 0.02), (0.02, 0.035, 0.09)); wall = mat("wall", (0.022, 0.026, 0.045), 0.7); lit = [mat("w%d" % i, c, 0.5, g) for i, (c, g) in enumerate([((1, 0.55, 0.22), 5), ((1, 0.72, 0.42), 3), ((0.35, 0.7, 1), 4)])]
    m = mat("road", (0.012, 0.013, 0.018), 0.14); t = m.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); z = t.nodes.new("ShaderNodeTexNoise"); z.inputs["Scale"].default_value = 1.4; z.inputs["Detail"].default_value = 5; r = t.nodes.new("ShaderNodeMapRange"); r.inputs[1].default_value = 0.42; r.inputs[2].default_value = 0.6; r.inputs[3].default_value = 0.03; r.inputs[4].default_value = 0.42; g = t.nodes.new("ShaderNodeNewGeometry"); t.links.new(g.outputs["Position"], z.inputs["Vector"]); t.links.new(z.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs["Roughness"]); mesh(sc, "road", [(-60, -30, 0), (60, -30, 0), (60, 200, 0), (-60, 200, 0)], [(0, 1, 2, 3)], m)
    BV, BF, W = [], [], [([], []) for _ in lit]
    for side in (-1, 1):
        y = -14
        while y < 130:
            d, h, x0 = rng.uniform(7, 13), rng.uniform(14, 44), side * rng.uniform(6.2, 7.4); a, b2 = sorted((x0, x0 + side * 14)); n = len(BV); BV += [(a, y, 0), (b2, y, 0), (b2, y + d, 0), (a, y + d, 0), (a, y, h), (b2, y, h), (b2, y + d, h), (a, y + d, h)]; BF += [(n, n + 1, n + 5, n + 4), (n + 1, n + 2, n + 6, n + 5), (n + 2, n + 3, n + 7, n + 6), (n + 3, n, n + 4, n + 7), (n + 4, n + 5, n + 6, n + 7)]
            for iz in range(int(h / 2.6)):
                for iy in range(int(d / 1.7)):
                    if rng.random() < 0.34: V, F = W[int(rng.choice(3, p=[0.55, 0.33, 0.12]))]; q = len(V); yy, zz, xx = y + 0.6 + iy * 1.7, 1.6 + iz * 2.6, x0 - side * 0.02; V += [(xx, yy, zz), (xx, yy + 0.95, zz), (xx, yy + 0.95, zz + 1.5), (xx, yy, zz + 1.5)]; F.append((q, q + 1, q + 2, q + 3))
            y += d + rng.uniform(0, 1.2)
    mesh(sc, "blocks", BV, BF, wall, False); [mesh(sc, "lit", V, F, lit[i], False) for i, (V, F) in enumerate(W) if F]
    for i, (x, y, z, h, c, g) in enumerate([(-5.9, 9, 3.4, 5.5, (1, 0.09, 0.22), 14), (5.9, 16, 4.6, 7, (0.1, 0.62, 1), 11), (-5.9, 27, 6, 6, (1, 0.45, 0.08), 12), (5.9, 38, 5, 9, (1, 0.1, 0.5), 11), (-5.9, 52, 8, 9, (0.15, 0.8, 0.9), 10)]): bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z)); o = bpy.context.object; o.scale = (0.12, 1.1, h); o.data.materials.append(mat("sign%d" % i, c, 0.4, g))
    L = bpy.data.lights.new("moon", "AREA"); L.energy = 2600; L.size = 6; L.color = (0.55, 0.7, 1); o = bpy.data.objects.new("moon", L); o.location = (0, 60, 26); o.rotation_euler = (Vector((0, 4, 0)) - Vector(o.location)).to_track_quat("-Z", "Y").to_euler(); sc.collection.objects.link(o)
    fog(sc, (40, 260, 60), 0.012, (0.75, 0.85, 1)); figure(sc, (0.2, 5, 0), 0.25, True, 0.5); shoot(sc, "street", (-0.7, -2.6, 0.55), (0.35, 6, 1.9), 26)
def ring():
    sc = fresh(); world(sc, (0.015, 0.03, 0.085), (0.26, 0.24, 0.36), 0.8); m = mat("lake", (0.01, 0.02, 0.035), 0.03); t = m.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); z = t.nodes.new("ShaderNodeTexNoise"); z.inputs["Scale"].default_value = 0.9; z.inputs["Detail"].default_value = 3; g = t.nodes.new("ShaderNodeNewGeometry"); bp = t.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.09; bp.inputs["Distance"].default_value = 0.12; t.links.new(g.outputs["Position"], z.inputs["Vector"]); t.links.new(z.outputs[0], bp.inputs["Height"]); t.links.new(bp.outputs[0], b.inputs["Normal"]); mesh(sc, "lake", [(-900, -60, 0), (900, -60, 0), (900, 900, 0), (-900, 900, 0)], [(0, 1, 2, 3)], m)
    bpy.ops.mesh.primitive_torus_add(major_radius=6.4, minor_radius=0.13, major_segments=200, minor_segments=20, location=(0, 26, 7.2), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(mat("light", (1, 0.6, 0.3), 0.4, 9))
    rock = mat("rock", (0.05, 0.06, 0.1), 0.95)
    for k, (dist, hh) in enumerate([(230, 46), (400, 90)]):
        n = 260; xs = np.linspace(-520, 520, n); hs = np.zeros(n); amp = hh
        for o in range(7): f = 2 ** o * 5; hs += amp * np.abs(np.interp(xs / 1040 * f + rng.random() * 9, np.arange(-f - 20, f + 30), rng.random(2 * f + 50) * 2 - 1)); amp *= 0.5
        V = [(x, dist, -2) for x in xs] + [(x, dist + 30, h * 0.8) for x, h in zip(xs, hs)]; mesh(sc, "hill", V, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], rock)
    fog(sc, (900, 900, 50), 0.0016, (0.75, 0.8, 1)); V = [(math.cos(a) * r, math.sin(a) * r * 0.8, z) for r, z in ((0.01, 0.12), (1.0, 0.1), (1.5, -0.1)) for a in np.linspace(0, 2 * math.pi, 40, endpoint=False)]; o = mesh(sc, "stone", V, [(k * 40 + i, (k + 1) * 40 + i, (k + 1) * 40 + (i + 1) % 40, k * 40 + (i + 1) % 40) for k in range(2) for i in range(40)], rock); o.location = (0, 6, 0); figure(sc, (0, 6, 0.1), 0.3, True, 0.2); shoot(sc, "ring", (0, -7.5, 1.5), (0, 26, 6.1), 30)
def snow():
    sc = fresh(); world(sc, (0.03, 0.06, 0.16), (0.1, 0.17, 0.32), 0.9); n = 220; a = np.linspace(-40, 40, n); X, Y = np.meshgrid(a, a + 24, indexing="ij"); Z = 0.35 * np.sin(X * 0.31 + 1) * np.cos(Y * 0.23) + 0.12 * np.sin(X * 0.9 + Y * 0.7); ht = lambda x, y: 0.35 * math.sin(x * 0.31 + 1) * math.cos(y * 0.23) + 0.12 * math.sin(x * 0.9 + y * 0.7); i = np.arange(n * n).reshape(n, n); mesh(sc, "snow", np.stack([X, Y, Z], -1).reshape(-1, 3).tolist(), np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4).tolist(), mat("snow", (0.78, 0.84, 0.95), 0.65))
    trunk = mat("trunk", (0.025, 0.022, 0.03), 0.9); needle = mat("needle", (0.035, 0.06, 0.075), 0.95); white = mat("white", (0.75, 0.82, 0.95), 0.7); T = []
    for k in range(95):
        x, y = rng.uniform(-24, 24), rng.uniform(3, 50)
        if abs(x) < 2.6 + y * 0.03 and y < 26: continue
        T.append((x, y))
    for x, y in T:
        h = rng.uniform(7, 14); z = ht(x, y); bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.17, radius2=0.03, depth=h, location=(x, y, z + h / 2)); bpy.context.object.data.materials.append(trunk)
        for j in range(9):
            q = j / 9; r = (1 - q) * h * 0.2 + 0.12; zz = z + h * (0.2 + 0.8 * q); V = [(0, 0, 0.55 + r * 0.5)] + [(math.cos(b) * r * (1 if s % 2 else 0.72), math.sin(b) * r * (1 if s % 2 else 0.72), -0.12 * r) for s, b in enumerate(np.linspace(0, 2 * math.pi, 22, endpoint=False) + rng.random())]; F = [(0, s + 1, (s + 1) % 22 + 1) for s in range(22)]; o = mesh(sc, "bough", V, F, needle, False); o.location = (x, y, zz); c = mesh(sc, "cap", [(p[0] * 0.72, p[1] * 0.72, p[2] * 0.78 + 0.13) for p in V], F, white); c.location = (x, y, zz + 0.04)
    figure(sc, (0.1, 9, ht(0.1, 9) - 0.05), 0.12, True, 0.3); lx, ly = -0.55, 8.7; bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=(lx, ly, ht(lx, ly) + 0.95)); bpy.context.object.data.materials.append(mat("lantern", (1, 0.55, 0.2), 0.4, 60)); L = bpy.data.lights.new("lamp", "POINT"); L.energy = 420; L.color = (1, 0.52, 0.2); L.shadow_soft_size = 0.12; o = bpy.data.objects.new("lamp", L); o.location = (lx - 0.1, ly - 0.15, ht(lx, ly) + 0.95); sc.collection.objects.link(o)
    M = bpy.data.lights.new("moon", "SUN"); M.energy = 0.9; M.color = (0.55, 0.7, 1); M.angle = 0.03; o = bpy.data.objects.new("moon", M); o.rotation_euler = (math.radians(58), 0, math.radians(38)); sc.collection.objects.link(o); fog(sc, (90, 110, 30), 0.009, (0.8, 0.88, 1)); shoot(sc, "snow", (0.5, -1.5, 1.35), (0, 9.5, 2.1), 30)
os.makedirs(out, exist_ok=True); [f() for f in (street, ring, snow) if not only or f.__name__ in only]
