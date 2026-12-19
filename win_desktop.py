"""Read Windows' shell catalog and open an exact app, folder or existing window."""

from __future__ import annotations

from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
import os
import re
import time

import win32gui
import win32con
import pythoncom
from win32com.client import Dispatch


@contextmanager
def shell():
    pythoncom.CoInitialize()
    try:
        yield Dispatch("Shell.Application")
    finally:
        pythoncom.CoUninitialize()


@lru_cache(maxsize=1)
def apps():
    with shell() as sh:
        return tuple((item.Name, item.Path) for item in sh.NameSpace("shell:AppsFolder").Items() if item.Name)


def windows():
    results = {}

    def collect(hwnd, _):
        if win32gui.IsWindowVisible(hwnd) and not win32gui.GetWindow(hwnd, win32con.GW_OWNER):
            title = win32gui.GetWindowText(hwnd).strip()
            if title and title != "Program Manager":
                results[str(hwnd)] = title[:120]

    win32gui.EnumWindows(collect, None)
    return results


def folder(target):
    path = Path(os.path.expanduser(target or "~"))
    if not path.is_absolute():
        path = Path.home() / path
    if path.drive.startswith("\\\\"):
        raise ValueError("Use a local directory")
    path = path.resolve(strict=True)
    if not path.is_dir() or path.drive.startswith("\\\\"):
        raise ValueError("Expected a local folder")
    return path


def catalog(kind, target="", query="", offset=0):
    if kind == "windows":
        entries = list(windows().items())
    elif kind == "apps":
        entries = [(name, name) for name, _ in apps()]
    else:
        path = folder(target)
        entries = sorted((str(f), f.name) for f in path.iterdir() if f.is_dir())
    hits = [(key, name) for key, name in entries if query.casefold() in name.casefold()]
    start = max(offset, 0)
    return {"kind": kind, "total": len(hits), "offset": start, "items": hits[start : start + 50]}


def resolve_app(target):
    """Prefer exact names. Only infer a version when the entire suffix is numeric."""
    exact = [pair for pair in apps() if pair[0].casefold() == target.casefold()]
    if exact or not target.strip():
        return exact
    versions = {}
    for pair in apps():
        match = re.fullmatch(re.escape(target) + r" +v?(\d+(?:\.\d+)+)", pair[0], re.I)
        if match:
            version = tuple(map(int, match[1].split(".")))
            versions.setdefault(version, []).append(pair)
    return versions[max(versions)] if versions else []


def open_target(kind, target, live, stopped):
    if kind == "folder":
        path = folder(target)
        label = str(path)

        def launch():
            os.startfile(str(path), "open")
    elif kind == "app":
        matches = resolve_app(target)
        if len(matches) != 1:
            return {"error": "Expected one exact installed application name", "matches": catalog("apps", query=target)}
        label, key = matches[0]

        def launch():
            with shell() as sh:
                item = sh.NameSpace("shell:AppsFolder").ParseName(key)
                if not item or item.Name != label:
                    apps.cache_clear()
                    raise ValueError("App entry changed")
                item.InvokeVerb()
    else:
        label = windows().get(target)
        if not label:
            raise ValueError("Window is no longer available")

        def launch():
            hwnd = int(target)
            if win32gui.IsIconic(hwnd):
                win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
            win32gui.SetForegroundWindow(hwnd)

    if not live or stopped():
        return {"status": "stopped" if stopped() else "preview", "target": label}
    if stopped():
        return {"status": "stopped"}
    before = win32gui.GetForegroundWindow()
    launch()
    end = time.monotonic() + 0.8
    title = ""
    verified = False
    while not stopped() and time.monotonic() < end:
        hwnd = win32gui.GetForegroundWindow()
        title = win32gui.GetWindowText(hwnd) if hwnd else ""
        if kind == "window":
            verified = str(hwnd) == target
        elif kind == "app":
            verified = hwnd != before and label.casefold() in title.casefold()
        elif kind == "folder":
            # Explorer can activate before it navigates. Never infer success from
            # foreground alone and don't redispatch while it is still loading.
            try:
                with shell() as sh:
                    verified = any(Path(w.Document.Folder.Self.Path) == path for w in sh.Windows())
            except (AttributeError, OSError, pythoncom.com_error):
                pass
        if verified:
            break
        time.sleep(0.018)
    return {
        "status": "interrupted_after_dispatch" if stopped() else "verified" if verified else "dispatched",
        "target": label,
        "foreground": title,
    }
