"""Bakes chat.blend and worlds.blend as they are now, with whatever was dragged by hand in the Graph Editor."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, chat, worlds
HERE = os.path.dirname(os.path.abspath(__file__)); FILM = os.path.join(HERE, "../films/freedom")
bpy.ops.wm.open_mainfile(filepath=f"{HERE}/chat.blend"); chat.bake(None, "long", 11.4, f"{FILM}/chat-camera.json"); chat.bake(None, "short", 3.3, f"{FILM}/chat-camera-30.json")
bpy.ops.wm.open_mainfile(filepath=f"{HERE}/worlds.blend"); worlds.bake(*worlds.recall(), f"{FILM}/worlds-motion.json")
