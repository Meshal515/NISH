#!/usr/bin/env python3
"""Turns this checkout into "NISH Beta", which installs beside NISH and shares nothing with it.

Run in a throwaway checkout, before pack.sh and Gradle. Its own package name, file provider and name; its own local
ports (Android shares 127.0.0.1 between apps, so on the same ports one app would reach the other's engine); and no
self-update (a release is NISH's APK, not this one).
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
JAVA = ROOT / "app/src/main/java/app/buddy/assistant"
PORTS = {"3773": "3873", "8765": "8865", "8766": "8866", "8767": "8867", "8771": "8871", "8772": "8872",
         "5138": "5238"}


def replace(path, old, new, count=1):
    text = path.read_text(encoding="utf-8")
    found = text.count(old)
    if found != count:
        raise SystemExit(f"{path}: expected {count} of {old!r}, found {found}")
    path.write_text(text.replace(old, new), encoding="utf-8")


replace(ROOT / "app/build.gradle.kts", 'applicationId = "app.nish.hub"', 'applicationId = "app.nish.hub.beta"')
replace(ROOT / "app/src/main/AndroidManifest.xml", "app.nish.hub.files", "app.nish.hub.beta.files")
replace(JAVA / "FilesProvider.java", '"app.nish.hub.files"', '"app.nish.hub.beta.files"')
replace(ROOT / "app/src/main/res/xml/shortcuts.xml", 'targetPackage="app.nish.hub"',
        'targetPackage="app.nish.hub.beta"', 3)
replace(ROOT / "app/src/main/res/values/strings.xml", ">NISH</string>\n", ">NISH Beta</string>\n",
        (ROOT / "app/src/main/res/values/strings.xml").read_text(encoding="utf-8").count(">NISH</string>\n"))
replace(JAVA / "Updates.java", "static String pending(Context c) {\n",
        'static String pending(Context c) {\n        if (true) return "";\n')
replace(JAVA / "Updates.java", "static void check(Context app, Runnable found) {\n",
        "static void check(Context app, Runnable found) {\n        if (true) return;\n")

port = re.compile(r"(?<![\w.])(" + "|".join(PORTS) + r")(?!\w)")
changed = 0
for folder in ("app/src/main/java", "app/src/main/assets/nish", "app/src/main/res", "linux"):
    for path in sorted((ROOT / folder).rglob("*")):
        if not path.is_file() or "test" in path.relative_to(ROOT / folder).parts:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        new, n = port.subn(lambda m: PORTS[m.group(1)], text)
        if n:
            path.write_text(new, encoding="utf-8")
            changed += n
            print(f"{path.relative_to(ROOT)}: {n}")
if changed < len(PORTS):
    raise SystemExit("too few ports replaced")
print(f"NISH Beta: {changed} port mentions moved")
