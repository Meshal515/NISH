"""Parent-process side of NISH's on-screen writing (the interface itself is `pill_ui`)."""

from __future__ import annotations

import json
import subprocess
import sys
import threading
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parent.parent


MAX_REPLY_CHARS = 20000


class NishPillController:
    """Starts the interface process, sends it updates and reports what the user does."""

    def __init__(
        self,
        *,
        on_user_text: Callable[[str, dict[str, Any] | None], None] | None = None,
        on_user_screenshot: Callable[[str, dict[str, Any]], None] | None = None,
        on_stop_clicked: Callable[[bool], None] | None = None,
    ) -> None:
        self._on_user_text = on_user_text
        self._on_user_screenshot = on_user_screenshot
        self._on_stop_clicked = on_stop_clicked
        self._proc: subprocess.Popen[str] | None = None
        self._lock = threading.Lock()
        self._reader_thread: threading.Thread | None = None
        self._closed = False
        self._cursor_visible = True
        self._model = ""

    def start(self, model: str = "") -> bool:
        with self._lock:
            if model:
                self._model = model
            if self._proc is not None and self._proc.poll() is None:
                if model:
                    self._send_locked({"cmd": "model", "model": model})
                return True
            self._closed = False
            py = sys.executable
            self._proc = subprocess.Popen(
                [py, "-m", "pc_runtime.nish_pill"],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
                encoding="utf-8",
                cwd=str(ROOT),
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            self._reader_thread = threading.Thread(
                target=self._read_events,
                name="pc_runtime.pill_reader",
                daemon=True,
            )
            self._reader_thread.start()
            if self._model:
                self._send_locked({"cmd": "model", "model": self._model})
            return True

    def _send_locked(self, payload: dict[str, Any]) -> None:
        if self._proc is None or self._proc.poll() is not None or self._proc.stdin is None:
            return
        try:
            self._proc.stdin.write(json.dumps(payload, ensure_ascii=False) + "\n")
            self._proc.stdin.flush()
        except Exception:
            pass

    def _send(self, payload: dict[str, Any]) -> None:
        with self._lock:
            self._send_locked(payload)

    def set_model(self, model: str) -> None:
        self._model = model
        self._send({"cmd": "model", "model": model})

    def set_status(
        self, state: str, label: str = "", turn: str = "", at: tuple[float, float] | None = None
    ) -> None:
        """Activity (thinking, acting, browsing, seeing) or a finished reply, optionally beside a screen point."""
        self._send({"cmd": "status", "state": state, "label": label[:MAX_REPLY_CHARS], "turn": turn, "at": at})

    def begin_turn(self, turn: str) -> None:
        self._send({"cmd": "turn", "turn": turn})

    def heard(self, state: str, text: str = "", settled: str = "") -> None:
        """The user's own words: "speaking" (so far, `settled` will not change), "settling", "final", "nothing"."""
        self._send({"cmd": "heard", "state": state, "text": text[:2000], "settled": settled[:2000]})

    def stream(self, text: str, turn: str = "") -> None:
        """The whole reply so far, while the model is still writing."""
        self._send({"cmd": "stream", "turn": turn, "text": text[:MAX_REPLY_CHARS]})

    def stop_turns(self, turn: str = "") -> None:
        """Mark one turn, or every unfinished turn, as stopped."""
        self._send({"cmd": "stopped", "turn": turn})

    def set_mic(self, active: bool) -> None:
        self._send({"cmd": "mic", "active": bool(active)})

    def set_levels(self, levels: list[float]) -> None:
        self._send({"cmd": "levels", "levels": [round(float(v), 3) for v in levels[:4]]})

    def set_cursor_visible(self, visible: bool) -> None:
        self._cursor_visible = bool(visible)
        self._send({"cmd": "cursor", "visible": self._cursor_visible})

    def clear(self) -> None:
        self._send({"cmd": "clear"})

    def show(self) -> None:
        self._send({"cmd": "show"})

    def hide(self) -> None:
        self._send({"cmd": "hide"})

    def _read_events(self) -> None:
        proc = self._proc
        if proc is None or proc.stdout is None:
            return
        for raw in proc.stdout:
            if self._closed:
                break
            line = raw.strip()
            if not line:
                continue
            try:
                ev = json.loads(line)
            except Exception:
                continue
            kind = ev.get("event")
            if kind == "submit_text":
                text = str(ev.get("text") or "").strip()
                att = ev.get("attachment")
                if att and self._on_user_screenshot:
                    self._on_user_screenshot(text, att)
                elif text and self._on_user_text:
                    self._on_user_text(text, None)
            elif kind == "stop_clicked":
                if self._on_stop_clicked:
                    self._on_stop_clicked(bool(ev.get("emergency", False)))

    def close(self) -> None:
        self._closed = True
        with self._lock:
            self._send_locked({"cmd": "quit"})
            if self._proc is not None:
                try:
                    self._proc.terminate()
                except Exception:
                    pass
                self._proc = None


if __name__ == "__main__":
    from .pill_ui import run

    run()
