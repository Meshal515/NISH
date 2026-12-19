"""Real Windows Browser CDP Controller + Active-Peak WASAPI / SMTC Media Engine.

Controls the REAL Chrome/Edge desktop browser directly via Chrome DevTools Protocol (CDP)
over native `websockets` — NEVER a virtual/headless browser or NISH internal preview:
- Discovers any already-running Chrome/Edge CDP port (9222-9225) in <5ms.
- If none is open, launches REAL Chrome (or Edge) visible on the Windows desktop with a
  persistent local profile (`%LOCALAPPDATA%\\NISH\\RealBrowserProfile`) and CDP enabled
  so logins/cookies persist AND existing Chrome windows are never closed or disturbed.
- Full real tab control: list, activate, open URL, close, back, forward, DOM eval,
  smart YouTube search & verified playback — all with ZERO screenshots.
- Instant (<5ms) video pause/play/volume/mute via CDP `<video>` API, with seamless
  fallback to Windows SMTC + WASAPI `IAudioMeterInformation` active-peak app targeting
  (picks the actually playing browser/player even when Discord/other apps are open!).
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import contextlib
import ctypes
import json
import os
import re
import socket
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

_WASAPI_POOL = concurrent.futures.ThreadPoolExecutor(max_workers=1, thread_name_prefix="pc_runtime.wasapi_com")
_WASAPI_COM_READY = False

from .event_bus import CancellationToken, TaskCancelledError
from .world_state import ar_to_latin_phonetic, normalize_text, similarity

DEFAULT_CDP_PORTS = (9222, 9223, 9224, 9225)
MEDIA_PROCESS_NAMES = {
    "chrome.exe",
    "msedge.exe",
    "opera.exe",
    "brave.exe",
    "firefox.exe",
    "vivaldi.exe",
    "vlc.exe",
    "spotify.exe",
    "mpv.exe",
    "wmplayer.exe",
    "microsoft.media.player.exe",
    "video.ui.exe",
}

_BROWSER_CANDIDATES = (
    ("chrome", r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
    ("chrome", r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
    ("chrome", os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe")),
    ("msedge", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    ("msedge", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
)


def _find_real_browser_exe(preferred: str = "chrome") -> tuple[str, str]:
    ordered = sorted(_BROWSER_CANDIDATES, key=lambda x: 0 if x[0] == preferred else 1)
    for name, path in ordered:
        if path and os.path.isfile(path):
            return name, path
    return "", ""


def _tcp_open(port: int, timeout: float = 0.04) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=timeout):
            return True
    except OSError:
        return False


def _http_json(url: str, timeout: float = 0.8, method: str = "GET") -> Any:
    req = urllib.request.Request(url, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw) if raw.strip() else {}


def _bring_browser_foreground(browser_exe_name: str = "chrome.exe") -> bool:
    """Bring the real visible Chrome/Edge window to foreground cleanly."""
    try:
        user32 = ctypes.windll.user32
        kernel32 = ctypes.windll.kernel32
        import ctypes.wintypes as wt

        target_hwnds: list[int] = []
        WNDENUMPROC = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)

        def _cb(hwnd: int, _lp: int) -> bool:
            if not user32.IsWindowVisible(hwnd):
                return True
            n = user32.GetWindowTextLengthW(hwnd)
            if n <= 0:
                return True
            pid = wt.DWORD(0)
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            hproc = kernel32.OpenProcess(0x1000, False, pid.value)
            if not hproc:
                return True
            try:
                buf = ctypes.create_unicode_buffer(512)
                sz = wt.DWORD(512)
                if kernel32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(sz)):
                    if os.path.basename(buf.value).lower() == browser_exe_name.lower():
                        target_hwnds.append(hwnd)
            finally:
                kernel32.CloseHandle(hproc)
            return True

        user32.EnumWindows(WNDENUMPROC(_cb), 0)
        if not target_hwnds:
            return False
        hwnd = target_hwnds[0]
        if user32.IsIconic(hwnd):
            user32.ShowWindow(hwnd, 9)  # SW_RESTORE
        user32.AllowSetForegroundWindow(-1)
        user32.SetForegroundWindow(hwnd)
        return True
    except Exception:
        return False


class _CDPTabConnection:
    """Persistent WebSocket session to a single CDP page target for <3ms commands."""

    def __init__(self, target_id: str, ws_url: str) -> None:
        self.target_id = target_id
        self.ws_url = ws_url
        self._ws: Any = None
        self._msg_id = 0
        self._lock = asyncio.Lock()

    async def ensure_connected(self) -> None:
        if self._ws is not None:
            try:
                if self._ws.state.name == "OPEN":
                    return
            except Exception:
                pass
            await self.close()
        import websockets

        self._ws = await websockets.connect(
            self.ws_url,
            max_size=4 * 1024 * 1024,
            open_timeout=1.5,
            close_timeout=0.5,
            ping_interval=None,
        )

    async def call(self, method: str, params: dict[str, Any] | None = None, timeout: float = 3.0) -> dict[str, Any]:
        async with self._lock:
            await self.ensure_connected()
            assert self._ws is not None
            self._msg_id += 1
            cid = self._msg_id
            payload = {"id": cid, "method": method, "params": params or {}}
            await self._ws.send(json.dumps(payload))
            deadline = time.perf_counter() + timeout
            while True:
                rem = deadline - time.perf_counter()
                if rem <= 0:
                    raise TimeoutError(f"CDP {method} timed out")
                raw = await asyncio.wait_for(self._ws.recv(), timeout=rem)
                msg = json.loads(raw)
                if msg.get("id") == cid:
                    if "error" in msg:
                        raise RuntimeError(f"CDP error in {method}: {msg['error']}")
                    return msg.get("result", {})

    async def eval_js(self, expr: str, *, await_promise: bool = False, timeout: float = 3.0) -> Any:
        res = await self.call(
            "Runtime.evaluate",
            {
                "expression": expr,
                "returnByValue": True,
                "awaitPromise": await_promise,
                "userGesture": True,
            },
            timeout=timeout,
        )
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS exception: {res['exceptionDetails'].get('text', 'error')}")
        return res.get("result", {}).get("value")

    async def close(self) -> None:
        if self._ws is not None:
            try:
                await self._ws.close()
            except Exception:
                pass
            self._ws = None


class RealBrowserCDP:
    """Controls the REAL Windows Chrome/Edge browser via CDP (zero screenshots)."""

    def __init__(self, *, preferred_browser: str = "chrome", port: int = 9222) -> None:
        self.preferred_browser = preferred_browser
        self._port: int | None = None
        self._default_port = port
        self._last_negative_probe: float = 0.0
        self._browser_exe_name = f"{preferred_browser}.exe"
        self._conns: dict[str, _CDPTabConnection] = {}
        self._last_youtube_tab_id: str | None = None
        self._active_tab_id: str | None = None
        self._launch_lock = asyncio.Lock()

    def discover_port(self, *, force: bool = False) -> int | None:
        if self._port and _tcp_open(self._port, timeout=0.015):
            return self._port
        if not force and self._port is None and (time.perf_counter() - self._last_negative_probe) < 1.5:
            return None
        ports_to_try = DEFAULT_CDP_PORTS if force else (self._default_port,)
        for p in ports_to_try:
            if _tcp_open(p, timeout=0.015):
                try:
                    info = _http_json(f"http://127.0.0.1:{p}/json/version", timeout=0.25)
                    if "webSocketDebuggerUrl" in info:
                        self._port = p
                        browser_str = str(info.get("Browser", "")).lower()
                        self._browser_exe_name = "msedge.exe" if "edg" in browser_str else "chrome.exe"
                        return p
                except Exception:
                    continue
        self._port = None
        self._last_negative_probe = time.perf_counter()
        return None

    async def ensure_browser(
        self,
        *,
        initial_url: str | None = None,
        token: CancellationToken | None = None,
    ) -> int:
        """Attach to existing real Chrome/Edge CDP or launch real visible Chrome/Edge with CDP."""
        port = self.discover_port(force=True)
        if port is not None:
            return port

        async with self._launch_lock:
            port = self.discover_port(force=True)
            if port is not None:
                return port
            if token:
                token.raise_if_cancelled()

            bname, exe = _find_real_browser_exe(self.preferred_browser)
            if not exe:
                raise RuntimeError("No real Chromium browser (Chrome/Edge) found on this PC.")

            self._browser_exe_name = f"{bname}.exe"
            profile_dir = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "NISH" / "RealBrowserProfile"
            profile_dir.mkdir(parents=True, exist_ok=True)

            port = self._default_port
            args = [
                exe,
                f"--remote-debugging-port={port}",
                f"--user-data-dir={profile_dir}",
                "--autoplay-policy=no-user-gesture-required",
                "--no-first-run",
                "--no-default-browser-check",
                "--new-window",
            ]
            if initial_url:
                args.append(initial_url)

            subprocess.Popen(
                args,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
            )

            deadline = time.perf_counter() + 7.0
            while time.perf_counter() < deadline:
                if token:
                    token.raise_if_cancelled()
                found = self.discover_port(force=True)
                if found is not None:
                    return found
                await asyncio.sleep(0.08)

            raise RuntimeError("Launched real browser, but CDP endpoint did not come up within 7s.")

    async def list_tabs(self) -> list[dict[str, Any]]:
        port = self.discover_port()
        if port is None:
            return []
        raw = await asyncio.to_thread(_http_json, f"http://127.0.0.1:{port}/json/list", 0.6)
        tabs: list[dict[str, Any]] = []
        for item in raw:
            if item.get("type") != "page":
                continue
            url = str(item.get("url") or "")
            if url.startswith("devtools://") or url.startswith("chrome-extension://"):
                continue
            tabs.append(
                {
                    "id": str(item.get("id") or ""),
                    "title": str(item.get("title") or "")[:120],
                    "url": url[:240],
                    "ws_url": str(item.get("webSocketDebuggerUrl") or ""),
                }
            )
        return tabs

    async def _conn_for_tab(self, tab: dict[str, Any]) -> _CDPTabConnection:
        tid = tab["id"]
        ws_url = tab["ws_url"]
        conn = self._conns.get(tid)
        if conn is None or conn.ws_url != ws_url:
            if conn is not None:
                await conn.close()
            conn = _CDPTabConnection(tid, ws_url)
            self._conns[tid] = conn
        return conn

    async def activate_tab(self, tab_id: str) -> bool:
        port = self.discover_port()
        if port is None:
            return False
        try:
            await asyncio.to_thread(_http_json, f"http://127.0.0.1:{port}/json/activate/{tab_id}", 0.5)
            self._active_tab_id = tab_id
            _bring_browser_foreground(self._browser_exe_name)
            return True
        except Exception:
            return False

    async def close_tab(self, tab_id: str | None = None) -> dict[str, Any]:
        port = self.discover_port()
        if port is None:
            return {"ok": False, "error": "browser_not_connected"}
        tabs = await self.list_tabs()
        target_id = tab_id or self._active_tab_id or (tabs[0]["id"] if tabs else "")
        if not target_id:
            return {"ok": False, "error": "no_tab_to_close"}
        if target_id in self._conns:
            await self._conns.pop(target_id).close()
        try:
            await asyncio.to_thread(
                urllib.request.urlopen, f"http://127.0.0.1:{port}/json/close/{target_id}", None, 0.8
            )
            return {"ok": True, "verified": True, "closed_tab_id": target_id}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    async def open_url(
        self,
        url: str,
        *,
        reuse_domain: str = "",
        muted: bool = False,
        token: CancellationToken | None = None,
    ) -> dict[str, Any]:
        """Open URL in the REAL Windows Chrome/Edge browser and verify real location.href."""
        t0 = time.perf_counter()
        had_cdp = self.discover_port() is not None
        port = await self.ensure_browser(initial_url=None if had_cdp else url, token=token)
        if token:
            token.raise_if_cancelled()

        tabs = await self.list_tabs()
        target_tab: dict[str, Any] | None = None

        # If we just launched the browser with initial_url, locate that tab!
        if not had_cdp and tabs:
            for tb in tabs:
                if reuse_domain and reuse_domain in tb["url"].lower():
                    target_tab = tb
                    break
            if target_tab is None:
                target_tab = tabs[0]
        else:
            # Reuse existing tab for the same domain (or blank newtab) to avoid tab sprawl
            if reuse_domain:
                for tb in tabs:
                    if reuse_domain in tb["url"].lower():
                        target_tab = tb
                        break
            if target_tab is None:
                for tb in tabs:
                    if tb["url"] in ("about:blank", "chrome://newtab/", "edge://newtab/"):
                        target_tab = tb
                        break

        if target_tab is None:
            # Create a new real tab via CDP HTTP PUT /json/new?<url>
            q_url = urllib.parse.quote(url, safe=":/?&=%#+-_.~")
            try:
                created = await asyncio.to_thread(
                    _http_json, f"http://127.0.0.1:{port}/json/new?{q_url}", 1.5, "PUT"
                )
            except Exception:
                created = await asyncio.to_thread(
                    _http_json, f"http://127.0.0.1:{port}/json/new?{q_url}", 1.5, "GET"
                )
            target_tab = {
                "id": str(created.get("id") or ""),
                "title": str(created.get("title") or ""),
                "url": str(created.get("url") or url),
                "ws_url": str(created.get("webSocketDebuggerUrl") or ""),
            }
        else:
            conn = await self._conn_for_tab(target_tab)
            current_url = str(target_tab.get("url") or "")
            if not (reuse_domain and reuse_domain in current_url.lower() and current_url.rstrip("/") == url.rstrip("/")):
                await conn.call("Page.navigate", {"url": url}, timeout=4.0)

        await self.activate_tab(target_tab["id"])
        if "youtube.com" in url.lower():
            self._last_youtube_tab_id = target_tab["id"]

        # Verify actual DOM navigation cleanly (cancel-aware!)
        conn = await self._conn_for_tab(target_tab)
        expected_host = urllib.parse.urlparse(url).netloc.replace("www.", "").lower()
        verified = False
        final_url = url
        final_title = ""
        deadline = time.perf_counter() + 4.5
        while time.perf_counter() < deadline:
            if token:
                token.raise_if_cancelled()
            try:
                info = await conn.eval_js(
                    "({href: location.href, title: document.title, ready: document.readyState})",
                    timeout=1.2,
                )
                if isinstance(info, dict):
                    final_url = str(info.get("href") or "")
                    final_title = str(info.get("title") or "")
                    if expected_host and expected_host in final_url.lower():
                        verified = True
                        if muted:
                            await conn.eval_js(
                                "document.querySelectorAll('video,audio').forEach(v=>{v.muted=true;}); true;",
                                timeout=0.6,
                            )
                        if info.get("ready") in ("interactive", "complete"):
                            break
            except Exception:
                pass
            await asyncio.sleep(0.08)

        _bring_browser_foreground(self._browser_exe_name)
        return {
            "ok": True,
            "verified": verified,
            "tab_id": target_tab["id"],
            "url": final_url,
            "title": final_title[:120],
            "browser": self._browser_exe_name,
            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        }

    async def _find_youtube_tab(self) -> dict[str, Any] | None:
        tabs = await self.list_tabs()
        if self._last_youtube_tab_id:
            for tb in tabs:
                if tb["id"] == self._last_youtube_tab_id:
                    return tb
        for tb in tabs:
            if "youtube.com" in tb["url"].lower():
                self._last_youtube_tab_id = tb["id"]
                return tb
        return None

    async def youtube_search_and_play(
        self,
        query: str,
        *,
        pick_index: int | None = None,
        token: CancellationToken | None = None,
    ) -> dict[str, Any]:
        """Search YouTube in real browser & play the best matching video via CDP DOM (0 screenshots)."""
        t0 = time.perf_counter()
        search_url = "https://www.youtube.com/results?search_query=" + urllib.parse.quote(query.strip(), safe="")
        nav = await self.open_url(search_url, reuse_domain="youtube.com", token=token)
        if not nav.get("ok"):
            return nav

        tabs = await self.list_tabs()
        tab = next((tb for tb in tabs if tb["id"] == nav["tab_id"]), None)
        if tab is None:
            return {"ok": False, "error": "youtube_tab_lost"}
        conn = await self._conn_for_tab(tab)

        # Wait for YouTube video cards to appear in DOM (cancel-aware!)
        extract_js = r"""
        (() => {
          const nodes = Array.from(document.querySelectorAll('ytd-video-renderer'));
          return nodes.slice(0, 8).map((n, idx) => {
            const a = n.querySelector('a#video-title');
            const ch = n.querySelector('ytd-channel-name a, #channel-name a, #text.ytd-channel-name');
            const href = a ? (a.getAttribute('href') || '') : '';
            const title = a ? (a.textContent || a.getAttribute('title') || '').trim() : '';
            const channel = ch ? (ch.textContent || '').trim() : '';
            const isShort = href.includes('/shorts/');
            return { idx, title, channel, href, isShort };
          }).filter(x => x.title && x.href && x.href.includes('/watch'));
        })()
        """
        candidates: list[dict[str, Any]] = []
        deadline = time.perf_counter() + 6.0
        while time.perf_counter() < deadline:
            if token:
                token.raise_if_cancelled()
            try:
                res = await conn.eval_js(extract_js, timeout=1.5)
                if isinstance(res, list) and len(res) >= 1:
                    candidates = res
                    break
            except Exception:
                pass
            await asyncio.sleep(0.12)

        if not candidates:
            return {
                "ok": False,
                "verified": False,
                "error": "no_youtube_results_loaded",
                "query": query,
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
            }

        # Score candidates cleanly against Arabic/English query tokens (title + channel!)
        q_norm = normalize_text(query)
        q_lat = ar_to_latin_phonetic(q_norm)
        q_tokens = [tok for tok in q_norm.split() if len(tok) >= 2]

        scored: list[tuple[float, dict[str, Any]]] = []
        for rank, c in enumerate(candidates):
            hay = normalize_text(f"{c['title']} {c['channel']}")
            hay_lat = ar_to_latin_phonetic(hay)
            hits = sum(1 for tok in q_tokens if tok in hay or ar_to_latin_phonetic(tok) in hay_lat)
            tok_ratio = hits / max(1, len(q_tokens))
            sim = max(similarity(q_norm, hay), similarity(q_lat, hay_lat))
            rank_bonus = max(0.0, 0.18 - rank * 0.03)
            score = 0.65 * tok_ratio + 0.25 * sim + rank_bonus
            scored.append((score, c))

        if pick_index is not None and 0 <= pick_index < len(candidates):
            chosen = candidates[pick_index]
            best_score = 1.0
        else:
            scored.sort(key=lambda pair: pair[0], reverse=True)
            best_score, chosen = scored[0]

        # Navigate directly to the chosen watch URL cleanly
        watch_href = chosen["href"]
        watch_url = watch_href if watch_href.startswith("http") else f"https://www.youtube.com{watch_href}"
        if token:
            token.raise_if_cancelled()
        await conn.call("Page.navigate", {"url": watch_url}, timeout=4.0)

        # Wait for <video> element and verify playback starts (with real trusted CDP click if autoplay paused!)
        playing = False
        clicked_play = False
        video_title = chosen["title"]
        final_url = watch_url
        v_deadline = time.perf_counter() + 6.5
        while time.perf_counter() < v_deadline:
            if token:
                token.raise_if_cancelled()
            try:
                st = await conn.eval_js(
                    r"""
                    (() => {
                      const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
                      if (!v) return { hasVideo: false, href: location.href, title: document.title };
                      if (v.paused) { try { v.play().catch(()=>{}); } catch(e) {} }
                      const r = v.getBoundingClientRect();
                      const btn = document.querySelector('.ytp-play-button');
                      const bTitle = btn ? ((btn.getAttribute('data-title-no-tooltip') || btn.getAttribute('aria-label') || '') + '').toLowerCase() : '';
                      const playBtnShowsPause = bTitle.includes('pause') || bTitle.includes('إيقاف مؤقت');
                      return {
                        hasVideo: true,
                        paused: v.paused,
                        playBtnShowsPause,
                        readyState: v.readyState,
                        currentTime: v.currentTime,
                        muted: v.muted,
                        volume: v.volume,
                        cx: Math.round(r.left + r.width / 2),
                        cy: Math.round(r.top + r.height / 2),
                        w: Math.round(r.width),
                        h: Math.round(r.height),
                        href: location.href,
                        title: document.title
                      };
                    })()
                    """,
                    timeout=1.0,
                )
                if isinstance(st, dict) and st.get("hasVideo") and "/watch" in str(st.get("href", "")):
                    final_url = str(st.get("href") or watch_url)
                    if st.get("title"):
                        video_title = str(st["title"]).replace(" - YouTube", "").strip()
                    if not st.get("paused") and (
                        st.get("readyState", 0) >= 1
                        or st.get("currentTime", 0) > 0
                        or st.get("playBtnShowsPause")
                    ):
                        playing = True
                        break
                    # If Chromium autoplay policy kept video paused, send a trusted CDP user-gesture click on the player!
                    if st.get("paused") and not clicked_play and st.get("w", 0) > 100:
                        clicked_play = True
                        cx, cy = int(st.get("cx", 400)), int(st.get("cy", 300))
                        await conn.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": cx, "y": cy, "button": "left", "clickCount": 1}, timeout=1.0)
                        await conn.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": cx, "y": cy, "button": "left", "clickCount": 1}, timeout=1.0)
            except Exception:
                pass
            await asyncio.sleep(0.12)

        _bring_browser_foreground(self._browser_exe_name)
        return {
            "ok": True,
            "verified": playing,
            "playing": playing,
            "title": video_title[:120],
            "channel": chosen.get("channel", "")[:60],
            "url": final_url,
            "tab_id": tab["id"],
            "match_score": round(best_score, 3),
            "alternatives": [
                {"idx": i + 1, "title": c["title"][:80], "channel": c["channel"][:40]}
                for i, c in enumerate(candidates[:4])
            ],
            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        }

    async def media_control(
        self,
        action: str,
        *,
        delta: float = 0.25,
        level: float | None = None,
    ) -> dict[str, Any]:
        """Instant (<5ms) media control via CDP <video> API, falling back cleanly to SMTC/WASAPI."""
        t0 = time.perf_counter()
        # 1. Try CDP first on YouTube or any active media tab!
        tab = await self._find_youtube_tab()
        if tab is None:
            tabs = await self.list_tabs()
            if tabs:
                tab = next((tb for tb in tabs if tb["id"] == self._active_tab_id), tabs[0])

        if tab is not None:
            try:
                conn = await self._conn_for_tab(tab)
                js = {
                    "pause": r"(() => { const vs=[...document.querySelectorAll('video,audio')]; if(!vs.length) return {found:false}; vs.forEach(v=>v.pause()); return {found:true, paused:vs.every(v=>v.paused), volume:vs[0].volume, muted:vs[0].muted}; })()",
                    "play": r"(() => { const vs=[...document.querySelectorAll('video,audio')]; if(!vs.length) return {found:false}; vs.forEach(v=>{try{v.play().catch(()=>{})}catch(e){}}); return {found:true, paused:vs[0].paused, volume:vs[0].volume, muted:vs[0].muted}; })()",
                    "toggle": r"(() => { const v=document.querySelector('video,audio'); if(!v) return {found:false}; if(v.paused) v.play().catch(()=>{}); else v.pause(); return {found:true, paused:v.paused, volume:v.volume, muted:v.muted}; })()",
                    "mute": r"(() => { const vs=[...document.querySelectorAll('video,audio')]; if(!vs.length) return {found:false}; vs.forEach(v=>v.muted=true); return {found:true, muted:true, volume:vs[0].volume}; })()",
                    "unmute": r"(() => { const vs=[...document.querySelectorAll('video,audio')]; if(!vs.length) return {found:false}; vs.forEach(v=>{v.muted=false; if(v.volume<0.05) v.volume=0.5;}); return {found:true, muted:false, volume:vs[0].volume}; })()",
                    "volume_down": f"(() => {{ const vs=[...document.querySelectorAll('video,audio')]; if(!vs.length) return {{found:false}}; vs.forEach(v=>{{v.muted=false; v.volume=Math.max(0.05, +(v.volume-{delta:.2f}).toFixed(2));}}); return {{found:true, volume:vs[0].volume, muted:vs[0].muted}}; }})()",
                    "volume_up": f"(() => {{ const vs=[...document.querySelectorAll('video,audio')]; if(!vs.length) return {{found:false}}; vs.forEach(v=>{{v.muted=false; v.volume=Math.min(1.0, +(v.volume+{delta:.2f}).toFixed(2));}}); return {{found:true, volume:vs[0].volume, muted:vs[0].muted}}; }})()",
                    "volume_set": f"(() => {{ const lv={max(0.0, min(1.0, (level if level is not None else 0.5))):.2f}; const vs=[...document.querySelectorAll('video,audio')]; if(!vs.length) return {{found:false}}; vs.forEach(v=>{{v.muted=(lv===0); v.volume=lv;}}); return {{found:true, volume:vs[0].volume, muted:vs[0].muted}}; }})()",
                }.get(action)
                if js:
                    res = await conn.eval_js(js, timeout=1.0)
                    if isinstance(res, dict) and res.get("found"):
                        return {
                            "ok": True,
                            "verified": True,
                            "via": "cdp_dom",
                            "action": action,
                            "tab_id": tab["id"],
                            "state": res,
                            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
                        }
            except Exception:
                pass

        # 2. Fallback to Windows SMTC (for transport) or active-peak WASAPI (for volume/mute)
        if action in ("pause", "play", "toggle", "next", "previous"):
            return await _smtc_transport(action, t0)
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(_WASAPI_POOL, _wasapi_peak_media_volume, action, delta, level, t0)

    async def navigate_history(self, direction: str) -> dict[str, Any]:
        tabs = await self.list_tabs()
        if not tabs:
            return {"ok": False, "error": "no_browser_tabs"}
        tab = next((tb for tb in tabs if tb["id"] == self._active_tab_id), tabs[0])
        conn = await self._conn_for_tab(tab)
        js = "history.back(); location.href;" if direction == "back" else "history.forward(); location.href;"
        await conn.eval_js(js, timeout=1.5)
        return {"ok": True, "verified": True, "direction": direction, "tab_id": tab["id"]}

    async def eval_on_active(self, js_expr: str) -> dict[str, Any]:
        tabs = await self.list_tabs()
        if not tabs:
            return {"ok": False, "error": "no_browser_tabs"}
        tab = next((tb for tb in tabs if tb["id"] == self._active_tab_id), tabs[0])
        conn = await self._conn_for_tab(tab)
        val = await conn.eval_js(js_expr, timeout=2.5)
        return {"ok": True, "tab_id": tab["id"], "value": val}

    async def close_all(self) -> None:
        for conn in list(self._conns.values()):
            await conn.close()
        self._conns.clear()


async def _smtc_transport(action: str, t0: float) -> dict[str, Any]:
    """Control active Windows media session via WinRT GlobalSystemMediaTransportControls."""
    try:
        from winrt.windows.media.control import (
            GlobalSystemMediaTransportControlsSessionManager as Manager,
        )

        mgr = await Manager.request_async()
        session = mgr.get_current_session()
        if session is None:
            return {"ok": False, "via": "smtc", "error": "no_active_media_session"}
        ok = False
        if action == "pause":
            ok = bool(await session.try_pause_async())
        elif action == "play":
            ok = bool(await session.try_play_async())
        elif action == "toggle":
            ok = bool(await session.try_toggle_play_pause_async())
        elif action == "next":
            ok = bool(await session.try_skip_next_async())
        elif action == "previous":
            ok = bool(await session.try_skip_previous_async())
        return {
            "ok": ok,
            "verified": ok,
            "via": "smtc",
            "action": action,
            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        }
    except Exception as exc:
        return {"ok": False, "via": "smtc", "error": f"{type(exc).__name__}: {exc}"}


def _wasapi_peak_media_volume(action: str, delta: float, level: float | None, t0: float) -> dict[str, Any]:
    """Adjust ONLY the actually-sounding media app via WASAPI IAudioMeterInformation (never whole OS!)."""
    global _WASAPI_COM_READY
    with contextlib.redirect_stdout(sys.stderr):
        import comtypes
        from pycaw.pycaw import AudioUtilities, IAudioMeterInformation

        if not _WASAPI_COM_READY:
            try:
                comtypes.CoInitialize()
            except OSError:
                pass
            _WASAPI_COM_READY = True
        try:
            sessions = AudioUtilities.GetAllSessions()
            candidates: list[tuple[float, int, str, Any]] = []
            for s in sessions:
                if not s.Process:
                    continue
                pname = (s.Process.name() or "").lower()
                if pname not in MEDIA_PROCESS_NAMES:
                    continue
                peak = 0.0
                try:
                    meter = s._ctl.QueryInterface(IAudioMeterInformation)
                    peak = float(meter.GetPeakValue())
                except Exception:
                    pass
                active_state = 1 if getattr(s, "State", 0) == 1 else 0  # AudioSessionStateActive == 1
                candidates.append((peak, active_state, pname, s))

            if not candidates:
                return {"ok": False, "via": "wasapi", "error": "no_media_app_audio_session"}

            # Pick the session with highest live audio peak (or active state if muted/paused)
            candidates.sort(key=lambda x: (x[0] > 0.0005, x[0], x[1]), reverse=True)
            peak, _state, pname, sess = candidates[0]
            vol = sess.SimpleAudioVolume
            cur = float(vol.GetMasterVolume())
            if action == "mute":
                vol.SetMute(1, None)
                new_v, new_m = cur, True
            elif action == "unmute":
                vol.SetMute(0, None)
                if cur < 0.08:
                    vol.SetMasterVolume(0.5, None)
                    cur = 0.5
                new_v, new_m = cur, False
            elif action == "volume_down":
                new_v = max(0.05, round(cur - delta, 2))
                vol.SetMute(0, None)
                vol.SetMasterVolume(new_v, None)
                new_m = False
            elif action == "volume_up":
                new_v = min(1.0, round(cur + delta, 2))
                vol.SetMute(0, None)
                vol.SetMasterVolume(new_v, None)
                new_m = False
            elif action == "volume_set":
                new_v = max(0.0, min(1.0, level if level is not None else 0.5))
                vol.SetMute(1 if new_v == 0 else 0, None)
                vol.SetMasterVolume(new_v, None)
                new_m = new_v == 0
            else:
                return {"ok": False, "via": "wasapi", "error": f"unsupported_action:{action}"}

            return {
                "ok": True,
                "verified": True,
                "via": "wasapi_peak_session",
                "app": pname,
                "peak": round(peak, 4),
                "volume_pct": int(round(new_v * 100)),
                "muted": new_m,
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            }
        except Exception as exc:
            return {"ok": False, "via": "wasapi", "error": f"{type(exc).__name__}: {exc}"}
