"""The camera of the chat. 1 unit = 100 app pixels. Target is what the eye is on, Orbit is how it is seen, the
camera's own Z is how close. Each has its own keys, so no two of them ever start or stop together."""
import sys, os, json, math; sys.path.insert(0, os.path.dirname(__file__))
from rig import *
F = 3000
LONG = dict(
  x=[(0, 720), (0.12, 716, "drift"), (1.02, 556, "whip"), (2.15, 770, [0.3, 0.1, 0.55, 0.95]), (2.62, 850, "glide"), (3.3, 770, "whip"), (4.0, 556, [0.5, 0, 0.1, 1]), (4.75, 600, "drift"), (5.9, 612, "drift"), (6.75, 700, "glide"), (7.75, 716, "drift"), (8.42, 545, "whip"), (9.25, 556, "drift"), (9.9, 600, "glide"), (10.9, 726, [0.5, 0, 0.1, 1]), (11.4, 728, "drift")],
  y=[(0, 372), (0.12, 374, "drift"), (0.98, 584, "whip"), (2.7, 580, "drift"), (3.32, 196, [0.45, 0, 0.12, 1]), (4.05, 180, "glide"), (4.75, 186, "drift"), (5.9, 196, "drift"), (6.65, 294, "glide"), (7.75, 306, "drift"), (8.38, 310, "drift"), (9.25, 322, "drift"), (9.85, 404, "glide"), (10.1, 408, "drift"), (10.86, 578, [0.55, 0, 0.1, 1]), (11.4, 578, "drift")],
  s=[(0, 1.36), (0.12, 1.37, "drift"), (1.0, 3.5, "whip"), (2.15, 3.05, "drift"), (2.62, 2.7, "glide"), (3.0, 2.0, "glide"), (4.05, 3.35, "travel"), (4.75, 3.2, "drift"), (5.9, 3.0, "drift"), (6.7, 2.36, "glide"), (7.75, 2.46, "drift"), (8.4, 3.35, "whip"), (9.25, 3.2, "drift"), (9.9, 2.6, "glide"), (10.9, 2.3, "travel"), (11.4, 2.36, "drift")],
  yaw=[(0, 0), (0.95, -15, "whip"), (2.3, 9, [0.35, 0, 0.5, 1]), (3.2, 4, "glide"), (4.0, 14, "glide"), (5.9, 3, "drift"), (6.8, -19, "glide"), (7.75, -13, "drift"), (8.5, 13, "travel"), (9.3, 9, "drift"), (10.0, -7, "glide"), (10.95, 0, "travel"), (11.4, 0)],
  pitch=[(0, 0), (1.05, 13, "whip"), (2.5, 7, "drift"), (3.15, -9, "glide"), (4.1, 11, "glide"), (5.9, 7, "drift"), (6.75, 21, "glide"), (7.75, 17, "drift"), (8.45, 8, "travel"), (9.3, 6, "drift"), (10.0, 12, "glide"), (10.92, 0, "travel"), (11.4, 0)],
  roll=[(0, 0), (1.0, -2.2, "whip"), (2.4, 1.2, "glide"), (3.3, 0, "glide"), (4.05, -1.6, "glide"), (5.9, 0, "drift"), (6.8, 2.6, "glide"), (7.75, 1.6, "drift"), (8.5, -1.2, "travel"), (9.6, 0, "glide"), (11.4, 0)],
)
# The 30-second cut tells the same story in 3.3 seconds: one move in, one across the answer, one down to the button.
SHORT = dict(
  x=[(0, 640), (0.72, 760, [0.3, 0.1, 0.5, 1]), (1.4, 610, "whip"), (2.1, 640, "drift"), (2.95, 726, "travel"), (3.3, 728, "drift")],
  y=[(0, 586), (0.86, 582, "drift"), (1.42, 236, [0.5, 0, 0.1, 1]), (2.15, 288, "drift"), (2.9, 578, [0.55, 0, 0.1, 1]), (3.3, 578, "drift")],
  s=[(0, 3.3), (0.8, 2.9, "drift"), (1.12, 2.3, "glide"), (1.6, 2.75, "travel"), (2.2, 2.6, "drift"), (2.92, 2.3, "travel"), (3.3, 2.36, "drift")],
  yaw=[(0, -12), (0.8, 6, "glide"), (1.5, 10, "glide"), (2.2, 4, "drift"), (2.95, 0, "travel"), (3.3, 0)],
  pitch=[(0, 10), (0.8, 6, "drift"), (1.45, 10, "glide"), (2.2, 9, "drift"), (2.93, 0, "travel"), (3.3, 0)],
  roll=[(0, -1.5), (1.0, 1, "glide"), (2.1, -1, "glide"), (2.95, 0, "travel"), (3.3, 0)],
)
def build(s, moves, art, tag):
    t = empty(s, f"Target {tag}"); o = empty(s, f"Orbit {tag}", t, "ARROWS"); c = camera(s, f"Camera {tag}", o, F)
    animate(t, "location", 0, [(k[0], (k[1] - 720) / 100, *k[2:]) for k in moves["x"]]); animate(t, "location", 1, [(k[0], -(k[1] - 405) / 100, *k[2:]) for k in moves["y"]])
    o.rotation_mode = "ZXY" # CSS: rotateX rotateY rotateZ on the page is the opposite turn of the camera
    animate(c, "location", 2, [(k[0], F / k[1] / 100, *k[2:]) for k in moves["s"]])
    for ax, n, g in ((0, "pitch", 1), (1, "yaw", -1), (2, "roll", 1)): animate(o, "rotation_euler", ax, [(k[0], math.radians(k[1]) * g, *k[2:]) for k in moves[n]])
    s.frame_start, s.frame_end = 0, round(moves["x"][-1][0] * FPS); picture(s, f"Page {tag}", art, 14.4, 8.1)
def bake(s, tag, dur, out, fps=240):
    T, O, C = (bpy.data.objects[f"{n} {tag}"] for n in ("Target", "Orbit", "Camera")); f = lambda ob, p, i, t: curve(ob, p, i).evaluate(t * FPS); rows = []
    for i in range(round(dur * fps) + 2):
        t = i / fps; rows.append([round(v, 5) for v in (f(T, "location", 0, t) * 100 + 720, -f(T, "location", 1, t) * 100 + 405, F / 100 / f(C, "location", 2, t), -math.degrees(f(O, "rotation_euler", 1, t)), math.degrees(f(O, "rotation_euler", 0, t)), math.degrees(f(O, "rotation_euler", 2, t)))])
    json.dump({"fps": fps, "n": len(rows), "names": ["x", "y", "s", "yaw", "pitch", "roll"], "data": rows}, open(out, "w"))
if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__)); film = os.path.join(here, "../films/freedom"); s = reset(); s.name = "Chat, long"; art = os.path.join(here, "page.png")
    build(s, LONG, art, "long"); bake(s, "long", 11.4, os.path.join(film, "chat-camera.json"))
    q = scene("Chat, 30 s"); build(q, SHORT, art, "short"); bake(q, "short", 3.3, os.path.join(film, "chat-camera-30.json"))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(here, "chat.blend"))
