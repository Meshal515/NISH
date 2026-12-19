"""Click-through Windows annotations and model-aware call feedback."""

from __future__ import annotations

import ctypes
import math
import json
import subprocess
from pathlib import Path
import queue
import sys
import threading
import time
from dataclasses import dataclass
from typing import Any

from freefall import draw as ff_draw
from freefall.commands import Rejected, parse_line

GWL_EXSTYLE = -20
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOPMOST = 0x00000008
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_NOACTIVATE = 0x08000000

COLORS = {
    "red": (255, 69, 58),
    "orange": (255, 159, 10),
    "yellow": (255, 214, 10),
    "green": (48, 209, 88),
    "mint": (99, 230, 226),
    "teal": (64, 200, 224),
    "cyan": (100, 210, 255),
    "blue": (10, 132, 255),
    "indigo": (94, 92, 230),
    "purple": (191, 90, 242),
    "pink": (255, 55, 95),
    "brown": (172, 142, 104),
    "gray": (152, 152, 157),
    "white": (255, 255, 255),
    "black": (20, 22, 28),
}


def _rgb(raw: str | None, default: tuple[int, int, int] = (245, 245, 243)) -> tuple[int, int, int]:
    if not raw:
        return default
    s = raw.strip().lower()
    if s in COLORS:
        return COLORS[s]
    if s.startswith("#") and len(s) in (7, 9):
        try:
            return int(s[1:3], 16), int(s[3:5], 16), int(s[5:7], 16)
        except ValueError:
            pass
    return default


def _is_rtl(text: str) -> bool:
    return any("\u0600" <= ch <= "\u06ff" or "\ufe70" <= ch <= "\ufeff" for ch in text)


def _apply_win32_click_through(hwnd: int) -> None:
    if sys.platform != "win32" or not hwnd:
        return
    try:
        u = ctypes.windll.user32
        style = u.GetWindowLongW(hwnd, GWL_EXSTYLE)
        u.SetWindowLongW(
            hwnd,
            GWL_EXSTYLE,
            style | WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
        )
    except Exception:
        pass


@dataclass
class _Drawing:
    verb: str
    args: dict[str, Any]
    sx: float
    sy: float
    created: float
    expire: float | None
    color: tuple[int, int, int]


@dataclass
class _Ripple:
    x: float
    y: float
    color: tuple[int, int, int]
    created: float
    duration: float = 0.55


@dataclass
class _CursorState:
    x: float
    y: float
    start_x: float
    start_y: float
    target_x: float
    target_y: float
    move_start: float = 0.0
    move_dur: float = 0.28
    visible: bool = False
    label: str = ""
    color: tuple[int, int, int] = (245, 245, 243)
    last_active: float = 0.0


def _ease_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1.0 - (1.0 - t) ** 3


class ScreenOverlay:
    """Thread-safe 60fps PyQt6 companion overlay & animated cursor."""

    def __init__(self, width: int = 1920, height: int = 1080, origin_x: int = 0, origin_y: int = 0):
        self.width = int(width)
        self.height = int(height)
        self.origin_x = int(origin_x)
        self.origin_y = int(origin_y)
        self._q: queue.Queue[tuple[str, Any]] = queue.Queue()
        self._thread: threading.Thread | None = None
        self._ready = threading.Event()
        self._start_lock = threading.Lock()
        self._error = None
        self.on_text = None

    def ensure_started(self) -> None:
        with self._start_lock:
            if self._thread is not None and self._thread.is_alive():
                return
            self._ready.clear()
            self._error = None
            self._thread = threading.Thread(target=self._pump, name="overlay-transport", daemon=True)
            self._thread.start()
            if not self._ready.wait(4) or self._error:
                raise RuntimeError(self._error or "Overlay startup timed out")

    def _pump(self):
        # Qt requires a main thread. Isolate it from the MCP event loop, CUDA,
        # COM and Windows input hooks. The private pipe closes on server exit.
        try:
            args = [
                sys.executable,
                str(Path(__file__).resolve()),
                "--overlay",
                *map(str, (self.width, self.height, self.origin_x, self.origin_y)),
            ]
            with subprocess.Popen(
                args,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            ) as child:
                if child.stdout.readline().strip() != b"ready":
                    raise RuntimeError("Overlay failed to initialize")

                def listen_text():
                    for line in child.stdout:
                        if self.on_text:
                            self.on_text(json.loads(line))

                threading.Thread(target=listen_text, daemon=True).start()
                self._ready.set()
                while child.poll() is None:
                    try:
                        item = self._q.get(timeout=0.25)
                    except queue.Empty:
                        continue
                    child.stdin.write(json.dumps(item, ensure_ascii=True).encode("ascii") + b"\n")
                    child.stdin.flush()
                    if item[0] == "quit":
                        child.stdin.close()
                        break
                try:
                    child.wait(timeout=2.0)
                except subprocess.TimeoutExpired:
                    child.terminate()
                if child.returncode:
                    raise RuntimeError(f"Overlay exited with code {child.returncode}")
        except Exception as exc:
            self._error = str(exc)
            print(self._error, file=sys.stderr)
        finally:
            self._ready.set()

    def mic_active(self, active):
        self._q.put(("mic_active", active))

    def typing(self, enabled, show=False):
        if enabled:
            self.ensure_started()
        self._q.put(("typing", (enabled, show)))

    def set_model(self, model: str) -> None:
        self._q.put(("model", model))

    def set_caption(self, text):
        self._q.put(("caption", text))

    def set_level(self, level: float) -> None:
        self._q.put(("level", min(1.0, max(0.0, level))))

    def set_preview(self, preview: bool) -> None:
        self._q.put(("preview", preview))

    def set_state(self, state: str, label: str = "") -> None:
        """state: 'idle' | 'listening' | 'thinking' | 'acting' | 'done' | 'error"""
        self.ensure_started()
        self._q.put(("state", (state, label)))

    def set_cursor_visible(self, visible: bool) -> None:
        """Persistently show or hide the companion cursor (survives draw/act until toggled back)."""
        self.ensure_started()
        self._q.put(("cursor_enabled", bool(visible)))

    def move_cursor(
        self,
        x: float,
        y: float,
        *,
        src_width: int | None = None,
        src_height: int | None = None,
        label: str = "",
        click: bool = False,
        color: str | None = None,
    ) -> None:
        self.ensure_started()
        sx = self.width / max(1, src_width or self.width)
        sy = self.height / max(1, src_height or self.height)
        self._q.put(("cursor", (x * sx, y * sy, label, click, _rgb(color, (245, 245, 243)))))

    def submit_lines(
        self,
        lines: list[str],
        *,
        src_width: int | None = None,
        src_height: int | None = None,
        ttl_s: float = 8.0,
    ) -> list[str]:
        sw = src_width or self.width
        sh = src_height or self.height
        sx = self.width / max(1, sw)
        sy = self.height / max(1, sh)
        statuses: list[str] = []
        cmds: list[tuple[str, dict[str, Any]]] = []

        for raw in lines:
            s = raw.strip()
            if not s:
                continue
            p = parse_line(s, width=sw, height=sh)
            if isinstance(p, Rejected):
                statuses.append(f"{s} -> rejected: {p.reason}")
                continue
            if p is None or p.verb not in ff_draw.ALL_DRAW_VERBS:
                statuses.append(f"{s} -> ignored (not a draw command)")
                continue
            cmds.append((p.verb, dict(p.args)))
            statuses.append(f"{s} -> drawn")

        if cmds:
            self.ensure_started()
            self._q.put(("draw", (cmds, sx, sy, ttl_s)))
        return statuses

    def clear(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            self._q.put(("clear", None))

    def close(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            self._q.put(("quit", None))
            self._thread.join(timeout=3.0)

    def _run_qt(self) -> None:
        import win_hud as hud
        from PyQt6.QtCore import QPointF, QRectF, Qt, QTimer
        from PyQt6.QtGui import (
            QColor,
            QFont,
            QFontMetricsF,
            QPainter,
            QPainterPath,
            QPen,
            QTextOption,
        )
        from PyQt6.QtWidgets import QApplication, QWidget

        app = QApplication.instance() or QApplication([])

        width, height = self.width, self.height
        ox, oy = self.origin_x, self.origin_y
        q = self._q

        from PyQt6.QtWidgets import QLineEdit

        class Entry(QLineEdit):
            def __init__(self):
                super().__init__()
                self.enabled_session = False
                self.down = False
                self.setWindowFlags(
                    Qt.WindowType.FramelessWindowHint | Qt.WindowType.Tool | Qt.WindowType.WindowStaysOnTopHint
                )
                self.setPlaceholderText("اكتب أمرك هنا     ·     Enter للإرسال     ·     Esc للإخفاء")
                self.setAlignment(Qt.AlignmentFlag.AlignRight)
                self.setMaxLength(1500)
                self.setStyleSheet(
                    "QLineEdit{background:#1c1c1b;color:#fafafa;border:1px solid #494947;padding:0 16px;font:17px 'Segoe UI'}"
                )
                w = min(width - 32, 520)
                self.setGeometry(ox + (width - w) // 2, oy + 90, w, 52)
                self.returnPressed.connect(self.send)

            def reveal(self):
                if not self.isVisible():
                    self.previous = ctypes.windll.user32.GetForegroundWindow()
                self.show()
                ctypes.windll.user32.SetWindowDisplayAffinity(int(self.winId()), 0x11)
                self.raise_()
                self.activateWindow()
                self.setFocus()

            def send(self):
                text = self.text().strip()
                self.clear()
                self.hide()
                if getattr(self, "previous", None):
                    ctypes.windll.user32.SetForegroundWindow(self.previous)
                if text and self.enabled_session:
                    print(json.dumps(text, ensure_ascii=True), flush=True)

            def keyPressEvent(self, e):
                if e.key() == Qt.Key.Key_Escape:
                    self.hide()
                    return
                super().keyPressEvent(e)

            def poll(self):
                if not self.enabled_session:
                    return
                pressed = all(ctypes.windll.user32.GetAsyncKeyState(k) & 0x8000 for k in (17, 18, 32))
                if pressed and not self.down:
                    self.reveal()
                self.down = pressed

        entry = Entry()
        app.setQuitOnLastWindowClosed(False)

        class OverlayWidget(QWidget):
            def __init__(self):
                super().__init__()
                self.setWindowFlags(
                    Qt.WindowType.FramelessWindowHint
                    | Qt.WindowType.WindowStaysOnTopHint
                    | Qt.WindowType.WindowTransparentForInput
                    | Qt.WindowType.Tool
                    | Qt.WindowType.NoDropShadowWindowHint
                )
                self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
                self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
                self.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
                self.setGeometry(ox, oy, width, height)

                self.drawings: list[_Drawing] = []
                self.ripples: list[_Ripple] = []
                self.cursor = _CursorState(
                    x=width * 0.5,
                    y=height * 0.5,
                    start_x=width * 0.5,
                    start_y=height * 0.5,
                    target_x=width * 0.5,
                    target_y=height * 0.5,
                )
                self.state = "idle"
                self.state_label = ""
                self.state_t = time.monotonic()
                self.cursor_enabled = True
                self.model = ""
                self.caption = ""
                self.caption_end = 0.0
                self.preview = True
                self.mic_active = False
                self.levels = [0.0] * 5

                self.timer = QTimer(self)
                self.timer.setInterval(16)  # ~60 fps
                self.timer.timeout.connect(self._tick)
                self.timer.start()

            def _move_cursor_to(
                self, tx: float, ty: float, label: str, click: bool, color: tuple[int, int, int]
            ) -> None:
                if not self.cursor_enabled:
                    return
                now = time.monotonic()
                c = self.cursor
                if not c.visible:
                    c.x, c.y = tx, ty
                    c.visible = True
                c.start_x, c.start_y = c.x, c.y
                c.target_x, c.target_y = max(8.0, min(width - 8.0, tx)), max(8.0, min(height - 8.0, ty))
                dist = math.hypot(c.target_x - c.start_x, c.target_y - c.start_y)
                c.move_dur = max(0.07, min(0.19, dist / 4800.0))
                c.move_start = now
                c.label = label
                c.color = color
                c.last_active = now
                if click:
                    self.ripples.append(_Ripple(c.target_x, c.target_y, color, now))

            def _focus_cursor_for_cmd(
                self, verb: str, args: dict[str, Any], sx: float, sy: float, color: tuple[int, int, int]
            ) -> None:
                if verb == "circle":
                    x, y = args["x"] + args["r"] * 0.68, args["y"] + args["r"] * 0.68
                elif verb in ("box", "highlight", "ellipse"):
                    x, y = args["x"] + args["w"] * 0.88, args["y"] + args["h"] * 0.78
                elif verb == "arrow":
                    x, y = args["x2"], args["y2"]
                else:
                    return
                self._move_cursor_to(x * sx, y * sy, "", False, color)

            def _tick(self) -> None:
                now = time.monotonic()
                entry.poll()
                dirty = False

                try:
                    while True:
                        kind, payload = q.get_nowait()
                        dirty = True
                        if kind == "quit":
                            self.timer.stop()
                            app.quit()
                            return
                        if kind == "clear":
                            self.drawings.clear()
                            self.ripples.clear()
                            self.cursor.visible = False
                            self.state = "idle"
                            self.caption = ""
                        elif kind == "caption":
                            self.caption = payload
                            self.caption_end = now + 1.8
                        elif kind == "mic_active":
                            self.mic_active = payload
                            if not payload and self.state == "listening":
                                self.state = "idle"
                        elif kind == "typing":
                            entry.enabled_session, show = payload
                            if not entry.enabled_session:
                                entry.clear()
                                entry.hide()
                            elif show:
                                entry.reveal()
                        elif kind == "model":
                            self.model = payload
                        elif kind == "preview":
                            self.preview = payload
                        elif kind == "level":
                            self.levels = self.levels[1:] + [payload]
                        elif kind == "state":
                            self.levels = [0.0] * 5
                            self.state, self.state_label = payload
                            self.state_t = now
                        elif kind == "cursor_enabled":
                            self.cursor_enabled = bool(payload)
                            if not self.cursor_enabled:
                                self.cursor.visible = False
                                self.cursor.label = ""
                                self.ripples.clear()
                            else:
                                self.cursor.visible = True
                                self.cursor.last_active = now
                        elif kind == "cursor":
                            tx, ty, lbl, clk, col = payload
                            self._move_cursor_to(tx, ty, lbl, clk, col)
                        elif kind == "draw":
                            cmds, sx, sy, ttl_s = payload
                            for verb, args in cmds:
                                if verb == "clear":
                                    self.drawings.clear()
                                    self.cursor.visible = False
                                    self.ripples.clear()
                                    continue
                                if args.get("id"):
                                    self.drawings = [d for d in self.drawings if d.args.get("id") != args["id"]]
                                if verb == "erase":
                                    if "w" in args:
                                        rect = QRectF(args["x"] * sx, args["y"] * sy, args["w"] * sx, args["h"] * sy)
                                        self.drawings = [
                                            d
                                            for d in self.drawings
                                            if not rect.contains(
                                                QPointF(
                                                    d.args.get("x", d.args.get("x1", -1)) * d.sx,
                                                    d.args.get("y", d.args.get("y1", -1)) * d.sy,
                                                )
                                            )
                                        ]
                                    continue
                                col = _rgb(args.get("color"))
                                exp = None if args.get("keep") or ttl_s <= 0 else now + ttl_s
                                # Replace existing answer card so cards never stack messily.
                                if verb == "answer":
                                    self.drawings = [d for d in self.drawings if d.verb != "answer"]
                                self.drawings.append(_Drawing(verb, args, sx, sy, now, exp, col))
                                self._focus_cursor_for_cmd(verb, args, sx, sy, col)
                except queue.Empty:
                    pass

                # Animate cursor glide.
                c = self.cursor
                if c.visible:
                    t = (now - c.move_start) / max(0.05, c.move_dur)
                    if t < 1.0:
                        e = _ease_out_cubic(t)
                        nx = c.start_x + (c.target_x - c.start_x) * e
                        ny = c.start_y + (c.target_y - c.start_y) * e

                        c.x, c.y = nx, ny
                        dirty = True
                    else:
                        c.x, c.y = c.target_x, c.target_y
                    if now - c.last_active > 4.0:
                        c.visible = False
                        dirty = True

                # Animate ripples & expired drawings.
                before_r = len(self.ripples)
                self.ripples = [r for r in self.ripples if now - r.created < r.duration]
                if self.ripples or len(self.ripples) != before_r:
                    dirty = True

                before_d = len(self.drawings)
                self.drawings = [d for d in self.drawings if d.expire is None or now < d.expire]
                if len(self.drawings) != before_d or any(
                    now - d.created < 0.2
                    or (d.expire and d.expire - now < 0.4)
                    or (
                        d.expire
                        and d.verb in ("card", "answer")
                        and int((now - d.created) * 10) != int((now - d.created - 0.016) * 10)
                    )
                    for d in self.drawings
                ):
                    dirty = True

                ttl = {"done": 2.3, "error": 4.0, "thinking": 12.0, "acting": 12.0}.get(self.state)
                if ttl and now - self.state_t >= ttl:
                    self.state = "idle"
                    dirty = True

                if self.caption and now >= self.caption_end:
                    self.caption = ""
                    dirty = True
                if dirty:
                    self.update()

            def _alpha_for(self, d: _Drawing, now: float) -> float:
                fi = min(1.0, (now - d.created) / 0.18)
                if d.expire is None:
                    return fi
                rem = d.expire - now
                fo = min(1.0, max(0.0, rem / 0.45))
                return fi * fo

            def _draw_pill(
                self,
                p: QPainter,
                x: float,
                y: float,
                text: str,
                col: tuple[int, int, int],
                alpha: float,
                *,
                align: str = "left",
                font_size: int = 11,
            ) -> None:
                hud.tag(p, width, height, x, y, text, alpha, align, font_size + 4)

            def _focus_label(self, p, rect, label, col, alpha):
                if rect.right() + QFontMetricsF(hud.font(15, True)).horizontalAdvance(label) + 42 < width:
                    x, y, align = rect.right() + 14, rect.center().y(), "left"
                elif rect.left() > QFontMetricsF(hud.font(15, True)).horizontalAdvance(label) + 42:
                    x, y, align = rect.left() - 14, rect.center().y(), "right"
                else:
                    x, y, align = (
                        rect.center().x(),
                        (rect.top() - 26 if rect.top() > 48 else rect.bottom() + 26),
                        "center",
                    )
                self._draw_pill(p, x, y, label, col, alpha, align=align)

            def _draw_companion_cursor(self, p: QPainter, now: float) -> None:
                c = self.cursor
                if not self.cursor_enabled or not c.visible:
                    return
                col = c.color

                for r in self.ripples:
                    t = min(1.0, (now - r.created) / r.duration)
                    rad = 5 + 18 * _ease_out_cubic(t)
                    p.setBrush(Qt.BrushStyle.NoBrush)
                    p.setPen(QPen(QColor(104, 104, 102, int(200 * (1 - t))), 1.5))
                    p.drawEllipse(QPointF(r.x, r.y), rad, rad)
                p.save()
                p.translate(c.x, c.y)
                if c.x > width - 28:
                    p.scale(-1, 1)
                if c.y > height - 28:
                    p.scale(1, -1)
                path = QPainterPath(QPointF(0, 0))
                for x, y in [(6, 22), (10, 14), (19, 12)]:
                    path.lineTo(x, y)
                path.closeSubpath()
                p.setPen(
                    QPen(
                        QColor("#ffffff"), 2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin
                    )
                )
                p.setBrush(QColor("#171716"))
                p.drawPath(path)
                p.restore()
                if c.label:
                    self._draw_pill(p, c.x + 22, c.y + 26, c.label, col, 1.0)

            def paintEvent(self, event) -> None:
                now = time.monotonic()
                p = QPainter(self)
                p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
                p.setRenderHint(QPainter.RenderHint.TextAntialiasing, True)
                p.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)

                for d in self.drawings:
                    alpha = self._alpha_for(d, now)
                    if alpha <= 0.01:
                        continue
                    v, a, sx, sy, col = d.verb, d.args, d.sx, d.sy, d.color
                    w_px = max(1.5, min(8.0, float(a.get("width") or 1.75)))
                    label = str(a.get("label") or "").strip()

                    if v in ("circle", "box", "highlight", "ellipse"):
                        x, y = a["x"] * sx, a["y"] * sy
                        if v == "circle":
                            r = max(10.0, a["r"] * (sx + sy) / 2)
                            rect = QRectF(x - r, y - r, 2 * r, 2 * r)
                        else:
                            rect = QRectF(x, y, a["w"] * sx, a["h"] * sy)
                        path = QPainterPath()
                        if v in ("circle", "ellipse"):
                            path.addEllipse(rect)
                        else:
                            path.addRoundedRect(rect, 8, 8)
                        p.setBrush(QColor(*col, int((28 if v == "highlight" else 6) * alpha)))
                        p.setPen(QPen(QColor(12, 12, 12, int(195 * alpha)), w_px + 2))
                        p.drawPath(path)
                        p.setBrush(Qt.BrushStyle.NoBrush)
                        p.setPen(QPen(QColor(*col, int(255 * alpha)), w_px))
                        p.drawPath(path)
                        if label:
                            self._focus_label(p, rect, label, col, alpha)

                    elif v in ("stroke", "pen", "marker"):
                        pts = a.get("pts")
                        if not pts:
                            pts = [(a["x"], a["y"])]
                            for dx, dy in a["moves"]:
                                pts.append((pts[-1][0] + dx, pts[-1][1] + dy))
                        path = QPainterPath(QPointF(pts[0][0] * sx, pts[0][1] * sy))
                        for x, y in pts[1:]:
                            path.lineTo(x * sx, y * sy)
                        p.setBrush(Qt.BrushStyle.NoBrush)
                        p.setPen(
                            QPen(
                                QColor(*col, int((100 if v == "marker" else 255) * alpha)),
                                a.get("width", 12 if v == "marker" else 2),
                                Qt.PenStyle.SolidLine,
                                Qt.PenCapStyle.RoundCap,
                                Qt.PenJoinStyle.RoundJoin,
                            )
                        )
                        p.drawPath(path)

                    elif v == "arrow":
                        x1, y1 = a["x1"] * sx, a["y1"] * sy
                        x2, y2 = a["x2"] * sx, a["y2"] * sy
                        dx, dy = x2 - x1, y2 - y1
                        dist = max(1.0, math.hypot(dx, dy))
                        # Subtle curve perpendicular to the line
                        nx, ny = -dy / dist, dx / dist
                        bend = min(44.0, dist * 0.14)
                        cx, cy = (x1 + x2) / 2 + nx * bend, (y1 + y2) / 2 + ny * bend

                        path = QPainterPath(QPointF(x1, y1))
                        path.quadTo(QPointF(cx, cy), QPointF(x2, y2))

                        # Dark shadow halo + bright arrow
                        p.setBrush(Qt.BrushStyle.NoBrush)
                        p.setPen(
                            QPen(
                                QColor(0, 0, 0, int(130 * alpha)),
                                w_px + 4,
                                Qt.PenStyle.SolidLine,
                                Qt.PenCapStyle.RoundCap,
                            )
                        )
                        p.drawPath(path)
                        p.setPen(
                            QPen(
                                QColor(col[0], col[1], col[2], int(250 * alpha)),
                                w_px,
                                Qt.PenStyle.SolidLine,
                                Qt.PenCapStyle.RoundCap,
                            )
                        )
                        p.drawPath(path)

                        # Arrowhead along tangent at t=1
                        ang = math.atan2(y2 - cy, x2 - cx)
                        head = 16.0
                        ah = QPainterPath(QPointF(x2, y2))
                        ah.lineTo(x2 - head * math.cos(ang - 0.48), y2 - head * math.sin(ang - 0.48))
                        ah.lineTo(x2 - head * math.cos(ang + 0.48), y2 - head * math.sin(ang + 0.48))
                        ah.closeSubpath()
                        p.setPen(Qt.PenStyle.NoPen)
                        p.setBrush(QColor(col[0], col[1], col[2], int(255 * alpha)))
                        p.drawPath(ah)
                        if label:
                            self._draw_pill(p, cx, cy - 16, label, col, alpha, align="center")

                    elif v == "line":
                        x1, y1 = a["x1"] * sx, a["y1"] * sy
                        x2, y2 = a["x2"] * sx, a["y2"] * sy
                        p.setPen(
                            QPen(
                                QColor(0, 0, 0, int(110 * alpha)),
                                w_px + 3,
                                Qt.PenStyle.SolidLine,
                                Qt.PenCapStyle.RoundCap,
                            )
                        )
                        p.drawLine(QPointF(x1, y1), QPointF(x2, y2))
                        p.setPen(
                            QPen(
                                QColor(col[0], col[1], col[2], int(245 * alpha)),
                                w_px,
                                Qt.PenStyle.SolidLine,
                                Qt.PenCapStyle.RoundCap,
                            )
                        )
                        p.drawLine(QPointF(x1, y1), QPointF(x2, y2))

                    elif v == "step":
                        cx, cy = a["x"] * sx, a["y"] * sy
                        p.save()
                        p.setOpacity(alpha)
                        p.setBrush(hud.SURFACE)
                        p.setPen(QPen(hud.INK, 1.5))
                        p.drawEllipse(QPointF(cx, cy), 14, 14)
                        p.setFont(hud.font(14, True))
                        p.drawText(QRectF(cx - 14, cy - 14, 28, 28), Qt.AlignmentFlag.AlignCenter, str(a["n"]))
                        p.restore()
                        if label:
                            self._focus_label(p, QRectF(cx - 10, cy - 10, 20, 20), label, col, alpha)

                    elif v == "label":
                        txt = str(a.get("text") or label or "").replace("\\n", " ")
                        self._draw_pill(p, a["x"] * sx, a["y"] * sy, txt, col, alpha, align="center", font_size=11)

                    elif v == "text":
                        txt = str(a.get("text") or label or "").replace("\\n", "\n")
                        if txt:
                            font = QFont("Segoe UI", 16, QFont.Weight.Bold)
                            p.setFont(font)
                            x, y = a["x"] * sx, a["y"] * sy
                            opt = QTextOption(
                                Qt.AlignmentFlag.AlignRight if _is_rtl(txt) else Qt.AlignmentFlag.AlignLeft
                            )
                            p.setPen(QColor(0, 0, 0, int(185 * alpha)))
                            p.drawText(QRectF(x + 2, y + 2, 520, 200), txt, opt)
                            p.setPen(QColor(col[0], col[1], col[2], int(255 * alpha)))
                            p.drawText(QRectF(x, y, 520, 200), txt, opt)

                    elif v in ("card", "answer"):
                        txt = str(a.get("text") or label or "").replace("\\n", "\n")
                        if not txt:
                            continue
                        pos = (a["x"] * sx, a["y"] * sy) if "x" in a else None
                        remaining = (d.expire - now) / (d.expire - d.created) if d.expire else None
                        hud.card(
                            p,
                            width,
                            height,
                            self.model if self.state != "listening" else "",
                            txt,
                            _is_rtl(txt),
                            pos,
                            alpha,
                            remaining,
                        )

                if self.caption and self.state == "listening":
                    hud.tag(p, width, height, width / 2, 83, self.caption, 1.0, "center")
                hud.status(
                    p,
                    width,
                    self.model,
                    "listening" if self.mic_active else self.state,
                    "أسمعك" if self.mic_active else self.state_label,
                    self.levels,
                    self.preview,
                )
                self._draw_companion_cursor(p, now)
                p.end()

        win = OverlayWidget()
        win.show()
        _apply_win32_click_through(int(win.winId()))
        if sys.platform == "win32":
            # Keep the assistant's own text out of captured frames on modern Windows.
            ctypes.windll.user32.SetWindowDisplayAffinity(int(win.winId()), 0x11)
        self._ready.set()
        if __name__ == "__main__":
            print("ready", flush=True)
        app.exec()
        hud.logo.cache_clear()


if __name__ == "__main__" and sys.argv[1:2] == ["--overlay"]:
    overlay = ScreenOverlay(*map(int, sys.argv[2:]))

    def receive():
        try:
            for line in sys.stdin.buffer:
                item = json.loads(line)
                if item[0] == "quit":
                    break
                overlay._q.put(item)
        finally:
            overlay._q.put(("quit", None))

    threading.Thread(target=receive, daemon=True).start()
    overlay._run_qt()
