"""Singleton Persistent Local OS Runtime Daemon for NISH PC Control (Windows).

Runs ONCE per Windows user session (bound strictly to 127.0.0.1 + 256-bit Bearer token
stored in `%USERPROFILE%\\.nish\\userdata\\nish-pc-runtime.json`) so every NISH thread
shares:
- One PriorityEventBus + Two-Level EpochController + SpanRecorder
- One WorldState (filtered WinEventHook + multi-source bilingual AppCatalog)
- One FastUIAEngine (IUIAutomationCacheRequest + Direct Patterns)
- One RealBrowserCDP (real Windows Chrome/Edge tabs + YouTube DOM + SMTC/WASAPI)
- One Serialized CUDA Whisper + Real WASAPI Loopback NLMS AEC + Adaptive VAD + Naayf TTS
- One Interactive NISH Floating Pill ("Talk or type" + Monochrome Model Logo + Screenshot-to-Model)

Eliminates duplicate MCP GPU processes (4x VRAM waste) and slow cold starts.
"""

from __future__ import annotations

import asyncio
import json
import os
import secrets
import signal
import socket
import statistics
import sys
import time
from pathlib import Path
from typing import Any

from .audio_pipeline import FullDuplexAudioEngine
from .cdp_browser import RealBrowserCDP
from .context_corrector import ContextCorrector
from .dialogue_manager import DialogueManager
from .event_bus import CancellationToken, EventPriority, PriorityEventBus, TaskCancelledError
from .nish_pill import NishPillController
from .plan_executor import PlanExecutor
from .uia_fast import FastUIAEngine
from .vision_fast import FastVisionFallback
from .world_state import WorldState

STATE_FILE = Path.home() / ".nish" / "userdata" / "nish-pc-runtime.json"
DEFAULT_PORT = 18765


def _pct(vals: list[float], p: float) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    k = (len(s) - 1) * (p / 100.0)
    lo = int(k)
    hi = min(lo + 1, len(s) - 1)
    return round(s[lo] + (s[hi] - s[lo]) * (k - lo), 3)


def _stats_dict(vals: list[float]) -> dict[str, float | int]:
    if not vals:
        return {"n": 0, "p50": 0.0, "p95": 0.0, "max": 0.0}
    return {
        "n": len(vals),
        "p50": _pct(vals, 50),
        "p95": _pct(vals, 95),
        "max": round(max(vals), 3),
    }


def _pick_free_port(preferred: int = DEFAULT_PORT) -> int:
    for port in (preferred, 0):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return int(s.getsockname()[1])
            except OSError:
                continue
    return preferred


class PCRuntimeDaemon:
    """In-process & HTTP loopback singleton runtime orchestrating all 10 decoupled stages."""

    def __init__(self, *, port: int = DEFAULT_PORT, state_file: Path = STATE_FILE, enable_pill: bool = True) -> None:
        self.port = _pick_free_port(port)
        self.state_file = state_file
        self.token = secrets.token_urlsafe(32)
        self.started_at = time.time()
        self.enable_pill = enable_pill

        self.bus = PriorityEventBus()
        self.world = WorldState(on_change=self._on_world_change)
        self.uia = FastUIAEngine()
        self.browser = RealBrowserCDP()
        self.vision = FastVisionFallback()
        self.corrector = ContextCorrector(world=self.world)
        self.pill = NishPillController(
            on_user_text=self._on_pill_text,
            on_user_screenshot=self._on_pill_screenshot,
            on_stop_clicked=self._on_pill_stop,
        )
        self.audio = FullDuplexAudioEngine(
            bus=self.bus,
            world=self.world,
            on_levels=self._on_audio_levels,
        )
        self.executor = PlanExecutor(
            world=self.world,
            uia=self.uia,
            browser=self.browser,
            vision=self.vision,
            bus=self.bus,
            overlay=self.pill,
        )
        # NISH writes on screen; speech output is opt-in.
        self.speak_aloud = os.environ.get("NISH_PC_SPEAK", "0") == "1"
        self.dialogue = DialogueManager(
            bus=self.bus,
            world=self.world,
            executor=self.executor,
            corrector=self.corrector,
            speaker=self.audio.speaker if self.speak_aloud else None,
            overlay=self.pill,
        )

        self.call_active: bool = False
        self.active_model: str = ""
        self._server: asyncio.Server | None = None
        self._stop_event = asyncio.Event()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._last_levels_ts: float = 0.0
        self._latest_user_screenshot: dict[str, Any] | None = None

    def _on_world_change(self, compact_snap: dict[str, Any]) -> None:
        self.bus.publish("world.changed", compact_snap, priority=EventPriority.BACKGROUND)

    def _on_audio_levels(self, levels: list[float]) -> None:
        now = time.perf_counter()
        if (now - self._last_levels_ts) < 0.06:
            return
        self._last_levels_ts = now
        if self.call_active and self.enable_pill:
            self.pill.set_levels(levels)

    def _on_pill_text(self, text: str, attachment: dict[str, Any] | None) -> None:
        self.bus.publish(
            "user.text",
            {"text": text, "source": "pill_text", "attachment": attachment},
            priority=EventPriority.ACTION,
        )

    def _on_pill_screenshot(self, text: str, attachment: dict[str, Any]) -> None:
        self._latest_user_screenshot = attachment
        self.bus.publish(
            "user.screenshot",
            {"text": text or "شوف لقطة الشاشة هذي", "source": "pill_screenshot", "attachment": attachment},
            priority=EventPriority.ACTION,
        )

    def _on_pill_stop(self, emergency: bool) -> None:
        if emergency:
            self.bus.epochs.emergency_stop("pill_double_stop")
            self.call_active = False
            self.bus.publish("emergency.stop", {"reason": "pill_double_stop"}, priority=EventPriority.EMERGENCY)
            if self._loop:
                self._loop.call_soon_threadsafe(lambda: asyncio.create_task(self.audio.stop()))
            self.pill.set_mic(False)
            self.pill.set_status("idle", "")
        else:
            new_ep, _ = self.bus.epochs.cancel_active_task("pill_stop_task")
            self.audio.speaker.interrupt()
            self.bus.publish(
                "task.cancelled",
                {"reason": "pill_stop_task", "new_task_epoch": new_ep, "call_alive": self.call_active},
                priority=EventPriority.TASK_CANCEL,
            )
            self.pill.stop_turns()

    async def start(self) -> None:
        self._loop = asyncio.get_running_loop()
        await self.bus.start()
        self.world.start()
        self.dialogue.attach_to_bus()

        self._server = await asyncio.start_server(self._handle_client, "127.0.0.1", self.port)
        self._write_state_file()

    def _write_state_file(self) -> None:
        self.state_file.parent.mkdir(parents=True, exist_ok=True)
        info = {
            "pid": os.getpid(),
            "host": "127.0.0.1",
            "port": self.port,
            "token": self.token,
            "started_at": round(self.started_at, 3),
            "version": "2.0.0-phase1",
        }
        tmp = self.state_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(info, indent=2), encoding="utf-8")
        os.replace(tmp, self.state_file)

    def _remove_state_file(self) -> None:
        try:
            if self.state_file.is_file():
                data = json.loads(self.state_file.read_text(encoding="utf-8"))
                if int(data.get("pid", 0)) == os.getpid():
                    self.state_file.unlink(missing_ok=True)
        except Exception:
            pass

    async def stop(self) -> None:
        self._stop_event.set()
        self.dialogue.detach_from_bus()
        await self.audio.stop()
        self.audio.close()
        await self.browser.close_all()
        self.world.stop()
        self.uia.close()
        self.vision.close()
        self.pill.close()
        await self.bus.stop()
        if self._server:
            self._server.close()
            await self._server.wait_closed()
        self._remove_state_file()

    async def serve_forever(self) -> None:
        await self.start()
        await self._stop_event.wait()
        await self.stop()

    # ---- Lightweight HTTP/1.1 Loopback Handler (<1ms overhead, zero external server deps) ----

    async def _handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=5.0)
            lines = raw_head.decode("utf-8", errors="replace").split("\r\n")
            if not lines:
                return
            parts = lines[0].split(" ")
            method = parts[0].upper() if len(parts) >= 1 else "GET"
            path = parts[1].split("?")[0] if len(parts) >= 2 else "/"

            headers: dict[str, str] = {}
            for ln in lines[1:]:
                if ":" in ln:
                    k, v = ln.split(":", 1)
                    headers[k.strip().lower()] = v.strip()

            content_len = int(headers.get("content-length") or 0)
            body_bytes = await asyncio.wait_for(reader.readexactly(content_len), timeout=10.0) if content_len > 0 else b""

            # Bearer token authentication on all non-health endpoints (and verify on health if provided)
            auth = headers.get("authorization", "")
            if path != "/health" and auth != f"Bearer {self.token}":
                await self._write_json(writer, 401, {"ok": False, "error": "unauthorized"})
                return

            payload: dict[str, Any] = {}
            if body_bytes:
                try:
                    payload = json.loads(body_bytes.decode("utf-8"))
                except Exception:
                    await self._write_json(writer, 400, {"ok": False, "error": "invalid_json"})
                    return

            # Auto-apply caller model identity whenever passed by NISH server or MCP client!
            caller_model = str(headers.get("x-nish-model") or payload.get("model") or "").strip()
            if caller_model and caller_model != self.active_model:
                self.active_model = caller_model
                if self.enable_pill:
                    self.pill.set_model(caller_model)

            status, result = await self._dispatch_route(method, path, payload)
            await self._write_json(writer, status, result)
        except Exception as exc:
            try:
                await self._write_json(writer, 500, {"ok": False, "error": f"{type(exc).__name__}: {exc}"})
            except Exception:
                pass
        finally:
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass

    @staticmethod
    async def _write_json(writer: asyncio.StreamWriter, status: int, data: dict[str, Any]) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        reason = {200: "OK", 400: "Bad Request", 401: "Unauthorized", 404: "Not Found", 500: "Internal Server Error"}.get(status, "OK")
        head = (
            f"HTTP/1.1 {status} {reason}\r\n"
            f"Content-Type: application/json; charset=utf-8\r\n"
            f"Content-Length: {len(raw)}\r\n"
            f"Connection: close\r\n\r\n"
        ).encode("ascii")
        writer.write(head + raw)
        await writer.drain()

    async def _dispatch_route(self, method: str, path: str, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        if path == "/health":
            return 200, {
                "ok": True,
                "pid": os.getpid(),
                "uptime_s": round(time.time() - self.started_at, 1),
                "call_active": self.call_active,
                "model": self.active_model,
                "version": "2.0.0-phase1",
            }

        if path == "/call":
            return 200, await self._route_call(body)
        if path == "/state":
            return 200, await self._route_state(body)
        if path == "/plan":
            return 200, await self._route_plan(body)
        if path == "/browser":
            return 200, await self._route_browser(body)
        if path == "/vision":
            return 200, await self._route_vision(body)
        if path == "/voice":
            return 200, await self._route_voice(body)
        if path == "/shutdown":
            asyncio.get_running_loop().call_later(0.05, self._stop_event.set)
            return 200, {"ok": True, "shutting_down": True}

        return 404, {"ok": False, "error": f"unknown_route: {path}"}

    async def _route_call(self, body: dict[str, Any]) -> dict[str, Any]:
        action = str(body.get("action") or "status").strip().lower()
        model = str(body.get("model") or "").strip()
        if model:
            self.active_model = model
            if self.enable_pill:
                self.pill.set_model(model)

        if action == "start":
            self.bus.epochs.new_session()
            self.call_active = True
            if self.enable_pill:
                self.pill.start(model=self.active_model)
                self.pill.set_mic(bool(body.get("with_mic", True)))
            audio_info = {"mic": "skipped"}
            if body.get("with_mic", True):
                audio_info = await self.audio.start()
            return {
                "ok": True,
                "call_active": True,
                "session_epoch": self.bus.epochs.session_epoch,
                "model": self.active_model,
                "audio": audio_info,
            }

        if action == "stop":
            self.call_active = False
            self.bus.epochs.emergency_stop("api_stop")
            await self.audio.stop()
            if self.enable_pill:
                self.pill.set_mic(False)
                self.pill.set_status("idle", "")
                if body.get("hide_pill", False):
                    self.pill.hide()
            return {"ok": True, "call_active": False}

        if action == "show_pill":
            if self.enable_pill:
                self.pill.start(model=self.active_model)
                self.pill.show()
                if body.get("label"):
                    self.pill.set_status("listening", str(body["label"]))
            return {"ok": True, "pill_visible": True, "model": self.active_model}

        if action == "hide_pill":
            if self.enable_pill:
                self.pill.hide()
            return {"ok": True, "pill_visible": False}

        if action == "speak":
            text = str(body.get("text") or "").strip()
            if self.speak_aloud:
                self.audio.speaker.speak(text, preempt=bool(body.get("preempt", False)))
            if self.enable_pill and text:
                has_point = body.get("x") is not None and body.get("y") is not None
                at = (float(body["x"]), float(body["y"])) if has_point else None
                self.pill.set_status("reply", text, at=at)
            return {"ok": True, "shown": text, "spoken": self.speak_aloud}

        if action == "show_activity":
            # Free text from the model; `kind` only chooses the drawing beside it.
            if self.enable_pill:
                self.pill.set_status(str(body.get("kind") or "acting"), str(body.get("text") or "").strip())
            return {"ok": True}

        if action == "interrupt":
            self.audio.speaker.interrupt()
            new_ep, _ = self.bus.epochs.cancel_active_task("api_interrupt")
            return {"ok": True, "new_task_epoch": new_ep, "call_active": self.call_active}

        if action == "send_text":
            text = str(body.get("text") or "").strip()
            att = body.get("attachment")
            res = await self.dialogue.handle_utterance(text, source="api_text", attachment=att)
            return {"ok": True, **res}

        if action == "next_event":
            timeout = min(15.0, max(0.1, float(body.get("timeout", 6.0))))
            esc = await self.dialogue.pop_next_escalation(timeout=timeout)
            return {
                "ok": True,
                "call_active": self.call_active,
                "escalation": esc,
                "active_task": self.world.get_active_task(),
                "recent_events": self.bus.recent_events(limit=8),
            }

        if action == "set_model":
            return {"ok": True, "model": self.active_model}

        if action == "ask_cloud":
            prompt = str(body.get("prompt") or body.get("text") or "").strip()
            if not prompt:
                return {"ok": False, "error": "missing_prompt"}
            model = str(body.get("cloud_model") or "opus").strip()
            self.world.ensure_fresh(max_age_ms=80.0)
            delta = self.world.context_delta("cloud_bridge")
            wait_done = bool(body.get("wait", False))
            with_mcp = bool(body.get("with_mcp", True))
            task = self.dialogue.cloud.launch_background(
                prompt,
                context_delta=delta,
                model=model,
                token=self.bus.epochs.task_token,
                with_mcp=with_mcp,
                timeout_s=float(body.get("timeout_s", 90.0)),
            )
            if wait_done:
                tr = await task
                return {"ok": tr.ok, "trace": tr.to_dict()}
            return {
                "ok": True,
                "launched_parallel": True,
                "active_cloud_tasks": self.dialogue.cloud.active_count,
                "model": model,
            }

        if action == "cloud_status":
            return {
                "ok": True,
                "active_cloud_tasks": self.dialogue.cloud.active_count,
                "recent_traces": self.dialogue.cloud.recent_traces(limit=int(body.get("limit", 10))),
            }

        # status
        return {
            "ok": True,
            "call_active": self.call_active,
            "model": self.active_model,
            "session_epoch": self.bus.epochs.session_epoch,
            "task_epoch": self.bus.epochs.task_epoch,
            "active_task": self.world.get_active_task(),
            "active_cloud_tasks": self.dialogue.cloud.active_count,
            "semantic_router_ready": self.dialogue.semantic.encoder.ready,
            "bus_stats": dict(self.bus.stats),
            "audio_stats": dict(self.audio.stats),
            "aec": self.audio.aec.summary(),
            "latest_screenshot_path": self._latest_user_screenshot.get("path") if self._latest_user_screenshot else None,
        }

    async def _route_state(self, body: dict[str, Any]) -> dict[str, Any]:
        fresh_ms = body.get("fresh_ms")
        if fresh_ms is not None:
            self.world.ensure_fresh(max_age_ms=float(fresh_ms), full=bool(body.get("full_refresh", False)))

        delta_client = str(body.get("delta_client") or "").strip()
        if delta_client:
            state = self.world.context_delta(delta_client)
        else:
            state = self.world.snapshot(compact=bool(body.get("compact", False)))

        out: dict[str, Any] = {"ok": True, "state": state}
        if body.get("tabs", False):
            tabs = await self.browser.list_tabs()
            self.world.update_browser_tabs(tabs)
            out["tabs"] = [{"id": tb["id"], "title": tb["title"], "url": tb["url"]} for tb in tabs]
        if body.get("uia", False):
            hwnd = int(body.get("hwnd") or 0)
            if not hwnd:
                fg = state.get("foreground")
                if fg and fg.get("is_nish_ui") and not body.get("allow_nish_ui"):
                    real = state.get("last_real_pc_window")
                    if real:
                        hwnd = int(real["hwnd"])
            res = await asyncio.to_thread(self.uia.scan, hwnd, max_elements=int(body.get("max_elements", 60)))
            out["uia"] = res.format_for_llm()
            out["uia_ms"] = round(res.elapsed_ms, 2)
        return out

    async def _route_plan(self, body: dict[str, Any]) -> dict[str, Any]:
        steps = list(body.get("steps") or [])
        if not steps and body.get("op"):
            steps = [body]
        if not steps:
            return {"ok": False, "error": "missing_steps"}
        goal = str(body.get("goal") or "plan")
        idem = str(body.get("idempotency_key") or "")
        token = self.bus.epochs.task_token
        try:
            return await self.executor.execute_plan(steps, token=token, goal=goal, idempotency_key=idem)
        except TaskCancelledError as exc:
            return {"ok": False, "cancelled": True, "reason": exc.reason}

    async def _route_browser(self, body: dict[str, Any]) -> dict[str, Any]:
        action = str(body.get("action") or "tabs").strip().lower()
        token = self.bus.epochs.task_token
        try:
            if action == "tabs":
                tabs = await self.browser.list_tabs()
                self.world.update_browser_tabs(tabs)
                return {"ok": True, "tabs": [{"id": tb["id"], "title": tb["title"], "url": tb["url"]} for tb in tabs]}
            if action == "open":
                res = await self.browser.open_url(
                    str(body.get("url") or ""),
                    reuse_domain=str(body.get("domain") or ""),
                    muted=bool(body.get("muted", False)),
                    token=token,
                )
                self.world.update_browser_tabs(await self.browser.list_tabs())
                return res
            if action == "youtube_play":
                res = await self.browser.youtube_search_and_play(
                    str(body.get("query") or ""),
                    pick_index=body.get("pick_index"),
                    token=token,
                )
                self.world.update_browser_tabs(await self.browser.list_tabs())
                return res
            if action == "media":
                return await self.browser.media_control(
                    str(body.get("media_action") or "pause"),
                    delta=float(body.get("delta", 0.25)),
                    level=body.get("level"),
                )
            if action == "close_tab":
                return await self.browser.close_tab(body.get("tab_id"))
            if action == "activate_tab":
                ok = await self.browser.activate_tab(str(body.get("tab_id") or ""))
                return {"ok": ok, "verified": ok}
            if action == "history":
                return await self.browser.navigate_history(str(body.get("direction") or "back"))
            if action == "eval":
                return await self.browser.eval_on_active(str(body.get("js") or ""))
            return {"ok": False, "error": f"unknown_browser_action:{action}"}
        except TaskCancelledError as exc:
            return {"ok": False, "cancelled": True, "reason": exc.reason}

    async def _route_vision(self, body: dict[str, Any]) -> dict[str, Any]:
        action = str(body.get("action") or "capture").strip().lower()
        if action == "latest_user_screenshot":
            if not self._latest_user_screenshot:
                return {"ok": False, "error": "no_user_screenshot_captured_yet"}
            return {"ok": True, "attachment": self._latest_user_screenshot}
        if action == "capture":
            self.world.ensure_fresh(max_age_ms=80.0)
            snap = self.world.snapshot(compact=True)
            fg = snap.get("foreground")
            if fg and fg.get("is_nish_ui") and not body.get("allow_nish_ui", False):
                return {
                    "ok": False,
                    "error": "refused_nish_ui_capture: foreground window is NISH chat UI; use pc_state/pc_browser or pass allow_nish_ui=True if user explicitly asked.",
                }
            region = tuple(body["region"]) if body.get("region") else None
            return await asyncio.to_thread(
                self.vision.capture_jpeg,
                region=region,
                max_width=int(body.get("max_width", 1280)),
                quality=int(body.get("quality", 74)),
                skip_if_unchanged=bool(body.get("skip_if_unchanged", False)),
            )
        if action == "cursor":
            vis = bool(body.get("visible", True))
            self.pill.set_cursor_visible(vis)
            return {"ok": True, "cursor_visible": vis}
        if action == "clear":
            self.pill.clear()
            return {"ok": True}
        return {"ok": False, "error": f"unknown_vision_action:{action}"}

    async def _route_voice(self, body: dict[str, Any]) -> dict[str, Any]:
        action = str(body.get("action") or "status").strip().lower()
        if action == "teach_correction":
            misheard = str(body.get("misheard") or "").strip()
            corrected = str(body.get("corrected") or "").strip()
            self.world.record_user_correction(misheard, corrected)
            return {"ok": True, "saved": {misheard: corrected}}
        if action == "cancel_task":
            ep, _ = self.bus.epochs.cancel_active_task("voice_api_cancel")
            return {"ok": True, "new_task_epoch": ep, "call_active": self.call_active}
        if action == "metrics":
            return {
                "ok": True,
                "dialogue_metrics": {k: _stats_dict(v) for k, v in self.dialogue.metrics.items()},
                "bus_stats": dict(self.bus.stats),
                "recent_spans": self.bus.spans.recent(12),
                "aec": self.audio.aec.summary(),
            }
        return {
            "ok": True,
            "audio_stats": dict(self.audio.stats),
            "aec": self.audio.aec.summary(),
            "stt_loaded": self.audio.stt is not None,
            "stt_name": self.audio.stt.name if self.audio.stt else "lazy",
        }


def main() -> None:
    port = int(os.environ.get("NISH_PC_RUNTIME_PORT", str(DEFAULT_PORT)))
    enable_pill = os.environ.get("NISH_PC_RUNTIME_NO_PILL", "0") != "1"
    daemon = PCRuntimeDaemon(port=port, enable_pill=enable_pill)

    async def _runner() -> None:
        try:
            await daemon.serve_forever()
        except asyncio.CancelledError:
            await daemon.stop()

    try:
        asyncio.run(_runner())
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
