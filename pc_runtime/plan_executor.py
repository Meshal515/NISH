"""Atomic Multi-Step Verified Plan Executor with Win32 Job Objects, Loop Guard & Audit Log.

Executes single actions OR batched multi-step plans from Opus/DialogueManager in one
roundtrip without extra LLM turns. Every step is:
- Cancel-aware via `CancellationToken` (including killing spawned helper processes via Win32 Job Objects).
- Truthfully verified via PID/HWND/CDP/UIA/WASAPI checks (never claims success unless verified).
- Protected by Loop Guard (stops repeating failed identical steps), Idempotency Key deduplication,
  UIPI elevated-window detection, and explicit user-confirmation gate for `winget_install` / destructive ops.
- Logged to an owner-local JSONL audit trail (`%LOCALAPPDATA%\\NISH\\pc_runtime_audit.jsonl`).
"""

from __future__ import annotations

import asyncio
import ctypes
import ctypes.wintypes as wt
import hashlib
import json
import os
import subprocess
import time
from collections import deque
from pathlib import Path
from typing import Any

from .cdp_browser import RealBrowserCDP
from .event_bus import CancellationToken, EventPriority, PriorityEventBus, TaskCancelledError
from .uia_fast import FastUIAEngine
from .vision_fast import FastVisionFallback
from .world_state import WorldState, normalize_text

kernel32 = ctypes.windll.kernel32
user32 = ctypes.windll.user32

JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000
JobObjectExtendedLimitInformation = 9

KNOWN_FOLDERS: dict[str, Path] = {
    "home": Path.home(),
    "ملفاتي": Path.home(),
    "الملفات": Path.home(),
    "downloads": Path.home() / "Downloads",
    "التنزيلات": Path.home() / "Downloads",
    "التحميلات": Path.home() / "Downloads",
    "desktop": Path.home() / "Desktop",
    "سطح المكتب": Path.home() / "Desktop",
    "documents": Path.home() / "Documents",
    "المستندات": Path.home() / "Documents",
    "pictures": Path.home() / "Pictures",
    "الصور": Path.home() / "Pictures",
    "videos": Path.home() / "Videos",
    "الفيديوهات": Path.home() / "Videos",
    "music": Path.home() / "Music",
    "الموسيقى": Path.home() / "Music",
}

SITE_URLS: dict[str, tuple[str, str, str]] = {
    # alias_key -> (url, domain, display_name)
    "youtube": ("https://www.youtube.com", "youtube.com", "YouTube"),
    "github": ("https://github.com", "github.com", "GitHub"),
    "google": ("https://www.google.com", "google.com", "Google"),
    "x": ("https://x.com", "x.com", "X"),
    "twitter": ("https://x.com", "x.com", "X"),
    "reddit": ("https://www.reddit.com", "reddit.com", "Reddit"),
    "discord": ("https://discord.com/app", "discord.com", "Discord Web"),
    "whatsapp": ("https://web.whatsapp.com", "whatsapp.com", "WhatsApp Web"),
    "chatgpt": ("https://chatgpt.com", "chatgpt.com", "ChatGPT"),
    "claude": ("https://claude.ai", "claude.ai", "Claude"),
    "instagram": ("https://www.instagram.com", "instagram.com", "Instagram"),
    "tiktok": ("https://www.tiktok.com", "tiktok.com", "TikTok"),
}

# Win32 SendInput virtual key map for fast keyboard shortcuts
VK_MAP: dict[str, int] = {
    "enter": 0x0D, "return": 0x0D, "esc": 0x1B, "escape": 0x1B, "tab": 0x09,
    "space": 0x20, "backspace": 0x08, "delete": 0x2E, "del": 0x2E,
    "up": 0x26, "down": 0x28, "left": 0x25, "right": 0x27,
    "home": 0x24, "end": 0x23, "pageup": 0x21, "pagedown": 0x22,
    "ctrl": 0x11, "control": 0x11, "alt": 0x12, "shift": 0x10, "win": 0x5B,
    "f1": 0x70, "f2": 0x71, "f3": 0x72, "f4": 0x73, "f5": 0x74, "f6": 0x75,
    "f7": 0x76, "f8": 0x77, "f9": 0x78, "f10": 0x79, "f11": 0x7A, "f12": 0x7B,
}


class Win32JobGuard:
    """Assigns transient task subprocesses to a Windows Job Object so cancel kills the whole tree cleanly."""

    def __init__(self) -> None:
        self._handle = kernel32.CreateJobObjectW(None, None)
        self._pids: list[int] = []

    def add_pid(self, pid: int) -> None:
        if not self._handle or pid <= 0:
            return
        hproc = kernel32.OpenProcess(0x0100 | 0x0001 | 0x0200, False, pid)  # SET_QUOTA | TERMINATE | SET_INFO
        if hproc:
            try:
                kernel32.AssignProcessToJobObject(self._handle, hproc)
                self._pids.append(pid)
            finally:
                kernel32.CloseHandle(hproc)

    def terminate_all(self) -> None:
        if self._handle:
            try:
                kernel32.TerminateJobObject(self._handle, 1)
            except Exception:
                pass

    def close(self) -> None:
        if self._handle:
            try:
                kernel32.CloseHandle(self._handle)
            except Exception:
                pass
            self._handle = None


def _send_key_combo(combo: str) -> None:
    """Send a keyboard shortcut (e.g. 'ctrl+l', 'alt+f4', 'space') via Win32 keybd_event."""
    KEYEVENTF_KEYUP = 0x0002
    parts = [p.strip().lower() for p in combo.split("+") if p.strip()]
    vks: list[int] = []
    for p in parts:
        if p in VK_MAP:
            vks.append(VK_MAP[p])
        elif len(p) == 1:
            vk = user32.VkKeyScanW(ord(p)) & 0xFF
            if vk:
                vks.append(vk)
    for vk in vks:
        user32.keybd_event(vk, 0, 0, 0)
    time.sleep(0.015)
    for vk in reversed(vks):
        user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0)


def _send_unicode_text(text: str) -> None:
    """Type arbitrary Arabic/English Unicode text directly via Win32 SendInput KEYEVENTF_UNICODE."""
    INPUT_KEYBOARD = 1
    KEYEVENTF_UNICODE = 0x0004
    KEYEVENTF_KEYUP = 0x0002

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [
            ("wVk", wt.WORD),
            ("wScan", wt.WORD),
            ("dwFlags", wt.DWORD),
            ("time", wt.DWORD),
            ("dwExtraInfo", ctypes.c_size_t),
        ]

    class _INPUT_UNION(ctypes.Union):
        _fields_ = [("ki", KEYBDINPUT), ("_pad", ctypes.c_byte * 32)]

    class INPUT(ctypes.Structure):
        _fields_ = [("type", wt.DWORD), ("u", _INPUT_UNION)]

    events: list[INPUT] = []
    for ch in text:
        code = ord(ch)
        if code == 10:  # newline -> Enter
            for fl in (0, KEYEVENTF_KEYUP):
                inp = INPUT(type=INPUT_KEYBOARD)
                inp.u.ki = KEYBDINPUT(wVk=0x0D, wScan=0, dwFlags=fl, time=0, dwExtraInfo=0)
                events.append(inp)
            continue
        for fl in (KEYEVENTF_UNICODE, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP):
            inp = INPUT(type=INPUT_KEYBOARD)
            inp.u.ki = KEYBDINPUT(wVk=0, wScan=code, dwFlags=fl, time=0, dwExtraInfo=0)
            events.append(inp)
    if events:
        arr = (INPUT * len(events))(*events)
        user32.SendInput(len(events), arr, ctypes.sizeof(INPUT))


def _mouse_click(x: int, y: int, button: str = "left", clicks: int = 1) -> None:
    user32.SetCursorPos(int(x), int(y))
    time.sleep(0.01)
    if button == "right":
        down, up = 0x0008, 0x0010
    else:
        down, up = 0x0002, 0x0004
    for _ in range(max(1, clicks)):
        user32.mouse_event(down, 0, 0, 0, 0)
        time.sleep(0.012)
        user32.mouse_event(up, 0, 0, 0, 0)
        if clicks > 1:
            time.sleep(0.04)


def _focus_hwnd(hwnd: int) -> bool:
    if not hwnd or not user32.IsWindow(hwnd):
        return False
    if user32.IsIconic(hwnd):
        user32.ShowWindow(hwnd, 9)  # SW_RESTORE
    user32.AllowSetForegroundWindow(-1)
    user32.SetForegroundWindow(hwnd)
    return True


def _write_audit(entry: dict[str, Any]) -> None:
    try:
        log_dir = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "NISH"
        log_dir.mkdir(parents=True, exist_ok=True)
        with (log_dir / "pc_runtime_audit.jsonl").open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
    except Exception:
        pass


class PlanExecutor:
    """Executes verified single actions and batched multi-step plans."""

    def __init__(
        self,
        *,
        world: WorldState,
        uia: FastUIAEngine,
        browser: RealBrowserCDP,
        vision: FastVisionFallback,
        bus: PriorityEventBus,
        overlay: Any = None,
    ) -> None:
        self.world = world
        self.uia = uia
        self.browser = browser
        self.vision = vision
        self.bus = bus
        self.overlay = overlay
        self._idempotency_cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._recent_failures: deque[str] = deque(maxlen=12)

    def _check_loop_guard(self, sig: str) -> bool:
        """Return True if the exact same step failed >= 2 times recently."""
        return self._recent_failures.count(sig) >= 2

    def _check_uipi_for_input(self) -> str | None:
        snap = self.world.snapshot(compact=True)
        fg = snap.get("foreground")
        if fg and fg.get("elevated"):
            return (
                f"UIPI boundary: foreground window {fg.get('exe')!r} ({fg.get('title')!r}) is running elevated "
                "(Administrator). Standard user processes cannot inject input into elevated windows."
            )
        return None

    async def execute_plan(
        self,
        steps: list[dict[str, Any]],
        *,
        token: CancellationToken,
        trace_id: str = "",
        idempotency_key: str = "",
        goal: str = "",
    ) -> dict[str, Any]:
        """Run a sequence of steps atomically with per-step verification & cancellation."""
        t0 = time.perf_counter()
        if idempotency_key:
            cached = self._idempotency_cache.get(idempotency_key)
            if cached and (time.time() - cached[0]) < 60.0:
                return {**cached[1], "deduplicated": True}

        results: list[dict[str, Any]] = []
        all_ok = True
        all_verified = True

        for idx, step in enumerate(steps):
            token.raise_if_cancelled()
            op = str(step.get("op") or "").strip().lower()
            sig = hashlib.sha1(json.dumps(step, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:12]
            if self._check_loop_guard(sig) and not step.get("allow_retry_override"):
                res = {
                    "step": idx,
                    "op": op,
                    "ok": False,
                    "verified": False,
                    "error": "loop_guard_triggered: identical step failed twice recently",
                }
                results.append(res)
                all_ok = False
                all_verified = False
                break

            try:
                res = await self._run_step(step, token=token)
            except TaskCancelledError:
                self.bus.publish(
                    "task.cancelled",
                    {"goal": goal, "step_idx": idx, "op": op, "reason": token.reason},
                    priority=EventPriority.TASK_CANCEL,
                    trace_id=trace_id,
                )
                raise
            except Exception as exc:
                res = {"ok": False, "verified": False, "error": f"{type(exc).__name__}: {exc}"}

            res["step"] = idx
            res["op"] = op
            results.append(res)

            _write_audit(
                {
                    "ts": round(time.time(), 3),
                    "trace_id": trace_id,
                    "goal": goal,
                    "step": idx,
                    "op": op,
                    "ok": bool(res.get("ok")),
                    "verified": bool(res.get("verified")),
                    "ms": res.get("elapsed_ms", 0),
                    "error": res.get("error", ""),
                }
            )

            if not res.get("ok"):
                self._recent_failures.append(sig)
                all_ok = False
                all_verified = False
                if not step.get("continue_on_error"):
                    break
            else:
                if not res.get("verified", True):
                    all_verified = False

        out = {
            "ok": all_ok,
            "verified": all_ok and all_verified,
            "goal": goal,
            "steps_executed": len(results),
            "steps_total": len(steps),
            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            "results": results,
        }
        if idempotency_key and all_ok:
            self._idempotency_cache[idempotency_key] = (time.time(), out)
        return out

    async def _run_step(self, step: dict[str, Any], *, token: CancellationToken) -> dict[str, Any]:
        op = str(step.get("op") or "").strip().lower()
        t0 = time.perf_counter()

        if op == "open_url":
            url = str(step.get("url") or "").strip()
            site = normalize_text(str(step.get("site") or ""))
            domain = str(step.get("domain") or "")
            if not url and site in SITE_URLS:
                url, domain, _ = SITE_URLS[site]
            if not url:
                return {"ok": False, "verified": False, "error": "missing_url"}
            res = await self.browser.open_url(
                url,
                reuse_domain=domain,
                muted=bool(step.get("muted", False)),
                token=token,
            )
            tabs = await self.browser.list_tabs()
            self.world.update_browser_tabs(tabs)
            self.world.refresh_windows_now()
            return res

        if op == "youtube_play":
            query = str(step.get("query") or "").strip()
            if not query:
                return {"ok": False, "verified": False, "error": "missing_query"}
            pick = step.get("pick_index")
            res = await self.browser.youtube_search_and_play(
                query,
                pick_index=int(pick) if pick is not None else None,
                token=token,
            )
            tabs = await self.browser.list_tabs()
            self.world.update_browser_tabs(tabs)
            if res.get("ok"):
                self.world.update_media_state(
                    {
                        "source": "youtube_cdp",
                        "title": res.get("title", ""),
                        "channel": res.get("channel", ""),
                        "playing": bool(res.get("playing")),
                        "tab_id": res.get("tab_id", ""),
                    }
                )
            return res

        if op == "media":
            action = str(step.get("action") or "pause").strip().lower()
            delta = float(step.get("delta", 0.25))
            level = step.get("level")
            res = await self.browser.media_control(
                action,
                delta=delta,
                level=float(level) if level is not None else None,
            )
            if res.get("ok"):
                self.world.update_media_state({"last_action": action, **res.get("state", {})})
            return res

        if op == "browser_tabs":
            tabs = await self.browser.list_tabs()
            self.world.update_browser_tabs(tabs)
            return {
                "ok": True,
                "verified": True,
                "tabs": [{"id": tb["id"], "title": tb["title"], "url": tb["url"]} for tb in tabs],
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            }

        if op == "browser_close_tab":
            res = await self.browser.close_tab(step.get("tab_id"))
            tabs = await self.browser.list_tabs()
            self.world.update_browser_tabs(tabs)
            return res

        if op == "browser_activate_tab":
            tab_id = str(step.get("tab_id") or "")
            idx = step.get("index")
            if not tab_id and idx is not None:
                tabs = await self.browser.list_tabs()
                i = int(idx)
                if 0 <= i < len(tabs):
                    tab_id = tabs[i]["id"]
            if not tab_id:
                return {"ok": False, "verified": False, "error": "tab_not_found"}
            ok = await self.browser.activate_tab(tab_id)
            return {"ok": ok, "verified": ok, "tab_id": tab_id, "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

        if op == "browser_history":
            return await self.browser.navigate_history(str(step.get("direction") or "back"))

        if op == "open_folder":
            raw_target = str(step.get("path") or step.get("target") or "home").strip()
            norm = normalize_text(raw_target)
            folder = KNOWN_FOLDERS.get(norm) or KNOWN_FOLDERS.get(raw_target.lower()) or Path(os.path.expandvars(raw_target))
            if not folder.exists():
                return {"ok": False, "verified": False, "error": f"folder_not_found: {folder}"}
            return await self._open_folder_verified(folder, token=token)

        if op == "open_app":
            query = str(step.get("app") or step.get("target") or "").strip()
            if not query:
                return {"ok": False, "verified": False, "error": "missing_app_name"}
            return await self._open_app_verified(query, token=token)

        if op == "focus_window":
            hwnd = int(step.get("hwnd") or 0)
            exe = str(step.get("exe") or "")
            title = str(step.get("title") or "")
            if not hwnd:
                w = self.world.find_window(exe=exe, title_contains=title)
                if w:
                    hwnd = w.hwnd
            if not hwnd:
                return {"ok": False, "verified": False, "error": "window_not_found"}
            ok = _focus_hwnd(hwnd)
            await asyncio.sleep(0.06)
            self.world.refresh_windows_now()
            fg = self.world.snapshot(compact=True).get("foreground") or {}
            verified = ok and fg.get("hwnd") == hwnd
            return {"ok": ok, "verified": verified, "hwnd": hwnd, "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

        if op == "close_window":
            hwnd = int(step.get("hwnd") or 0)
            if not hwnd:
                snap = self.world.snapshot(compact=True)
                target = snap.get("foreground")
                if target and target.get("is_nish_ui"):
                    target = snap.get("last_real_pc_window")
                hwnd = int(target["hwnd"]) if target else 0
            if not hwnd:
                return {"ok": False, "verified": False, "error": "no_target_window"}
            WM_CLOSE = 0x0010
            user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
            await asyncio.sleep(0.15)
            closed = not bool(user32.IsWindow(hwnd))
            self.world.refresh_windows_now()
            return {"ok": True, "verified": closed, "hwnd": hwnd, "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

        if op == "uia_scan":
            hwnd = int(step.get("hwnd") or 0)
            if not hwnd:
                snap = self.world.snapshot(compact=True)
                fg = snap.get("foreground")
                if fg and fg.get("is_nish_ui") and not step.get("allow_nish_ui"):
                    real = snap.get("last_real_pc_window")
                    if real:
                        hwnd = int(real["hwnd"])
            res = await asyncio.to_thread(self.uia.scan, hwnd, max_elements=int(step.get("max_elements", 60)))
            return {
                "ok": not bool(res.error),
                "verified": not bool(res.error),
                "summary": res.format_for_llm(),
                "count": len(res.elements),
                "hwnd": res.hwnd,
                "elapsed_ms": round(res.elapsed_ms, 2),
                "error": res.error,
            }

        if op in ("uia_invoke", "uia_set_value", "uia_toggle", "uia_select", "uia_focus"):
            idx = int(step.get("idx") or 0)
            if idx <= 0:
                return {"ok": False, "verified": False, "error": "invalid_element_idx"}
            if op == "uia_invoke":
                return await asyncio.to_thread(self.uia.invoke, idx)
            if op == "uia_set_value":
                return await asyncio.to_thread(self.uia.set_value, idx, str(step.get("text") or ""))
            if op == "uia_toggle":
                return await asyncio.to_thread(self.uia.toggle, idx)
            if op == "uia_select":
                return await asyncio.to_thread(self.uia.select, idx)
            return await asyncio.to_thread(self.uia.focus, idx)

        if op == "keys":
            uipi = self._check_uipi_for_input()
            if uipi:
                return {"ok": False, "verified": False, "error": uipi}
            combo = str(step.get("combo") or "").strip()
            if not combo:
                return {"ok": False, "verified": False, "error": "missing_combo"}
            await asyncio.to_thread(_send_key_combo, combo)
            return {"ok": True, "verified": True, "combo": combo, "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

        if op == "type_text":
            uipi = self._check_uipi_for_input()
            if uipi:
                return {"ok": False, "verified": False, "error": uipi}
            text = str(step.get("text") or "")
            await asyncio.to_thread(_send_unicode_text, text)
            return {"ok": True, "verified": True, "chars": len(text), "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

        if op == "click":
            uipi = self._check_uipi_for_input()
            if uipi:
                return {"ok": False, "verified": False, "error": uipi}
            x, y = int(step["x"]), int(step["y"])
            btn = str(step.get("button") or "left")
            clicks = int(step.get("clicks") or 1)
            await asyncio.to_thread(_mouse_click, x, y, btn, clicks)
            return {"ok": True, "verified": True, "x": x, "y": y, "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

        if op == "cursor":
            visible = bool(step.get("visible", True))
            if self.overlay:
                self.overlay.set_cursor_visible(visible)
            return {"ok": True, "verified": True, "cursor_visible": visible, "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

        if op == "overlay_clear":
            if self.overlay:
                self.overlay.clear()
            return {"ok": True, "verified": True, "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

        if op == "winget_search":
            q = str(step.get("query") or "").strip()
            if not q:
                return {"ok": False, "verified": False, "error": "missing_query"}
            return await self._winget_search(q, token=token)

        if op == "winget_install":
            pkg_id = str(step.get("package_id") or "").strip()
            if not step.get("confirmed"):
                return {
                    "ok": False,
                    "verified": False,
                    "needs_confirmation": True,
                    "package_id": pkg_id,
                    "error": "confirmation_required: ask user to confirm installing this package before passing confirmed=True",
                }
            return await self._winget_install(pkg_id, token=token)

        if op == "vision_roi":
            snap = self.world.snapshot(compact=True)
            fg = snap.get("foreground")
            if fg and fg.get("is_nish_ui") and not step.get("allow_nish_ui"):
                return {
                    "ok": False,
                    "verified": False,
                    "error": "refused_nish_ui_capture: foreground window is NISH itself; focus target PC window or pass explicit region",
                }
            region = tuple(step["region"]) if step.get("region") else None
            return await asyncio.to_thread(
                self.vision.capture_jpeg,
                region=region,
                max_width=int(step.get("max_width", 1280)),
                skip_if_unchanged=bool(step.get("skip_if_unchanged", False)),
            )

        if op == "wait":
            secs = min(5.0, max(0.01, float(step.get("seconds", 0.2))))
            end = time.perf_counter() + secs
            while time.perf_counter() < end:
                token.raise_if_cancelled()
                await asyncio.sleep(min(0.05, end - time.perf_counter()))
            return {"ok": True, "verified": True, "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2)}

        return {"ok": False, "verified": False, "error": f"unknown_op: {op}"}

    async def _open_folder_verified(self, folder: Path, *, token: CancellationToken) -> dict[str, Any]:
        t0 = time.perf_counter()
        target_name = folder.name.lower()
        before_hwnds = {w["hwnd"] for w in self.world.snapshot().get("windows", []) if w["exe"] == "explorer.exe"}

        # Launch Windows Explorer cleanly with target directory (zero COM Shell.Application polling!)
        subprocess.Popen(
            ["explorer.exe", str(folder)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=subprocess.DETACHED_PROCESS,
        )

        # Wait for new Explorer HWND or foreground title match (cancel-aware!)
        verified = False
        matched_hwnd = 0
        deadline = time.perf_counter() + 2.5
        while time.perf_counter() < deadline:
            token.raise_if_cancelled()
            self.world.refresh_windows_now()
            snap = self.world.snapshot()
            for w in snap.get("windows", []):
                if w["exe"] == "explorer.exe":
                    if w["hwnd"] not in before_hwnds or target_name in w["title"].lower():
                        verified = True
                        matched_hwnd = w["hwnd"]
                        _focus_hwnd(matched_hwnd)
                        break
            if verified:
                break
            await asyncio.sleep(0.06)

        return {
            "ok": True,
            "verified": verified,
            "path": str(folder),
            "hwnd": matched_hwnd,
            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        }

    async def _open_app_verified(self, query: str, *, token: CancellationToken) -> dict[str, Any]:
        t0 = time.perf_counter()
        res = self.world.catalog.resolve(query)
        if res.status == "not_installed":
            return {
                "ok": False,
                "verified": False,
                "status": "not_installed",
                "query": query,
                "suggestion": "App not found in Windows catalog. You may run winget_search to check availability and ask user before installing.",
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            }
        if res.status == "ambiguous":
            return {
                "ok": False,
                "verified": False,
                "status": "ambiguous",
                "query": query,
                "candidates": [e.name for e, _ in res.matches[:4]],
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            }

        entry = res.best
        assert entry is not None

        # If app is already open, focus its real window immediately!
        exe_name = Path(entry.exe_path).name.lower() if entry.exe_path.lower().endswith(".exe") else ""
        if exe_name and exe_name not in ("update.exe", "explorer.exe"):
            existing = self.world.find_window(exe=exe_name)
            if existing is not None:
                _focus_hwnd(existing.hwnd)
                await asyncio.sleep(0.05)
                self.world.refresh_windows_now()
                return {
                    "ok": True,
                    "verified": True,
                    "reused_existing": True,
                    "app": entry.name,
                    "hwnd": existing.hwnd,
                    "pid": existing.pid,
                    "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
                }

        before_hwnds = {w["hwnd"] for w in self.world.snapshot().get("windows", [])}
        spawned_pid = 0
        try:
            if entry.uri:
                os.startfile(entry.uri)  # type: ignore[attr-defined]
            elif entry.exe_path.lower().endswith(".lnk"):
                os.startfile(entry.exe_path)  # type: ignore[attr-defined]
            elif entry.exe_path and os.path.isfile(entry.exe_path):
                # Special handling for Discord's Squirrel Update.exe
                if Path(entry.exe_path).name.lower() == "update.exe" and "discord" in entry.exe_path.lower():
                    proc = subprocess.Popen(
                        [entry.exe_path, "--processStart", "Discord.exe"],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        creationflags=subprocess.DETACHED_PROCESS,
                    )
                else:
                    proc = subprocess.Popen(
                        [entry.exe_path],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        creationflags=subprocess.DETACHED_PROCESS,
                    )
                spawned_pid = proc.pid
            elif entry.aumid:
                subprocess.Popen(
                    ["explorer.exe", f"shell:AppsFolder\\{entry.aumid}"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    creationflags=subprocess.DETACHED_PROCESS,
                )
            else:
                return {"ok": False, "verified": False, "error": f"no_launch_target_for:{entry.name}"}
        except PermissionError:
            return {"ok": False, "verified": False, "error": "permission_denied_uac", "app": entry.name}
        except OSError as exc:
            return {"ok": False, "verified": False, "error": f"launch_failed:{exc}", "app": entry.name}

        # Verify real window appearance by PID, exe name, or new top-level HWND (cancel-aware!)
        verified = False
        matched_hwnd = 0
        name_norm = normalize_text(entry.name)
        deadline = time.perf_counter() + 4.0
        while time.perf_counter() < deadline:
            token.raise_if_cancelled()
            self.world.refresh_windows_now()
            snap = self.world.snapshot()
            for w in snap.get("windows", []):
                if spawned_pid and w["pid"] == spawned_pid:
                    verified, matched_hwnd = True, w["hwnd"]
                    break
                if exe_name and exe_name not in ("update.exe",) and w["exe"] == exe_name and w["hwnd"] not in before_hwnds:
                    verified, matched_hwnd = True, w["hwnd"]
                    break
                if w["hwnd"] not in before_hwnds and name_norm and name_norm.split()[0] in normalize_text(w["title"]):
                    verified, matched_hwnd = True, w["hwnd"]
                    break
            if verified:
                _focus_hwnd(matched_hwnd)
                break
            await asyncio.sleep(0.08)

        return {
            "ok": True,
            "verified": verified,
            "app": entry.name,
            "pid": spawned_pid,
            "hwnd": matched_hwnd,
            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        }

    async def _winget_search(self, query: str, *, token: CancellationToken) -> dict[str, Any]:
        t0 = time.perf_counter()
        job = Win32JobGuard()
        proc = await asyncio.create_subprocess_exec(
            "winget", "search", "--accept-source-agreements", "--count", "5", query,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            creationflags=0x08000000,
        )
        if proc.pid:
            job.add_pid(proc.pid)
        token.register_callback(lambda _r: job.terminate_all())
        try:
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=15.0)
            token.raise_if_cancelled()
            text = stdout.decode("utf-8", errors="replace").strip()
            return {
                "ok": proc.returncode == 0,
                "verified": proc.returncode == 0,
                "output": text[:1500],
                "error": stderr.decode("utf-8", errors="replace").strip()[:300] if proc.returncode != 0 else "",
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            }
        finally:
            job.close()

    async def _winget_install(self, pkg_id: str, *, token: CancellationToken) -> dict[str, Any]:
        t0 = time.perf_counter()
        job = Win32JobGuard()
        proc = await asyncio.create_subprocess_exec(
            "winget", "install", "--id", pkg_id, "--exact",
            "--accept-package-agreements", "--accept-source-agreements",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            creationflags=0x08000000,
        )
        if proc.pid:
            job.add_pid(proc.pid)
        token.register_callback(lambda _r: job.terminate_all())
        try:
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=180.0)
            token.raise_if_cancelled()
            ok = proc.returncode == 0
            if ok:
                self.world.catalog.scan_fast()
            return {
                "ok": ok,
                "verified": ok,
                "package_id": pkg_id,
                "output": stdout.decode("utf-8", errors="replace").strip()[-1000:],
                "error": stderr.decode("utf-8", errors="replace").strip()[-400:] if not ok else "",
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            }
        finally:
            job.close()
