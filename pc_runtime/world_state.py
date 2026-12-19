"""Continuous Event-Driven Windows World State Graph (<1ms cached reads).

Maintains live, structured knowledge of the REAL PC desktop environment:
- Foreground window + top-level visible window table (hwnd, pid, exe, title, rect, minimized, UIPI elevated).
- Explicit classification of NISH's own UI vs real PC desktop applications (and tracks `last_real_pc_window`).
- Filtered WinEventHook (ONLY structural window events — explicitly excludes 0x800B LOCATIONCHANGE
  and 0x800C NAMECHANGE spam that thrashes caches on video timers/mouse moves).
- Multi-source Windows App Catalog (Registry App Paths, Uninstall keys, Start Menu shortcuts, PATH,
  plus background shell:AppsFolder UWP/MSIX merge) with automatic Bilingual Arabic/English Phonetic Index.
- Explicit app resolution: `installed` | `ambiguous` | `not_installed`.
- Live Downloads watcher + active browser tabs + active task memory + compact Context Delta generator.
"""

from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import os
import re
import shutil
import subprocess
import threading
import time
import unicodedata
import winreg
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

# Win32 constants
EVENT_SYSTEM_FOREGROUND = 0x0003
EVENT_SYSTEM_MOVESIZEEND = 0x000B
EVENT_SYSTEM_MINIMIZESTART = 0x0016
EVENT_SYSTEM_MINIMIZEEND = 0x0017
EVENT_OBJECT_CREATE = 0x8000
EVENT_OBJECT_DESTROY = 0x8001
WINEVENT_OUTOFCONTEXT = 0x0000
WINEVENT_SKIPOWNPROCESS = 0x0002
OBJID_WINDOW = 0
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
TOKEN_QUERY = 0x0008
TokenElevation = 20

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32
advapi32 = ctypes.windll.advapi32

WINEVENTPROC = ctypes.WINFUNCTYPE(
    None,
    wt.HANDLE,
    wt.DWORD,
    wt.HWND,
    wt.LONG,
    wt.LONG,
    wt.DWORD,
    wt.DWORD,
)

WNDENUMPROC = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)


def normalize_text(text: str) -> str:
    s = unicodedata.normalize("NFKC", (text or "").lower())
    chars: list[str] = []
    for ch in s:
        cat = unicodedata.category(ch)
        if cat == "Mn" or ch == "\u0640":
            continue
        if cat[0] in ("P", "S"):
            chars.append(" ")
        else:
            chars.append(ch)
    s = "".join(chars)
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
    s = s.replace("ة", "ه").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي")
    return " ".join(s.split()).strip()


_AR_TO_LATIN_MAP = {
    "ا": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "j", "ح": "h", "خ": "kh",
    "د": "d", "ذ": "z", "ر": "r", "ز": "z", "س": "s", "ش": "sh", "ص": "s",
    "ض": "d", "ط": "t", "ظ": "z", "ع": "a", "غ": "g", "ف": "f", "ق": "g",
    "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "و": "o", "ي": "i",
    "پ": "p", "چ": "ch", "ڤ": "v", "گ": "g",
}


def ar_to_latin_phonetic(text: str) -> str:
    n = normalize_text(text)
    out: list[str] = []
    for ch in n:
        if ch in _AR_TO_LATIN_MAP:
            out.append(_AR_TO_LATIN_MAP[ch])
        else:
            out.append(ch)
    return "".join(out)


def consonant_skeleton(s: str) -> str:
    s = ar_to_latin_phonetic(s)
    s = re.sub(r"[^a-z0-9]", "", s)
    # Normalize common phonetic confusions (p/b, v/f, g/j/k/q, c/k/s, z/s)
    s = s.replace("ph", "f").replace("ck", "k").replace("qu", "k").replace("ch", "c")
    s = s.replace("p", "b").replace("v", "f").replace("q", "k").replace("c", "k").replace("g", "j")
    # Remove vowels except leading char so "blender" -> "blndr", "بلندر" -> "blndr"
    if not s:
        return ""
    head = s[0]
    body = re.sub(r"[aeiouwy]", "", s[1:])
    # Collapse consecutive repeats
    raw = head + body
    collapsed = [raw[0]]
    for ch in raw[1:]:
        if ch != collapsed[-1]:
            collapsed.append(ch)
    return "".join(collapsed)


def levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    if len(a) < len(b):
        a, b = b, a
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        curr = [i]
        for j, cb in enumerate(b, 1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[-1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def similarity(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    dist = levenshtein(a, b)
    return max(0.0, 1.0 - dist / max(len(a), len(b)))


# Curated bilingual aliases for common Windows PC apps (supplemented by dynamic catalog scan)
BILINGUAL_APP_ALIASES: dict[str, tuple[str, ...]] = {
    "chrome": ("كروم", "قوقل كروم", "جوجل كروم", "المتصفح", "google chrome", "chrome"),
    "msedge": ("ايدج", "مايكروسوفت ايدج", "edge", "microsoft edge", "msedge"),
    "opera": ("اوبرا", "اوبرا جي اكس", "opera", "opera gx"),
    "firefox": ("فايرفوكس", "firefox"),
    "brave": ("بريف", "brave"),
    "blender": ("بلندر", "blender"),
    "code": ("في اس كود", "كود", "فيجوال ستوديو كود", "vscode", "vs code", "visual studio code", "code"),
    "discord": ("ديسكورد", "دسكورد", "discord"),
    "spotify": ("سبوتيفاي", "spotify"),
    "steam": ("ستيم", "steam"),
    "notepad": ("نوتباد", "المفكره", "مفكره", "notepad"),
    "explorer": ("ملفاتي", "مستكشف الملفات", "الملفات", "اكسبلورر", "file explorer", "explorer"),
    "obs64": ("او بي اس", "obs", "obs studio"),
    "photoshop": ("فوتوشوب", "photoshop", "adobe photoshop"),
    "afterfx": ("افتر افكتس", "افتر افكت", "after effects"),
    "premiere": ("بريمير", "premiere", "premiere pro"),
    "vlc": ("في ال سي", "vlc", "vlc media player"),
    "whatsapp": ("واتساب", "واتس", "whatsapp"),
    "telegram": ("تليقرام", "تلغرام", "تليجرام", "telegram"),
    "calc": ("الحاسبه", "حاسبه", "الاله الحاسبه", "calculator", "calc"),
    "mspaint": ("الرسام", "رسام", "paint"),
    "taskmgr": ("مدير المهام", "تاسك مانجر", "task manager"),
    "wt": ("الطرفيه", "تيرمنال", "windows terminal", "terminal"),
    "powershell": ("باورشل", "بور شل", "powershell"),
    "cmd": ("موجه الاوامر", "سي ام دي", "cmd"),
    "ms-settings:": ("الاعدادات", "اعدادات ويندوز", "settings", "windows settings"),
    "winword": ("وورد", "مايكروسوفت وورد", "word", "microsoft word"),
    "excel": ("اكسل", "مايكروسوفت اكسل", "excel", "microsoft excel"),
    "powerpnt": ("بوربوينت", "باوربوينت", "powerpoint", "microsoft powerpoint"),
    "cursor": ("كيرسر", "cursor"),
    "epicgameslauncher": ("ايبك قيمز", "ابيك قيمز", "epic games"),
}


@dataclass(slots=True)
class WindowInfo:
    hwnd: int
    pid: int
    exe_name: str
    exe_path: str
    title: str
    rect: tuple[int, int, int, int]  # (left, top, right, bottom)
    minimized: bool
    visible: bool
    is_elevated: bool
    is_nish_ui: bool

    def to_dict(self) -> dict[str, Any]:
        return {
            "hwnd": self.hwnd,
            "pid": self.pid,
            "exe": self.exe_name,
            "title": self.title[:120],
            "rect": list(self.rect),
            "minimized": self.minimized,
            "elevated": self.is_elevated,
            "is_nish_ui": self.is_nish_ui,
        }


@dataclass(slots=True)
class AppEntry:
    name: str
    canonical_key: str
    exe_path: str = ""
    aumid: str = ""
    uri: str = ""
    source: str = "registry"
    aliases: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "key": self.canonical_key,
            "exe_path": self.exe_path,
            "aumid": self.aumid,
            "uri": self.uri,
            "source": self.source,
        }


@dataclass(slots=True)
class AppResolution:
    status: str  # "installed" | "ambiguous" | "not_installed"
    query: str
    matches: list[tuple[AppEntry, float]] = field(default_factory=list)

    @property
    def best(self) -> AppEntry | None:
        return self.matches[0][0] if self.matches else None

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "query": self.query,
            "matches": [
                {**entry.to_dict(), "score": round(score, 3)}
                for entry, score in self.matches[:5]
            ],
        }


def _query_process_info(pid: int) -> tuple[str, str, bool]:
    """Return (exe_name_lower, exe_path, is_elevated) safely using Win32 APIs."""
    if pid <= 4:
        return ("system", "", True)
    hproc = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not hproc:
        # Access denied on a real PID typically indicates an elevated/PPL process (UIPI boundary).
        err = ctypes.get_last_error()
        return ("", "", err == 5)
    try:
        buf = ctypes.create_unicode_buffer(1024)
        size = wt.DWORD(1024)
        exe_path = ""
        if kernel32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(size)):
            exe_path = buf.value
        exe_name = os.path.basename(exe_path).lower() if exe_path else ""

        is_elevated = False
        htok = wt.HANDLE()
        if advapi32.OpenProcessToken(hproc, TOKEN_QUERY, ctypes.byref(htok)):
            try:
                elev = wt.DWORD(0)
                ret_len = wt.DWORD(0)
                if advapi32.GetTokenInformation(
                    htok, TokenElevation, ctypes.byref(elev), ctypes.sizeof(elev), ctypes.byref(ret_len)
                ):
                    is_elevated = bool(elev.value)
            finally:
                kernel32.CloseHandle(htok)
        return (exe_name, exe_path, is_elevated)
    finally:
        kernel32.CloseHandle(hproc)


def _is_nish_window(exe_name: str, exe_path: str, title: str) -> bool:
    tl = (title or "").lower()
    ep = (exe_path or "").lower()
    en = (exe_name or "").lower()
    if en in ("nish.exe", "t3-code.exe", "t3.exe"):
        return True
    if "nish" in ep and en in ("electron.exe", "nish.exe", "t3.exe"):
        return True
    if en == "electron.exe" and ("nish" in tl or "t3 code" in tl):
        return True
    if tl == "nish" or tl.startswith("nish —") or tl.startswith("nish -") or tl.endswith("— nish"):
        return True
    return False


def _window_title(hwnd: int) -> str:
    n = user32.GetWindowTextLengthW(hwnd)
    if n <= 0:
        return ""
    buf = ctypes.create_unicode_buffer(n + 1)
    user32.GetWindowTextW(hwnd, buf, n + 1)
    return buf.value.strip()


def _inspect_hwnd(hwnd: int, pid_cache: dict[int, tuple[str, str, bool]]) -> WindowInfo | None:
    if not hwnd or not user32.IsWindow(hwnd):
        return None
    visible = bool(user32.IsWindowVisible(hwnd))
    if not visible:
        return None
    title = _window_title(hwnd)
    if not title:
        return None
    pid = wt.DWORD(0)
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    pid_val = int(pid.value)
    if pid_val not in pid_cache:
        pid_cache[pid_val] = _query_process_info(pid_val)
    exe_name, exe_path, is_elevated = pid_cache[pid_val]
    if exe_name in ("win_overlay.py", "textinputhost.exe", "applicationframehost.exe") and title in ("", "Program Manager"):
        return None
    if title == "Program Manager" and exe_name == "explorer.exe":
        return None
    rect = wt.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(rect))
    minimized = bool(user32.IsIconic(hwnd))
    if not minimized and (rect.right - rect.left < 20 or rect.bottom - rect.top < 20):
        return None
    return WindowInfo(
        hwnd=int(hwnd),
        pid=pid_val,
        exe_name=exe_name,
        exe_path=exe_path,
        title=title,
        rect=(rect.left, rect.top, rect.right, rect.bottom),
        minimized=minimized,
        visible=visible,
        is_elevated=is_elevated,
        is_nish_ui=_is_nish_window(exe_name, exe_path, title),
    )


def enumerate_windows() -> tuple[WindowInfo | None, list[WindowInfo]]:
    """Enumerate all visible top-level windows + foreground window via Win32."""
    fg_hwnd = int(user32.GetForegroundWindow() or 0)
    pid_cache: dict[int, tuple[str, str, bool]] = {}
    windows: list[WindowInfo] = []

    def _cb(hwnd: int, _lparam: int) -> bool:
        info = _inspect_hwnd(hwnd, pid_cache)
        if info is not None:
            windows.append(info)
        return True

    user32.EnumWindows(WNDENUMPROC(_cb), 0)
    fg = next((w for w in windows if w.hwnd == fg_hwnd), None)
    if fg is None and fg_hwnd:
        fg = _inspect_hwnd(fg_hwnd, pid_cache)
    return fg, windows


class AppCatalog:
    """Fast multi-source Windows App Catalog with Arabic/English phonetic indexing."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._entries: dict[str, AppEntry] = {}
        self._alias_index: dict[str, list[str]] = {}  # normalized alias -> canonical_keys
        self._skeleton_index: dict[str, list[str]] = {}  # consonant skeleton -> canonical_keys
        self.last_scan_ts: float = 0.0
        self.uwp_merged: bool = False

    def _add_entry(self, entry: AppEntry) -> None:
        key = entry.canonical_key
        existing = self._entries.get(key)
        if existing is not None:
            # Prefer real exe_path over empty, merge aliases
            exe = existing.exe_path or entry.exe_path
            aumid = existing.aumid or entry.aumid
            uri = existing.uri or entry.uri
            merged_aliases = tuple(dict.fromkeys((*existing.aliases, *entry.aliases)))
            entry = AppEntry(
                name=existing.name if len(existing.name) >= len(entry.name) else entry.name,
                canonical_key=key,
                exe_path=exe,
                aumid=aumid,
                uri=uri,
                source=existing.source if existing.exe_path else entry.source,
                aliases=merged_aliases,
            )
        self._entries[key] = entry

    def _rebuild_indices(self) -> None:
        alias_idx: dict[str, list[str]] = {}
        skel_idx: dict[str, list[str]] = {}

        def _reg(term: str, key: str) -> None:
            nt = normalize_text(term)
            if not nt:
                return
            bucket = alias_idx.setdefault(nt, [])
            if key not in bucket:
                bucket.append(key)
            lat = ar_to_latin_phonetic(nt)
            if lat and lat != nt:
                lb = alias_idx.setdefault(lat, [])
                if key not in lb:
                    lb.append(key)
            sk = consonant_skeleton(nt)
            if len(sk) >= 3:
                sb = skel_idx.setdefault(sk, [])
                if key not in sb:
                    sb.append(key)

        for key, entry in self._entries.items():
            _reg(entry.name, key)
            _reg(key, key)
            if entry.exe_path:
                _reg(Path(entry.exe_path).stem, key)
            for al in entry.aliases:
                _reg(al, key)
            # Also attach curated bilingual aliases if key or stem matches
            stem = Path(entry.exe_path).stem.lower() if entry.exe_path else key
            for cur_k, cur_aliases in BILINGUAL_APP_ALIASES.items():
                if cur_k == key or cur_k == stem or cur_k in key.split():
                    for al in cur_aliases:
                        _reg(al, key)

        self._alias_index = alias_idx
        self._skeleton_index = skel_idx

    def scan_fast(self) -> int:
        """Fast pure-Python registry + Start Menu + PATH scan (<30ms)."""
        with self._lock:
            self._entries.clear()

            # 1. Built-in Windows tools & settings URIs
            builtins = [
                AppEntry("File Explorer", "explorer", exe_path=shutil.which("explorer") or r"C:\Windows\explorer.exe", source="builtin"),
                AppEntry("Notepad", "notepad", exe_path=shutil.which("notepad") or r"C:\Windows\System32\notepad.exe", source="builtin"),
                AppEntry("Calculator", "calc", exe_path=shutil.which("calc") or r"C:\Windows\System32\calc.exe", source="builtin"),
                AppEntry("Paint", "mspaint", exe_path=shutil.which("mspaint") or r"C:\Windows\System32\mspaint.exe", source="builtin"),
                AppEntry("Task Manager", "taskmgr", exe_path=shutil.which("taskmgr") or r"C:\Windows\System32\Taskmgr.exe", source="builtin"),
                AppEntry("Windows Settings", "ms-settings:", uri="ms-settings:", source="builtin"),
                AppEntry("PowerShell", "powershell", exe_path=shutil.which("powershell") or "", source="builtin"),
                AppEntry("Command Prompt", "cmd", exe_path=shutil.which("cmd") or "", source="builtin"),
            ]
            if wt_path := shutil.which("wt"):
                builtins.append(AppEntry("Windows Terminal", "wt", exe_path=wt_path, source="builtin"))
            for b in builtins:
                self._add_entry(b)

            # 2. Registry App Paths (HKLM & HKCU)
            for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
                try:
                    with winreg.OpenKey(hive, r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths") as root:
                        i = 0
                        while True:
                            try:
                                sub = winreg.EnumKey(root, i)
                                i += 1
                            except OSError:
                                break
                            try:
                                with winreg.OpenKey(root, sub) as sk:
                                    val, _ = winreg.QueryValueEx(sk, "")
                                    exe = str(val).strip().strip('"')
                                    if exe and os.path.isfile(exe):
                                        stem = Path(sub).stem.lower()
                                        self._add_entry(AppEntry(Path(exe).stem, stem, exe_path=exe, source="app_paths"))
                            except OSError:
                                continue
                except OSError:
                    continue

            # 3. Registry Uninstall keys (DisplayName + DisplayIcon / InstallLocation)
            uninstall_paths = (
                (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
                (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
                (winreg.HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
            )
            for hive, reg_path in uninstall_paths:
                try:
                    with winreg.OpenKey(hive, reg_path) as root:
                        i = 0
                        while True:
                            try:
                                sub = winreg.EnumKey(root, i)
                                i += 1
                            except OSError:
                                break
                            try:
                                with winreg.OpenKey(root, sub) as sk:
                                    name, _ = winreg.QueryValueEx(sk, "DisplayName")
                                    name = str(name).strip()
                                    if not name or len(name) > 90:
                                        continue
                                    exe = ""
                                    try:
                                        icon, _ = winreg.QueryValueEx(sk, "DisplayIcon")
                                        cand = str(icon).split(",")[0].strip().strip('"')
                                        if cand.lower().endswith(".exe") and os.path.isfile(cand):
                                            exe = cand
                                    except OSError:
                                        pass
                                    if not exe:
                                        try:
                                            loc, _ = winreg.QueryValueEx(sk, "InstallLocation")
                                            loc_s = str(loc).strip().strip('"')
                                            if loc_s and os.path.isdir(loc_s):
                                                # Look for a matching exe right in InstallLocation
                                                stem_n = normalize_text(name.split()[0])
                                                for fn in os.listdir(loc_s)[:30]:
                                                    if fn.lower().endswith(".exe") and "unins" not in fn.lower():
                                                        if stem_n and stem_n in fn.lower():
                                                            exe = os.path.join(loc_s, fn)
                                                            break
                                        except OSError:
                                            pass
                                    if exe:
                                        canon = Path(exe).stem.lower()
                                        if "unins" in canon or "update" in canon or "setup" in canon:
                                            continue
                                        self._add_entry(
                                            AppEntry(name=name, canonical_key=canon, exe_path=exe, source="uninstall")
                                        )
                            except OSError:
                                continue
                except OSError:
                    continue

            # 4. Start Menu shortcuts (.lnk) — fast scan for apps like Discord, VS Code, Blender, Opera GX
            start_dirs = [
                Path(os.environ.get("ProgramData", r"C:\ProgramData")) / "Microsoft" / "Windows" / "Start Menu" / "Programs",
                Path(os.environ.get("APPDATA", "")) / "Microsoft" / "Windows" / "Start Menu" / "Programs",
            ]
            for sdir in start_dirs:
                if not sdir.is_dir():
                    continue
                for root_dir, _dirs, files in os.walk(sdir):
                    for fn in files:
                        if not fn.lower().endswith(".lnk"):
                            continue
                        stem = fn[:-4].strip()
                        low = stem.lower()
                        if any(skip in low for skip in ("uninstall", "readme", "help", "license", "documentation")):
                            continue
                        full = os.path.join(root_dir, fn)
                        canon = normalize_text(stem).replace(" ", "_")
                        # Avoid clobbering existing clean exe entry if already mapped by name
                        if canon and canon not in self._entries:
                            self._add_entry(AppEntry(name=stem, canonical_key=canon, exe_path=full, source="start_menu"))

            # 5. Direct check for popular PATH executables
            for cmd in ("code", "chrome", "msedge", "blender", "obs64", "vlc", "python"):
                p = shutil.which(cmd)
                if p:
                    self._add_entry(AppEntry(name=cmd, canonical_key=cmd.lower(), exe_path=p, source="path"))

            # Check common local/program install paths for Chrome, Edge, Opera GX, Discord, VS Code, Blender
            local_app = os.environ.get("LOCALAPPDATA", "")
            common_exes = [
                ("Google Chrome", "chrome", r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
                ("Google Chrome", "chrome", r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
                ("Microsoft Edge", "msedge", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
                ("Microsoft Edge", "msedge", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
                ("Opera GX", "opera", os.path.join(local_app, r"Programs\Opera GX\opera.exe")),
                ("Opera", "opera", os.path.join(local_app, r"Programs\Opera\opera.exe")),
                ("Visual Studio Code", "code", os.path.join(local_app, r"Programs\Microsoft VS Code\Code.exe")),
                ("Discord", "discord", os.path.join(local_app, r"Discord\Update.exe")),
                ("Spotify", "spotify", os.path.join(os.environ.get("APPDATA", ""), r"Spotify\Spotify.exe")),
            ]
            for nm, key, pth in common_exes:
                if pth and os.path.isfile(pth):
                    self._add_entry(AppEntry(name=nm, canonical_key=key, exe_path=pth, source="known_path"))

            self._rebuild_indices()
            self.last_scan_ts = time.time()
            return len(self._entries)

    def merge_uwp_apps_background(self) -> int:
        """Merge shell:AppsFolder UWP/Store apps in a background thread."""
        try:
            out = subprocess.check_output(
                [
                    "powershell",
                    "-NoProfile",
                    "-Command",
                    "Get-StartApps | ConvertTo-Json -Compress",
                ],
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=8,
                creationflags=0x08000000,  # CREATE_NO_WINDOW
            ).strip()
            if not out:
                return 0
            import json

            items = json.loads(out)
            if isinstance(items, dict):
                items = [items]
            added = 0
            with self._lock:
                for item in items:
                    name = str(item.get("Name") or "").strip()
                    appid = str(item.get("AppID") or "").strip()
                    if not name or not appid:
                        continue
                    low = name.lower()
                    if any(skip in low for skip in ("uninstall", "documentation", "readme", "release notes")):
                        continue
                    canon = normalize_text(name).replace(" ", "_")
                    # Map known UWP apps cleanly to curated keys where obvious
                    for cur_k, aliases in BILINGUAL_APP_ALIASES.items():
                        if normalize_text(name) in {normalize_text(a) for a in aliases} or cur_k == low:
                            canon = cur_k
                            break
                    self._add_entry(AppEntry(name=name, canonical_key=canon, aumid=appid, source="appsfolder"))
                    added += 1
                self._rebuild_indices()
                self.uwp_merged = True
            return added
        except Exception:
            return 0

    def resolve(self, query: str) -> AppResolution:
        """Resolve an Arabic or English app name with phonetic matching & ambiguity guard."""
        q_norm = normalize_text(query)
        # Strip leading Arabic definite article "ال" when helpful (e.g. "الديسكورد" -> "ديسكورد")
        q_variants = [q_norm]
        if q_norm.startswith("ال") and len(q_norm) > 3:
            q_variants.append(q_norm[2:])
        q_lat = ar_to_latin_phonetic(q_norm)
        if q_lat and q_lat not in q_variants:
            q_variants.append(q_lat)
        q_skel = consonant_skeleton(q_norm)

        with self._lock:
            scored: dict[str, float] = {}

            # 1. Exact alias lookup (score 1.0)
            for v in q_variants:
                for key in self._alias_index.get(v, ()):
                    scored[key] = max(scored.get(key, 0.0), 1.0)

            # 2. Exact consonant skeleton match (score 0.93 — catches "بلندر" -> "blender", "دسكورد" -> "discord")
            if len(q_skel) >= 3:
                for key in self._skeleton_index.get(q_skel, ()):
                    scored[key] = max(scored.get(key, 0.0), 0.93)

            # 3. Substring & phonetic similarity scan across alias index (fast — typically <500 entries)
            if not scored or max(scored.values()) < 0.95:
                for alias, keys in self._alias_index.items():
                    if len(alias) < 2:
                        continue
                    best_sim = 0.0
                    for v in q_variants:
                        if not v:
                            continue
                        if v == alias:
                            best_sim = 1.0
                            break
                        if len(v) >= 3 and (v in alias.split() or alias in v.split()):
                            best_sim = max(best_sim, 0.90)
                        elif len(v) >= 4 and (alias.startswith(v) or v.startswith(alias)):
                            ratio = min(len(v), len(alias)) / max(len(v), len(alias))
                            best_sim = max(best_sim, 0.72 + 0.22 * ratio)
                        else:
                            sim = similarity(v, alias)
                            if sim >= 0.78:
                                best_sim = max(best_sim, sim * 0.92)
                    if best_sim >= 0.78:
                        for key in keys:
                            scored[key] = max(scored.get(key, 0.0), best_sim)

                # Skeleton fuzzy match for transliterated words
                if len(q_skel) >= 4:
                    for sk, keys in self._skeleton_index.items():
                        if abs(len(sk) - len(q_skel)) <= 2:
                            sim = similarity(q_skel, sk)
                            if sim >= 0.80:
                                for key in keys:
                                    scored[key] = max(scored.get(key, 0.0), sim * 0.88)

            # Prefer entries with actual executable path over start_menu/uwp duplicates
            ranked: list[tuple[AppEntry, float]] = []
            for key, score in scored.items():
                entry = self._entries.get(key)
                if entry is None:
                    continue
                bonus = 0.02 if entry.exe_path.lower().endswith(".exe") else (0.01 if entry.aumid else 0.0)
                ranked.append((entry, min(1.0, score + bonus)))
            ranked.sort(key=lambda pair: pair[1], reverse=True)

            if not ranked or ranked[0][1] < 0.78:
                return AppResolution(status="not_installed", query=query, matches=ranked[:3])

            if len(ranked) >= 2:
                # Check if top two are genuinely different apps with very close scores
                top_e, top_s = ranked[0]
                sec_e, sec_s = ranked[1]
                if (
                    top_s < 0.98
                    and sec_s >= 0.82
                    and (top_s - sec_s) < 0.05
                    and normalize_text(top_e.name) != normalize_text(sec_e.name)
                ):
                    return AppResolution(status="ambiguous", query=query, matches=ranked[:4])

            return AppResolution(status="installed", query=query, matches=ranked[:4])

    def all_names(self, limit: int = 80) -> list[str]:
        with self._lock:
            return [e.name for e in list(self._entries.values())[:limit]]


class WorldState:
    """Thread-safe, event-driven live PC World State Graph (<1ms reads)."""

    def __init__(self, on_change: Callable[[dict[str, Any]], None] | None = None) -> None:
        self._lock = threading.RLock()
        self._on_change = on_change
        self.catalog = AppCatalog()
        self._version = 1
        self._foreground: WindowInfo | None = None
        self._last_real_pc_window: WindowInfo | None = None
        self._windows: list[WindowInfo] = []
        self._browser_tabs: list[dict[str, Any]] = []
        self._active_tab: dict[str, Any] | None = None
        self._media_state: dict[str, Any] = {}
        self._active_task: dict[str, Any] | None = None
        self._recent_downloads: list[str] = []
        self._last_downloads_check: float = 0.0
        self._user_corrections: dict[str, str] = {}

        # WinEventHook thread state
        self._hook_thread: threading.Thread | None = None
        self._hook_thread_id: int = 0
        self._stop_event = threading.Event()
        self._dirty_event = threading.Event()
        self._fg_dirty_event = threading.Event()
        self._worker_thread: threading.Thread | None = None
        self._started = False
        self.hook_events_received: int = 0
        self.refreshes_done: int = 0
        self.fg_fast_refreshes: int = 0
        self._last_refresh_mono: float = 0.0
        self._last_fg_mono: float = 0.0

        # Snapshot of previous state for Context Delta computation
        self._last_delta_versions: dict[str, dict[str, Any]] = {}

    def start(self) -> None:
        if self._started:
            return
        self._started = True
        self._stop_event.clear()
        # Fast initial window + app catalog population
        self.catalog.scan_fast()
        self.refresh_windows_now()
        self._scan_downloads_if_due(force=True)

        # Background UWP merge (non-blocking)
        threading.Thread(
            target=self.catalog.merge_uwp_apps_background,
            name="pc_runtime.uwp_scan",
            daemon=True,
        ).start()

        # Coalescing worker thread (debounces WinEvent notifications so reads stay <1ms)
        self._worker_thread = threading.Thread(
            target=self._refresh_worker,
            name="pc_runtime.world_refresh",
            daemon=True,
        )
        self._worker_thread.start()

        # Structural-only WinEventHook thread (NO 0x800B/0x800C spam!)
        self._hook_thread = threading.Thread(
            target=self._win_event_loop,
            name="pc_runtime.win_events",
            daemon=True,
        )
        self._hook_thread.start()

    def stop(self) -> None:
        self._started = False
        self._stop_event.set()
        self._dirty_event.set()
        self._fg_dirty_event.set()
        if self._hook_thread_id:
            try:
                user32.PostThreadMessageW(self._hook_thread_id, 0x0012, 0, 0)  # WM_QUIT
            except Exception:
                pass

    def _win_event_loop(self) -> None:
        self._hook_thread_id = kernel32.GetCurrentThreadId()
        hooks: list[int] = []

        @WINEVENTPROC
        def _callback(_hook, event, _hwnd, id_object, id_child, _ev_thread, _ev_time):
            if event in (EVENT_OBJECT_CREATE, EVENT_OBJECT_DESTROY):
                if id_object != OBJID_WINDOW or id_child != 0:
                    return
            self.hook_events_received += 1
            if event == EVENT_SYSTEM_FOREGROUND:
                # Zero-delay foreground signal!
                self._fg_dirty_event.set()
            self._dirty_event.set()

        # Keep reference to callback alive while hooks exist
        cb_ref = _callback
        flags = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS
        for ev_min, ev_max in (
            (EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND),
            (EVENT_SYSTEM_MOVESIZEEND, EVENT_SYSTEM_MOVESIZEEND),
            (EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZEEND),
            (EVENT_OBJECT_CREATE, EVENT_OBJECT_DESTROY),
        ):
            h = user32.SetWinEventHook(ev_min, ev_max, 0, cb_ref, 0, 0, flags)
            if h:
                hooks.append(h)

        msg = wt.MSG()
        while not self._stop_event.is_set():
            res = user32.GetMessageW(ctypes.byref(msg), 0, 0, 0)
            if res <= 0:
                break
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))

        for h in hooks:
            try:
                user32.UnhookWinEvent(h)
            except Exception:
                pass

    def _refresh_worker(self) -> None:
        while not self._stop_event.is_set():
            triggered = self._dirty_event.wait(timeout=1.0)
            if self._stop_event.is_set():
                break
            if self._fg_dirty_event.is_set():
                self._fg_dirty_event.clear()
                # Immediate <0.5ms foreground refresh BEFORE coalescing full window list!
                self.refresh_foreground_fast()
            if triggered:
                # 35ms debounce coalesces bursts during window launch/switch without hurting freshness
                time.sleep(0.035)
                self._dirty_event.clear()
            self.refresh_windows_now()
            self._scan_downloads_if_due(force=False)

    def refresh_foreground_fast(self) -> WindowInfo | None:
        """Ultra-fast (<0.5ms) foreground-only Win32 check without enumerating all windows."""
        fg_hwnd = int(user32.GetForegroundWindow() or 0)
        fg = _inspect_hwnd(fg_hwnd, {}) if fg_hwnd else None
        now = time.perf_counter()
        changed = False
        with self._lock:
            old_sig = (self._foreground.hwnd, self._foreground.title) if self._foreground else None
            new_sig = (fg.hwnd, fg.title) if fg else None
            if old_sig != new_sig:
                changed = True
                self._version += 1
            self._foreground = fg
            if fg is not None and not fg.is_nish_ui:
                self._last_real_pc_window = fg
            self._last_fg_mono = now
            self.fg_fast_refreshes += 1
        if changed and self._on_change:
            try:
                self._on_change(self.snapshot(compact=True))
            except Exception:
                pass
        return fg

    def ensure_fresh(self, *, max_age_ms: float = 80.0, full: bool = False) -> None:
        """Guarantee world state freshness within `max_age_ms` without wasting CPU when already fresh."""
        now = time.perf_counter()
        age_fg = (now - self._last_fg_mono) * 1000.0
        age_full = (now - self._last_refresh_mono) * 1000.0
        if full and age_full > max_age_ms:
            self.refresh_windows_now()
        elif age_fg > max_age_ms:
            self.refresh_foreground_fast()

    def refresh_windows_now(self) -> None:
        fg, wins = enumerate_windows()
        now = time.perf_counter()
        changed = False
        with self._lock:
            old_fg_sig = (
                (self._foreground.hwnd, self._foreground.title)
                if self._foreground
                else None
            )
            new_fg_sig = (fg.hwnd, fg.title) if fg else None
            old_hwnds = [w.hwnd for w in self._windows]
            new_hwnds = [w.hwnd for w in wins]
            if old_fg_sig != new_fg_sig or old_hwnds != new_hwnds:
                changed = True
                self._version += 1
            self._foreground = fg
            if fg is not None and not fg.is_nish_ui:
                self._last_real_pc_window = fg
            elif self._last_real_pc_window is None:
                for w in wins:
                    if not w.is_nish_ui and not w.minimized:
                        self._last_real_pc_window = w
                        break
            self._windows = wins
            self._last_refresh_mono = now
            self._last_fg_mono = now
            self.refreshes_done += 1

        if changed and self._on_change:
            try:
                self._on_change(self.snapshot(compact=True))
            except Exception:
                pass

    def _scan_downloads_if_due(self, force: bool = False) -> None:
        now = time.time()
        if not force and (now - self._last_downloads_check) < 8.0:
            return
        self._last_downloads_check = now
        dl = Path.home() / "Downloads"
        if not dl.is_dir():
            return
        try:
            items = sorted(
                (p for p in dl.iterdir() if p.is_file() and not p.name.startswith(".")),
                key=lambda p: p.stat().st_mtime,
                reverse=True,
            )[:5]
            names = [p.name for p in items]
            with self._lock:
                if names != self._recent_downloads:
                    self._recent_downloads = names
                    self._version += 1
        except OSError:
            pass

    def update_browser_tabs(self, tabs: list[dict[str, Any]], active: dict[str, Any] | None = None) -> None:
        with self._lock:
            if tabs != self._browser_tabs or active != self._active_tab:
                self._browser_tabs = list(tabs)
                self._active_tab = dict(active) if active else (tabs[0] if tabs else None)
                self._version += 1

    def update_media_state(self, state: dict[str, Any]) -> None:
        with self._lock:
            if state != self._media_state:
                self._media_state = dict(state)
                self._version += 1

    def set_active_task(self, task: dict[str, Any] | None) -> None:
        with self._lock:
            self._active_task = dict(task) if task else None
            self._version += 1

    def get_active_task(self) -> dict[str, Any] | None:
        with self._lock:
            return dict(self._active_task) if self._active_task else None

    def record_user_correction(self, misheard: str, corrected: str) -> None:
        key = normalize_text(misheard)
        if key and corrected:
            with self._lock:
                self._user_corrections[key] = corrected.strip()
                self._version += 1

    def get_user_corrections(self) -> dict[str, str]:
        with self._lock:
            return dict(self._user_corrections)

    def find_window(self, *, exe: str = "", title_contains: str = "", pid: int = 0) -> WindowInfo | None:
        exe_l = exe.lower()
        t_l = normalize_text(title_contains)
        with self._lock:
            for w in self._windows:
                if pid and w.pid == pid:
                    return w
                if exe_l and w.exe_name == exe_l:
                    return w
                if t_l and t_l in normalize_text(w.title):
                    return w
        return None

    def snapshot(self, *, compact: bool = False) -> dict[str, Any]:
        """O(1) cached read (<0.1ms) of the entire live PC world state."""
        now = time.perf_counter()
        with self._lock:
            fg = self._foreground.to_dict() if self._foreground else None
            real_pc = self._last_real_pc_window.to_dict() if self._last_real_pc_window else None
            freshness_ms = round((now - self._last_refresh_mono) * 1000.0, 2) if self._last_refresh_mono else -1.0
            fg_freshness_ms = round((now - self._last_fg_mono) * 1000.0, 2) if self._last_fg_mono else -1.0
            if compact:
                return {
                    "version": self._version,
                    "freshness_ms": freshness_ms,
                    "fg_freshness_ms": fg_freshness_ms,
                    "foreground": fg,
                    "last_real_pc_window": real_pc,
                    "window_count": len(self._windows),
                    "active_tab": self._active_tab,
                    "active_task": self._active_task,
                    "media": self._media_state,
                }
            return {
                "version": self._version,
                "freshness_ms": freshness_ms,
                "fg_freshness_ms": fg_freshness_ms,
                "foreground": fg,
                "last_real_pc_window": real_pc,
                "windows": [w.to_dict() for w in self._windows[:25]],
                "browser_tabs": self._browser_tabs[:15],
                "active_tab": self._active_tab,
                "media": self._media_state,
                "active_task": self._active_task,
                "recent_downloads": self._recent_downloads,
                "stats": {
                    "hook_events": self.hook_events_received,
                    "refreshes": self.refreshes_done,
                    "fg_fast_refreshes": self.fg_fast_refreshes,
                    "uwp_merged": self.catalog.uwp_merged,
                },
            }

    def context_delta(self, client_id: str = "default") -> dict[str, Any]:
        """Return ONLY fields that changed since this client's last read (token-saving delta)."""
        full = self.snapshot(compact=False)
        with self._lock:
            prev = self._last_delta_versions.get(client_id)
            if prev is None:
                self._last_delta_versions[client_id] = full
                return {"delta": False, **full}
            diff: dict[str, Any] = {"delta": True, "version": full["version"]}
            for k in ("foreground", "last_real_pc_window", "active_tab", "media", "active_task", "recent_downloads"):
                if full.get(k) != prev.get(k):
                    diff[k] = full.get(k)
            prev_w = [(w["hwnd"], w["title"]) for w in prev.get("windows", [])]
            curr_w = [(w["hwnd"], w["title"]) for w in full.get("windows", [])]
            if prev_w != curr_w:
                diff["windows"] = full["windows"][:15]
            if full.get("browser_tabs") != prev.get("browser_tabs"):
                diff["browser_tabs"] = full["browser_tabs"][:10]
            self._last_delta_versions[client_id] = full
            return diff

    def hotwords_for_asr(self, max_terms: int = 24) -> list[str]:
        """Live contextual vocabulary for phonetic correction & dynamic ASR biasing."""
        terms: list[str] = []
        seen: set[str] = set()

        def _add(t: str) -> None:
            clean = (t or "").strip()
            if not clean or len(clean) < 2 or len(clean) > 40:
                return
            k = clean.lower()
            if k not in seen:
                seen.add(k)
                terms.append(clean)

        with self._lock:
            if self._foreground:
                _add(Path(self._foreground.exe_name).stem)
                _add(self._foreground.title.split(" - ")[0][:32])
            for w in self._windows[:10]:
                if not w.is_nish_ui:
                    _add(Path(w.exe_name).stem)
            for tab in self._browser_tabs[:8]:
                t = str(tab.get("title") or "").split(" - ")[0][:32]
                _add(t)
            for corr in self._user_corrections.values():
                _add(corr)
        for core in ("يوتيوب", "قيت هب", "GitHub", "YouTube", "Chrome", "Blender", "VS Code", "Discord"):
            _add(core)
        return terms[:max_terms]
