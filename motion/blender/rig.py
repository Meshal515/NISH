"""Curves for Blender's Graph Editor, written the way they are drawn there: key, handle, handle, key.
An ease [x1, y1, x2, y2] is the two handles of one segment, as fractions of its time and of its change."""
import bpy, json, math, os

FPS = 60
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.fps = FPS; s.render.resolution_x, s.render.resolution_y = 1920, 1080
    s.render.engine = "BLENDER_EEVEE"; w = bpy.data.worlds.new("Ink"); s.world = w; w.color = (0.0024,) * 3
    return s
def scene(name):
    s = bpy.data.scenes.new(name); s.render.fps = FPS; s.render.resolution_x, s.render.resolution_y = 1920, 1080; s.world = bpy.context.scene.world; return s

EASE = {"land": [0.05, 0.7, 0.1, 1], "leave": [0.7, 0, 0.95, 0.45], "travel": [0.62, 0.02, 0.12, 1], "drift": [0.35, 0.3, 0.7, 0.75], "whip": [0.55, 0, 0.05, 1], "glide": [0.42, 0, 0.18, 1]}
def animate(ob, path, index, keys, group="Motion"):
    """keys: (seconds, value) or (seconds, value, ease of the segment that arrives here)."""
    for k in keys: 
        if path.startswith('["'): ob[path[2:-2]] = float(k[1]); ob.keyframe_insert(path, frame=k[0] * FPS, group=group)
        elif index is None: setattr(ob, path, k[1]); ob.keyframe_insert(path, frame=k[0] * FPS, group=group)
        else: v = getattr(ob, path); v[index] = k[1]; ob.keyframe_insert(path, index=index, frame=k[0] * FPS, group=group)
    fc = curve(ob, path, index or 0); ks = sorted(fc.keyframe_points, key=lambda p: p.co.x)
    for p in ks: p.interpolation = "BEZIER"; p.handle_left_type = p.handle_right_type = "FREE"
    for a, b, k in zip(ks, ks[1:], keys[1:]):
        e = (EASE[k[2]] if isinstance(k[2], str) else k[2]) if len(k) > 2 else EASE["travel"]
        dt, dv = b.co.x - a.co.x, b.co.y - a.co.y
        a.handle_right = (a.co.x + e[0] * dt, a.co.y + e[1] * dv); b.handle_left = (a.co.x + e[2] * dt, a.co.y + e[3] * dv)
    fc.update(); return fc
def curves(ob):
    ad = ob.animation_data
    for layer in ad.action.layers:
        for strip in layer.strips:
            bag = strip.channelbag(ad.action_slot)
            if bag: yield from bag.fcurves
def curve(ob, path, index=0): return next(f for f in curves(ob) if f.data_path == path and f.array_index == index)

def empty(s, name, parent=None, kind="PLAIN_AXES", size=0.4):
    o = bpy.data.objects.new(name, None); o.empty_display_type = kind; o.empty_display_size = size; s.collection.objects.link(o); o.parent = parent; return o
def picture(s, name, path, w, h, loc=(0, 0, 0), parent=None, uv=(0, 0, 1, 1)):
    """A flat page with its own light, so the viewport shows what the film shows."""
    me = bpy.data.meshes.new(name); me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    layer = me.uv_layers.new(); a, b, c, d = uv; [setattr(layer.data[i], "uv", p) for i, p in enumerate([(a, 1 - d), (c, 1 - d), (c, 1 - b), (a, 1 - b)])]
    o = bpy.data.objects.new(name, me); o.location = loc; o.parent = parent; s.collection.objects.link(o)
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree; n.nodes.clear(); out = n.nodes.new("ShaderNodeOutputMaterial"); em = n.nodes.new("ShaderNodeEmission"); n.links.new(em.outputs[0], out.inputs[0])
    if path and os.path.exists(path):
        t = n.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(path, check_existing=True); t.image.packed_file or t.image.pack(); mx = n.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; at = n.nodes.new("ShaderNodeAttribute"); at.attribute_type = "OBJECT"; at.attribute_name = "flat" # what a card gives up on its way into the word
        n.links.new(at.outputs["Fac"], mx.inputs[0]); n.links.new(t.outputs[0], mx.inputs[6]); mx.inputs[7].default_value = (0.913, 0.896, 0.847, 1); n.links.new(mx.outputs[2], em.inputs[0])
    else: em.inputs[0].default_value = (0.92, 0.9, 0.85, 1)
    me.materials.append(m); return o
def camera(s, name, orbit, focal_px, width=1920):
    c = bpy.data.cameras.new(name); c.sensor_width = 36; c.lens = 36 * focal_px / width; c.clip_end = 1000; o = bpy.data.objects.new(name, c); o.parent = orbit; s.collection.objects.link(o); s.camera = o; return o
