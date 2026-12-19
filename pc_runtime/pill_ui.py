"""NISH on screen: what the user says stays on top, what the model says floats where there is room.

- Capsule (top centre, draggable): the user's side. It rests as a circle holding the model's mark:
  waves while the user speaks, a turning line while the model works, the user's words underneath.
  Pressing the mark opens the full capsule with the composer; pressing the model's name closes it.
- Bubble: the model's side. What it is doing, then its reply as it streams. It sits beside the point
  the model is talking about, else on an empty part of the screen, and leaves after it is read.

Runs in its own process; JSON lines arrive on stdin and events leave on stdout.
"""

from __future__ import annotations

import base64
import ctypes
import html
import io
import json
import math
import os
import re
import sys
import threading
import time
from pathlib import Path
from typing import Any

from PIL import Image, ImageGrab, ImageOps
from PyQt6.QtCore import (
    QAbstractNativeEventFilter,
    QEasingCurve,
    QEvent,
    QPoint,
    QPointF,
    QRect,
    QRectF,
    QSize,
    Qt,
    QTimer,
    QVariantAnimation,
    pyqtSignal,
)
from PyQt6.QtGui import (
    QColor,
    QCursor,
    QDesktopServices,
    QFont,
    QGuiApplication,
    QIcon,
    QPainter,
    QPen,
    QPixmap,
    QTextBlockFormat,
    QTextCharFormat,
    QTextCursor,
    QTextDocument,
    QTextFormat,
)
from PyQt6.QtSvg import QSvgRenderer
from PyQt6.QtWidgets import (
    QApplication,
    QFileDialog,
    QHBoxLayout,
    QLabel,
    QMenu,
    QPushButton,
    QTextBrowser,
    QTextEdit,
    QVBoxLayout,
    QWidget,
)

from .quiet_spot import quiet_spot

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "NISH"
POSITION_FILE = DATA_DIR / "capsule_position.json"

CARD = "#191918"
RAISED = "#242423"
FOREGROUND = "#f2f2ef"
MUTED = "#b1b1ad"
FAINT = "#8f8f8b"
OUTLINE = "#383836"
RULE = "#323230"
HOVER = "#343432"
ACTION = "#efefeb"  # Send and Stop: white, with a dark glyph
ACTION_INK = "#161615"
DISABLED = "#30302e"
SELECTION = "#494947"

CIRCLE = 48
WAVE_ROOM = 18  # around the circle, for the waves and the turning line
WORDS_WIDTH = 360
MORPH_MS = 420
CAPSULE_FOLDED = 324
CAPSULE_OPEN = 436
BUBBLE_TEXT_WIDTH = 296
BUBBLE_MAX_TEXT_HEIGHT = 220
BUBBLE_ROOM = (394, 244)  # the most a bubble can grow to; reserved so it never has to jump
GAP = 8
MARGIN = 12
SHORT_REPLY_HOLD_S = 3.0
HEARD_HOLD_MS = 4000
HEARD_MAX_CHARS = 170
PLACEHOLDER = "اكتب أمرك هنا…"

ACTIVITY = {
    "thinking": (
        "#C4A0FF",
        "يفكّر…",
        '<path d="M12 4.5C9.5 3 6.5 4.4 6.5 7.3 4.2 7.8 3.6 11 5.2 12.6 3.8 14.8 5.2 17.6 7.6 17.6 8 20 10.7 20.6 12 19z'
        "M12 4.5c2.5-1.5 5.5-.1 5.5 2.8 2.3.5 2.9 3.7 1.3 5.3 1.4 2.2 0 5-2.4 5-.4 2.4-3.1 3-4.4 1.4z\"/>"
        '<path d="M8.5 9.5l2 1.5M15.5 9.5l-2 1.5M9 14.5l1.8-1M15 14.5l-1.8-1"/>',
    ),
    "browsing": (
        "#96A5FF",
        "يستخدم المتصفح",
        '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><ellipse cx="12" cy="12" rx="4.5" ry="9"/>',
    ),
    "seeing": (
        "#60BFFF",
        "يشوف الشاشة",
        '<path d="M2.5 12S6.2 5.8 12 5.8 21.5 12 21.5 12 17.8 18.2 12 18.2 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
    ),
    "acting": (
        "#67D4FA",
        "ينفّذ على الجهاز",
        '<rect x="3" y="4" width="18" height="12" rx="2.5"/><path d="M8 20h8M12 16v4M8 10h8"/>',
    ),
    "searching": ("#7AAEFF", "يبحث", '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>'),
    "editing": ("#F5B759", "يعدّل", '<path d="M15.5 4.5l4 4L10 18l-4.8.8L6 14z"/><path d="M4 21.5h13"/>'),
    "running": ("#6BD69B", "يشغّل أمر", '<path d="M4 7l5 5-5 5M12 17h8"/>'),
    "error": ("#FF7A68", "ما اكتمل", '<circle cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/>'),
}

MODEL_ICONS = (
    ("claude", r"claude|opus|sonnet|haiku|anthropic"),
    ("codex", r"codex"),
    ("openai", r"openai|gpt|\bo[134]\b"),
    ("gemini", r"gemini"),
    ("antigravity", r"antigravity"),
    ("deepseek", r"deepseek"),
    ("qwen", r"qwen"),
    ("grok", r"grok"),
    ("mistral", r"mistral|mixtral"),
)


def is_rtl(text: str) -> bool:
    """Arabic prose stays right-to-left even when it opens with an English name."""
    return len(re.findall("[\u0590-\u08ff]", text)) * 2 >= len(re.findall("[A-Za-z]", text))


def model_title(model: str) -> str:
    """claude-opus-5-5 -> Claude Opus 5.5; names that are already written out stay as they are."""
    name = re.sub(r"\s*\(.*\)$", "", model.strip())
    if " " in name or "-" not in name:
        return name or "NISH"
    name = re.sub(r"-\d{8}$", "", name)
    name = re.sub(r"(\d)-(?=\d)", r"\1.", name)
    return " ".join("GPT" if w.lower() == "gpt" else w[:1].upper() + w[1:] for w in name.split("-"))


def emit(obj: dict[str, Any]) -> None:
    try:
        sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
        sys.stdout.flush()
    except Exception:
        pass


def svg_pixmap(raw: bytes, size: int) -> QPixmap:
    pix = QPixmap(size * 2, size * 2)
    pix.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pix)
    QSvgRenderer(raw).render(painter)
    painter.end()
    pix.setDevicePixelRatio(2)
    return pix


def composer_svg(name: str, color: str) -> bytes:
    raw = (ROOT / "assets" / "nish-composer" / f"{name}.svg").read_bytes()
    return raw.replace(b"#000000", color.encode())


def activity_mark(kind: str, size: int, stroke: float = 1.85) -> QPixmap:
    tone, _, drawing = ACTIVITY[kind]
    return svg_pixmap(
        (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="{tone}" '
            f'stroke-width="{stroke}" stroke-linecap="round" stroke-linejoin="round">{drawing}</svg>'
        ).encode(),
        size,
    )


def fit_text(label: QLabel, text: str, limit: int, padding: int = 0) -> None:
    """Size a wrapping label to its words, so nothing is cut and no space is wasted."""
    label.ensurePolished()
    width = min(limit, label.fontMetrics().horizontalAdvance(text) + padding + 6)
    label.setFixedWidth(width)
    label.setFixedHeight(label.heightForWidth(width))


def floating(widget: QWidget) -> None:
    widget.setWindowFlags(
        Qt.WindowType.FramelessWindowHint | Qt.WindowType.WindowStaysOnTopHint | Qt.WindowType.Tool
    )
    widget.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
    widget.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)


class RegionSnipOverlay(QWidget):
    captured = pyqtSignal(object)  # QRect or None

    def __init__(self) -> None:
        super().__init__()
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint | Qt.WindowType.WindowStaysOnTopHint | Qt.WindowType.Tool
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self.setCursor(Qt.CursorShape.CrossCursor)
        self.setGeometry(QGuiApplication.primaryScreen().geometry())
        self._start: QPoint | None = None
        self._end: QPoint | None = None

    def _finish(self, rect: QRect | None) -> None:
        self.close()
        self.captured.emit(rect)

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self._start = self._end = event.pos()
            self.update()
        elif event.button() == Qt.MouseButton.RightButton:
            self._finish(None)

    def mouseMoveEvent(self, event) -> None:
        if self._start is not None:
            self._end = event.pos()
            self.update()

    def mouseReleaseEvent(self, _event) -> None:
        if self._start is not None and self._end is not None:
            rect = QRect(self._start, self._end).normalized()
            self._finish(rect if rect.width() >= 16 and rect.height() >= 16 else None)

    def keyPressEvent(self, event) -> None:
        if event.key() == Qt.Key.Key_Escape:
            self._finish(None)

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.fillRect(self.rect(), QColor(12, 12, 12, 105))
        if self._start and self._end:
            r = QRect(self._start, self._end).normalized()
            p.setCompositionMode(QPainter.CompositionMode.CompositionMode_Clear)
            p.fillRect(r, Qt.GlobalColor.transparent)
            p.setCompositionMode(QPainter.CompositionMode.CompositionMode_SourceOver)
            p.setPen(QPen(QColor(FOREGROUND), 1.5))
            p.drawRoundedRect(r, 4, 4)


class IconButton(QPushButton):
    def __init__(self, icon: str, title: str, size: int = 32) -> None:
        super().__init__()
        self.setFixedSize(size, size)
        self.setIcon(QIcon(svg_pixmap(composer_svg(icon, FOREGROUND), 20)))
        self.setIconSize(QSize(20, 20))
        self.set_title(title)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setStyleSheet(
            f"QPushButton{{background:transparent;border:none;border-radius:10px}}"
            f"QPushButton:hover,QPushButton:focus{{background:{HOVER}}}"
        )


    def set_title(self, title: str, icon: str = "") -> None:
        self.setToolTip(title)
        self.setAccessibleName(title)
        if icon:
            self.setIcon(QIcon(svg_pixmap(composer_svg(icon, FOREGROUND), 20)))


class RoundButton(QPushButton):
    """White circle with a dark glyph: Send or Stop."""

    def __init__(self, stops: bool, size: int) -> None:
        super().__init__()
        self.setFixedSize(size, size)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        glyph = round(size * 0.45)
        if stops:
            raw = (
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 14">'
                f'<rect x="2" y="2" width="10" height="10" rx="2.3" fill="{ACTION_INK}"/></svg>'
            ).encode()
        else:
            raw = composer_svg("send", ACTION_INK)
        self.setIcon(QIcon(svg_pixmap(raw, glyph)))
        self.setIconSize(QSize(glyph, glyph))
        self.setStyleSheet(
            f"QPushButton{{background:{ACTION};border:none;border-radius:{size // 2}px}}"
            f"QPushButton:hover,QPushButton:focus{{background:white}} QPushButton:disabled{{background:{DISABLED}}}"
        )
        title = "إيقاف" if stops else "إرسال"
        self.setToolTip(title)
        self.setAccessibleName(title)


class Waveform(QWidget):
    def __init__(self) -> None:
        super().__init__()
        self.setFixedSize(26, 22)
        self.setToolTip("المايك شغّال")
        self.levels = [0.0] * 4

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.setPen(QPen(QColor(FOREGROUND), 2.4, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        for i, level in enumerate(self.levels):
            x, h = 4.0 + i * 6.0, 0.8 + max(0.0, min(1.0, level)) * 7
            p.drawLine(QPointF(x, 11 - h), QPointF(x, 11 + h))


class ReplyView(QTextBrowser):
    """Model Markdown. Never loads images or files that the reply names."""

    def __init__(self) -> None:
        super().__init__()
        self.setOpenLinks(False)
        self.anchorClicked.connect(self._open_link)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.setStyleSheet(
            f"QTextBrowser{{background:transparent;border:none;color:{FOREGROUND};font:15px 'Segoe UI';"
            f"selection-background-color:{SELECTION}}}"
            "QScrollBar:vertical{background:transparent;width:4px}"
            "QScrollBar::handle:vertical{background:#4a4a4a;border-radius:2px}"
            "QScrollBar::add-line:vertical,QScrollBar::sub-line:vertical{height:0}"
        )
        self.document().setDocumentMargin(0)
        self.document().setIndentWidth(18)

    def loadResource(self, _kind, _url):
        return None

    def _open_link(self, url) -> None:
        if url.scheme() in ("http", "https"):
            QDesktopServices.openUrl(url)

    def _whole_lines(self, limit: int) -> int:
        """The tallest height within `limit` that does not slice through a line."""
        best, block, places = 0, self.document().begin(), self.document().documentLayout()
        while block.isValid():
            top = places.blockBoundingRect(block).top()
            for i in range(block.layout().lineCount()):
                line = block.layout().lineAt(i)
                bottom = math.ceil(top + line.y() + line.height())
                if bottom > limit:
                    return best or limit
                best = bottom
            block = block.next()
        return best or limit

    @staticmethod
    def _size_code(block) -> None:
        """Qt gives code the system's fixed font at its own, much smaller, size."""
        spans = []
        it = block.begin()
        while not it.atEnd():
            part = it.fragment()
            if part.charFormat().fontFixedPitch():
                spans.append((part.position(), part.length()))
            it += 1
        fmt = QTextCharFormat()
        fmt.setFontFamilies(["Consolas"])
        fmt.setProperty(QTextFormat.Property.FontPixelSize, 14)
        for start, length in spans:
            cursor = QTextCursor(block)
            cursor.setPosition(start)
            cursor.setPosition(start + length, QTextCursor.MoveMode.KeepAnchor)
            cursor.mergeCharFormat(fmt)

    def set_markdown(self, text: str) -> None:
        bar = self.verticalScrollBar()
        offset = bar.value()  # stay where the reader is while the rest streams in
        doc = self.document()
        doc.setMarkdown(
            text,
            QTextDocument.MarkdownFeature.MarkdownDialectGitHub | QTextDocument.MarkdownFeature.MarkdownNoHTML,
        )
        block = doc.begin()
        while block.isValid():
            fmt = block.blockFormat()
            heading = fmt.headingLevel()
            fmt.setLineHeight(130, QTextBlockFormat.LineHeightTypes.ProportionalHeight.value)
            fmt.setTopMargin(0 if block == doc.begin() else (3 if block.textList() else 8))
            fmt.setBottomMargin(0)
            # Each block follows its own language, so Arabic lists hang from the right.
            fmt.setLayoutDirection(
                Qt.LayoutDirection.RightToLeft if is_rtl(block.text()) else Qt.LayoutDirection.LeftToRight
            )
            cursor = QTextCursor(block)
            cursor.setBlockFormat(fmt)
            if heading:
                cursor.movePosition(QTextCursor.MoveOperation.EndOfBlock, QTextCursor.MoveMode.KeepAnchor)
                head = QTextCharFormat()
                head.setProperty(QTextFormat.Property.FontSizeAdjustment, 0)
                head.setFontWeight(QFont.Weight.DemiBold)
                cursor.mergeCharFormat(head)
            self._size_code(block)
            block = block.next()
        doc.setTextWidth(BUBBLE_TEXT_WIDTH)
        width = min(BUBBLE_TEXT_WIDTH, math.ceil(doc.idealWidth()) + 2)
        doc.setTextWidth(width)
        height = math.ceil(doc.size().height()) + 2
        overflow = height > BUBBLE_MAX_TEXT_HEIGHT
        if overflow:
            height = self._whole_lines(BUBBLE_MAX_TEXT_HEIGHT)
        self.setVerticalScrollBarPolicy(
            Qt.ScrollBarPolicy.ScrollBarAlwaysOn if overflow else Qt.ScrollBarPolicy.ScrollBarAlwaysOff
        )
        self.setFixedSize(width + (10 if overflow else 0), height)
        bar.setValue(offset)


class Line(QTextEdit):
    """Qt draws placeholders left-to-right only, so this one draws its own."""

    hint = PLACEHOLDER

    def paintEvent(self, event) -> None:
        super().paintEvent(event)
        if self.document().isEmpty():
            p = QPainter(self.viewport())
            p.setFont(self.font())
            p.setPen(QColor(MUTED))
            p.setLayoutDirection(Qt.LayoutDirection.RightToLeft)
            p.drawText(
                self.viewport().rect().adjusted(8, 0, -8, 0),
                int(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignAbsolute | Qt.AlignmentFlag.AlignVCenter),
                self.hint,
            )

    def set_hint(self, hint: str) -> None:
        self.hint = hint
        self.viewport().update()


class Bubble(QWidget):
    """The model's words, floating. Click × or wait, and it goes."""

    dismissed = pyqtSignal()
    stop = pyqtSignal()
    moved = pyqtSignal(QPoint)

    def __init__(self) -> None:
        super().__init__()
        floating(self)
        self.setLayoutDirection(Qt.LayoutDirection.RightToLeft)
        self.setObjectName("bubble")
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        card = self.card = QWidget()
        card.setObjectName("card")
        card.setStyleSheet(f"#card{{background:{CARD};border:1px solid {OUTLINE};border-radius:16px}}")
        outer.addWidget(card)
        row = QHBoxLayout(card)
        row.setContentsMargins(12, 9, 8, 7)
        row.setSpacing(9)
        top = Qt.AlignmentFlag.AlignTop
        self.mark = QLabel()
        self.mark.setFixedSize(18, 24)
        row.addWidget(self.mark, 0, top)
        body = QVBoxLayout()
        body.setSpacing(5)
        self.note = QLabel()
        self.note.setTextFormat(Qt.TextFormat.PlainText)
        self.note.setWordWrap(True)
        self.note.setStyleSheet(f"color:{MUTED};font:14px 'Segoe UI'")
        body.addWidget(self.note)
        self.reply = ReplyView()
        body.addWidget(self.reply)
        row.addLayout(body)
        self.stop_btn = RoundButton(stops=True, size=24)
        self.stop_btn.clicked.connect(self.stop)
        row.addWidget(self.stop_btn, 0, top)
        self.close_btn = QPushButton("×")
        self.close_btn.setFixedSize(24, 24)
        self.close_btn.setToolTip("إخفاء")
        self.close_btn.setAccessibleName("إخفاء الرد")
        self.close_btn.setCursor(Qt.CursorShape.PointingHandCursor)
        self.close_btn.setStyleSheet(
            f"QPushButton{{background:transparent;color:{MUTED};border:none;border-radius:12px;font:16px 'Segoe UI'}}"
            f"QPushButton:hover,QPushButton:focus{{color:{FOREGROUND};background:{DISABLED}}}"
        )
        self.close_btn.clicked.connect(self.dismissed)
        row.addWidget(self.close_btn, 0, top)

    def mousePressEvent(self, event) -> None:
        self._grab = event.globalPosition().toPoint()

    def mouseMoveEvent(self, event) -> None:
        here = event.globalPosition().toPoint()
        self.moved.emit(here - self._grab)
        self._grab = here

    def render_state(self, state: dict[str, Any], model_mark: QPixmap | None) -> None:
        kind, text, running = state["kind"], state["text"], state["running"]
        note = ""
        if kind in ACTIVITY:
            note = state["note"] or ACTIVITY[kind][1]
            mark = activity_mark(kind, 18)
        else:
            mark = model_mark
        self.mark.setVisible(mark is not None)
        if mark is not None:
            self.mark.setPixmap(mark)
        self.note.setVisible(bool(note))
        self.note.setText(note)
        fit_text(self.note, note, BUBBLE_TEXT_WIDTH)
        self.note.setFixedHeight(max(24, self.note.height()))
        self.reply.setVisible(bool(text))
        if text:
            self.reply.set_markdown(text)
        self.stop_btn.setVisible(running)
        self.close_btn.setVisible(not running)
        self.card.layout().invalidate()
        self.card.layout().activate()
        self.layout().activate()
        self.resize(self.sizeHint())


class Circle(QWidget):
    """The resting capsule: the model's mark, waves for the user's voice, a turning line for work."""

    def __init__(self) -> None:
        super().__init__()
        side = CIRCLE + 2 * WAVE_ROOM
        self.setFixedSize(side, side)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setToolTip("اضغط للتكبير · Ctrl+Shift+Space")
        self.setAccessibleName("تكبير NISH")
        self.mark: QPixmap | None = None
        self.badge: QPixmap | None = None
        self.tone = ""  # colour of the turning line; empty when nothing runs
        self.speaking = False
        self.level = 0.0
        self._last_tone = FOREGROUND
        self._waves = self._line = self._voice = self._angle = 0.0
        self._at = time.perf_counter()
        self._timer = QTimer(self, interval=33)
        self._timer.timeout.connect(self._tick)

    def show_state(self, *, tone: str | None = None, badge: QPixmap | None = None, speaking: bool | None = None) -> None:
        if tone is not None:
            self.tone, self.badge = tone, badge
            self._last_tone = tone or self._last_tone
        if speaking is not None:
            self.speaking = speaking
        if not self._timer.isActive():
            self._at = time.perf_counter()
            self._timer.start()
        self.update()

    def _tick(self) -> None:
        now = time.perf_counter()
        step, self._at = min(0.1, now - self._at), now
        ease = 1 - math.exp(-9 * step)
        self._waves += (self.speaking - self._waves) * ease
        self._line += (bool(self.tone) - self._line) * ease
        self._voice += (self.level - self._voice) * min(1.0, 14 * step)
        self._angle += 195 * step
        if not self.speaking and not self.tone and max(self._waves, self._line) < 0.01:
            self._waves = self._line = 0.0
            self._timer.stop()  # costs nothing at rest
        if self.isVisible():
            self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.translate(self.width() / 2, self.height() / 2)
        radius = CIRCLE / 2
        p.setPen(QPen(QColor("#4a4a47"), 1))
        p.setBrush(QColor(CARD))
        p.drawEllipse(QPointF(0, 0), radius - 0.5, radius - 0.5)
        if self.mark is not None:
            p.drawPixmap(QPointF(-12, -12), self.mark)
        if self._waves > 0.01:
            p.setOpacity(self._waves)
            p.setPen(QPen(QColor(FOREGROUND), 2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            t = time.perf_counter()
            for i in range(36):
                side = min(i, 36 - i)  # mirrored, so it reads as one voice
                shape = (0.5 + 0.5 * math.sin(t * 5.1 + side * 1.7)) * (0.45 + 0.55 * abs(math.sin(t * 2.3 + side * 0.6)))
                length = (1 + 10 * shape * min(1.0, 0.15 + self._voice)) * self._waves
                x, y = math.cos(i * math.pi / 18), math.sin(i * math.pi / 18)
                near, far = radius + 4, radius + 4 + length
                p.drawLine(QPointF(x * near, y * near), QPointF(x * far, y * far))
        if self._line > 0.01:
            p.setOpacity(self._line)
            p.setPen(QPen(QColor(self._last_tone), 2.4, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            r = radius + 4
            p.drawArc(QRectF(-r, -r, 2 * r, 2 * r), int(-self._angle * 16), int(-(23 + 80 * self._line) * 16))
        p.setOpacity(1)
        if self.badge is not None:
            p.setPen(QPen(QColor("#4a4a47"), 1))
            p.setBrush(QColor(CARD))
            p.drawEllipse(QPointF(18, 18), 11, 11)
            p.drawPixmap(QPointF(11.5, 11.5), self.badge)


class Morph(QWidget):
    """The circle turning into the capsule and back: one shape that travels, mark included."""

    def __init__(self) -> None:
        super().__init__()
        floating(self)
        self.setWindowFlag(Qt.WindowType.WindowTransparentForInput)
        self.progress = 1.0
        self.mark: QPixmap | None = None
        self._from = self._to = (QRectF(), QRectF())
        self._animation = QVariantAnimation(self)
        self._animation.setStartValue(0.0)
        self._animation.setEndValue(1.0)
        self._animation.setDuration(MORPH_MS)
        self._animation.setEasingCurve(QEasingCurve.Type.OutQuint)
        self._animation.valueChanged.connect(self._step)
        self._animation.finished.connect(self._finish)
        self._dock: QWidget | None = None

    def run(self, dock: Capsule, before: tuple[QRectF, QRectF], mark: QPixmap | None) -> None:
        self._animation.stop()
        self._dock, self.mark = dock, mark
        self._from, self._to = before, dock.shape()
        self.progress = 0.0
        self.setGeometry(before[0].united(self._to[0]).toAlignedRect().adjusted(-2, -2, 2, 2))
        dock.setWindowOpacity(0)
        self.show()
        dock.raise_()
        self._animation.start()

    def _step(self, value: float) -> None:
        self.progress = value
        if self._dock is not None:  # the real contents arrive as the shape settles
            self._dock.setWindowOpacity(max(0.0, (value - 0.85) / 0.15))
        self.update()

    def _finish(self) -> None:
        if self._dock is not None:
            self._dock.setWindowOpacity(1)
        self.hide()

    def _between(self, part: int) -> QRectF:
        a, b, t = self._from[part], self._to[part], self.progress
        mix = [u + (v - u) * t for u, v in zip(a.getRect(), b.getRect(), strict=True)]
        return QRectF(*mix).translated(-self.x(), -self.y())

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform)
        shape = self._between(0).adjusted(0.5, 0.5, -0.5, -0.5)
        radius = min(CIRCLE / 2, shape.height() / 2)
        p.setPen(QPen(QColor(OUTLINE), 1))
        p.setBrush(QColor(CARD))
        p.drawRoundedRect(shape, radius, radius)
        if self.mark is not None:
            p.drawPixmap(self._between(1), self.mark, QRectF(self.mark.rect()))


class Capsule(QWidget):
    """The user's side: who is listening, what was heard, and the line to write in."""

    submitted = pyqtSignal()
    changed = pyqtSignal()
    moved = pyqtSignal(QPoint)
    dropped = pyqtSignal()
    toggled = pyqtSignal()

    def __init__(self) -> None:
        super().__init__()
        floating(self)
        self.big = False
        self.open = False
        self.mic = False
        self.speaking = False
        self._dragging = False
        self._grab: QPoint | None = None
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        self.panel = QWidget()
        self.panel.setObjectName("panel")
        self.panel.setLayoutDirection(Qt.LayoutDirection.LeftToRight)
        self.panel.setStyleSheet(
            f"#panel{{background:{CARD};border:1px solid {OUTLINE};border-radius:19px}} #rule{{background:{RULE}}}"
        )
        outer.addWidget(self.panel)
        middle = Qt.AlignmentFlag.AlignHCenter
        self.stack = outer
        self.circle = Circle()
        outer.addWidget(self.circle, 0, middle)
        self.words = QLabel()
        self.words.setTextFormat(Qt.TextFormat.RichText)
        self.words.setWordWrap(True)
        self.words.setStyleSheet(
            f"background:{CARD};border:1px solid {OUTLINE};border-radius:14px;padding:3px 10px;"
            f"color:{FOREGROUND};font:15px 'Segoe UI'"
        )
        outer.addWidget(self.words, 0, middle)
        box = QVBoxLayout(self.panel)
        box.setContentsMargins(15, 11, 15, 11)
        box.setSpacing(9)

        head = self.head = QHBoxLayout()
        head.setSpacing(8)
        self.badge = QLabel()
        self.badge.setFixedSize(20, 20)
        self.badge.hide()
        head.addWidget(self.badge)
        self.name = QLabel("NISH")
        self.name.setTextFormat(Qt.TextFormat.PlainText)
        self.name.setStyleSheet(f"font:600 14px 'Segoe UI';color:{FOREGROUND}")
        for part in (self.badge, self.name):
            part.setCursor(Qt.CursorShape.PointingHandCursor)
        self.name.setAccessibleName("تصغير إلى دائرة")
        head.addWidget(self.name)
        head.addStretch()
        self.mode = QLabel()
        self.mode.setStyleSheet(f"color:{MUTED};font:13px 'Segoe UI'")
        head.addWidget(self.mode)
        self.wave = Waveform()
        head.addWidget(self.wave)
        self.pen = IconButton("pencil", "كتابة")
        head.addWidget(self.pen)
        self.stop_btn = RoundButton(stops=True, size=32)
        self.stop_btn.setToolTip("إيقاف · مرتين لإنهاء الاستماع")
        head.addWidget(self.stop_btn)
        box.addLayout(head)

        self.heard = QLabel()
        self.heard.setTextFormat(Qt.TextFormat.RichText)
        self.heard.setWordWrap(True)
        self.heard.setStyleSheet(f"color:{FOREGROUND};font:17px 'Segoe UI'")
        self.heard.hide()
        self.plain = ""
        box.addWidget(self.heard)

        self.chip = QWidget()
        self.chip.setObjectName("chip")
        self.chip.setStyleSheet(f"#chip{{background:{RAISED};border-radius:9px}}")
        chip = QHBoxLayout(self.chip)
        chip.setContentsMargins(8, 5, 8, 5)
        chip.setSpacing(8)
        self.thumb = QLabel()
        self.thumb.setFixedSize(56, 34)
        chip.addWidget(self.thumb)
        self.chip_text = QLabel()
        self.chip_text.setTextFormat(Qt.TextFormat.PlainText)
        self.chip_text.setStyleSheet(f"color:{FOREGROUND};font:14px 'Segoe UI'")
        chip.addWidget(self.chip_text, 1)
        self.remove_shot = QPushButton("×")
        self.remove_shot.setFixedSize(26, 26)
        self.remove_shot.setToolTip("إزالة الصورة")
        self.remove_shot.setAccessibleName("إزالة الصورة")
        self.remove_shot.setCursor(Qt.CursorShape.PointingHandCursor)
        self.remove_shot.setStyleSheet(
            f"QPushButton{{background:transparent;color:{MUTED};border:none;border-radius:8px;font:16px 'Segoe UI'}}"
            f"QPushButton:hover,QPushButton:focus{{color:{FOREGROUND};background:{HOVER}}}"
        )
        chip.addWidget(self.remove_shot)
        self.chip.hide()
        box.addWidget(self.chip)

        self.rule = QWidget()
        self.rule.setObjectName("rule")
        self.rule.setFixedHeight(1)
        box.addWidget(self.rule)
        self.editor = QWidget()
        row = QHBoxLayout(self.editor)
        row.setContentsMargins(0, 0, 0, 0)
        row.setSpacing(10)
        bottom = Qt.AlignmentFlag.AlignBottom
        self.attach = IconButton("plus", "إرفاق صورة", 34)
        row.addWidget(self.attach, 0, bottom)
        self.input = Line()
        self.input.setAcceptRichText(False)
        self.input.setAccessibleName("رسالتك")
        self.input.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.input.setVerticalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.input.setStyleSheet(
            f"QTextEdit{{background:transparent;border:none;color:{FOREGROUND};font:17px 'Segoe UI';"
            f"selection-background-color:{SELECTION}}}"
        )
        self.input.document().setDocumentMargin(5)
        self.input.installEventFilter(self)
        self.input.textChanged.connect(self._fit)
        row.addWidget(self.input, 1, bottom)
        self.send = RoundButton(stops=False, size=34)
        row.addWidget(self.send, 0, bottom)
        box.addWidget(self.editor)
        self.set_open(False)
        self.set_mode("")

    def set_model(self, title: str, mark: QPixmap | None, large: QPixmap) -> None:
        self.circle.mark = large
        self.circle.update()
        self.badge.setVisible(mark is not None)
        if mark is not None:
            self.badge.setPixmap(mark)
        self.name.ensurePolished()
        self.name.setText(self.name.fontMetrics().elidedText(title, Qt.TextElideMode.ElideRight, 230))
        self.name.setToolTip(f"{title} · اضغط للتصغير")

    def set_mode(self, doing: str) -> None:
        self.mode.setText(doing or ("أسمعك" if self.mic else "كتابة"))
        self.wave.setVisible(self.speaking)
        self.circle.show_state(speaking=self.speaking)

    def set_heard(self, settled: str, tentative: str = "") -> None:
        """The user's words: settled ones bright, ones that may still change dimmer."""
        over = len(settled) + len(tentative) - HEARD_MAX_CHARS
        if over > 0:  # follow the newest words
            cut_settled = min(over, len(settled))
            settled, tentative = settled[cut_settled:], tentative[over - cut_settled :]
            settled = "…" + settled
        rtl = is_rtl(settled + tentative)
        self.plain = settled + tentative
        self.heard.setText(
            f'<div dir="{"rtl" if rtl else "ltr"}">{html.escape(settled)}'
            f'<span style="color:{FAINT}">{html.escape(tentative)}</span></div>'
        )
        self.words.setText(self.heard.text().replace("<div ", '<div align="center" ', 1))
        self.heard.setVisible(bool(self.plain))
        self.refit()

    def set_open(self, opened: bool) -> None:
        self.open = opened
        self.editor.setVisible(opened)
        self.rule.setVisible(opened)
        self.pen.set_title("طي الكتابة" if opened else "كتابة", "chevron-up" if opened else "pencil")
        self._fit()

    def _fit(self) -> None:
        # The line reads in the language being typed; empty, it waits for Arabic.
        direction = (
            Qt.LayoutDirection.RightToLeft if is_rtl(self.input.toPlainText()) else Qt.LayoutDirection.LeftToRight
        )
        option = self.input.document().defaultTextOption()
        if option.textDirection() != direction:
            option.setTextDirection(direction)
            self.input.document().setDefaultTextOption(option)
        height = math.ceil(self.input.document().size().height())
        self.input.setFixedHeight(max(34, min(height, 110)))
        self.refit()
        self.changed.emit()

    def refit(self) -> None:
        self.panel.setVisible(self.big)
        self.circle.setVisible(not self.big)
        self.words.setVisible(not self.big and bool(self.plain))
        if not self.big:
            fit_text(self.words, self.plain, WORDS_WIDTH, 26)
            self.layout().invalidate()
            self.layout().activate()
            self.resize(self.sizeHint())
            return
        # A long model name widens the capsule rather than being cut.
        self.panel.setMinimumWidth(0)
        self.panel.setMaximumWidth(16777215)
        need = self.head.minimumSize().width() + 32
        folded = not self.open and self.heard.isHidden()
        width = max(need, CAPSULE_FOLDED if folded else CAPSULE_OPEN)
        self.panel.setFixedWidth(width)
        if not self.heard.isHidden():
            self.heard.setFixedHeight(self.heard.heightForWidth(width - 32))
        self.panel.layout().invalidate()
        self.panel.layout().activate()
        self.layout().activate()
        self.resize(self.sizeHint())

    def put_words_above(self, above: bool) -> None:
        """Near the bottom of the screen the words go over the circle, which must not move for them."""
        if (self.stack.indexOf(self.words) < self.stack.indexOf(self.circle)) != above:
            self.stack.removeWidget(self.words)
            self.stack.insertWidget(
                self.stack.indexOf(self.circle) + (0 if above else 1), self.words, 0, Qt.AlignmentFlag.AlignHCenter
            )
            self.refit()

    def shape(self) -> tuple[QRectF, QRectF]:
        """On screen: the circle or capsule, and the mark inside it."""
        if self.big:
            box = QRect(self.mapToGlobal(self.panel.pos()), self.panel.size())
            mark = QRect(self.mapToGlobal(self.badge.mapTo(self, QPoint(1, 1))), QSize(18, 18))
        else:
            corner = self.mapToGlobal(self.circle.pos()) + QPoint(WAVE_ROOM, WAVE_ROOM)
            box = QRect(corner, QSize(CIRCLE, CIRCLE))
            mark = QRect(corner + QPoint(12, 12), QSize(24, 24))
        return QRectF(box), QRectF(mark)

    def _on_toggle(self, point: QPoint) -> bool:
        if not self.big:
            return self.circle.geometry().contains(point)
        name = QRect(self.name.mapTo(self, QPoint(0, 0)), self.name.size())
        return name.adjusted(-30, -8, 6, 8).contains(point)  # the mark and the name are one target

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self._grab = event.globalPosition().toPoint()
            self._dragging = False

    def mouseMoveEvent(self, event) -> None:
        if self._grab is None:
            return
        delta = event.globalPosition().toPoint() - self._grab
        if self._dragging or delta.manhattanLength() > 6:
            self._dragging = True
            self._grab += delta
            self.moved.emit(delta)

    def mouseReleaseEvent(self, event) -> None:
        pressed, self._grab = self._grab is not None, None
        if self._dragging:
            self._dragging = False
            self.dropped.emit()
        elif pressed and self._on_toggle(event.position().toPoint()):
            self.toggled.emit()

    def eventFilter(self, watched, event) -> bool:
        if event.type() == QEvent.Type.KeyPress:
            if event.key() in (Qt.Key.Key_Return, Qt.Key.Key_Enter) and not (
                event.modifiers() & Qt.KeyboardModifier.ShiftModifier
            ):
                self.submitted.emit()
                return True
        return super().eventFilter(watched, event)


class HotKey(QAbstractNativeEventFilter):
    """Ctrl+Shift+Space from any program."""

    def __init__(self, on_press) -> None:
        super().__init__()
        self._on_press = on_press
        ctypes.windll.user32.RegisterHotKey(None, 1, 0x4000 | 0x0002 | 0x0004, 0x20)

    def nativeEventFilter(self, _kind, message):
        from ctypes import wintypes

        if wintypes.MSG.from_address(int(message)).message == 0x0312:
            self._on_press()
            return True, 0
        return False, 0


def grab_screen() -> Image.Image:
    return ImageGrab.grab(all_screens=False)


def typing_rect() -> tuple[int, int, int, int] | None:
    """The text caret of the focused program, in physical pixels, when it reports one."""
    from ctypes import wintypes

    class Info(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("flags", wintypes.DWORD)]
        _fields_ += [(n, wintypes.HWND) for n in ("active", "focus", "capture", "menu", "moving", "caret")]
        _fields_ += [("rect", wintypes.RECT)]

    info = Info(size=ctypes.sizeof(Info))
    user32 = ctypes.windll.user32
    if not user32.GetGUIThreadInfo(0, ctypes.byref(info)) or not info.caret:
        return None
    point = wintypes.POINT(info.rect.left, info.rect.top)
    user32.ClientToScreen(wintypes.HWND(info.caret), ctypes.byref(point))
    return point.x - 200, point.y - 40, 400, 100


class Pill(QWidget):
    """Owns the capsule and bubble: where they are, and which turn is on screen. Never shown itself."""

    command = pyqtSignal(dict)

    def __init__(self, look=None, animate: bool = False) -> None:
        super().__init__()
        self.look = look  # returns a picture of the primary screen, to find empty space in
        self.dock = Capsule()
        self.bubble = Bubble()
        self.attachment: dict[str, Any] | None = None
        self.model_mark: QPixmap | None = None
        self.visible = True
        self._capturing = False
        self.turns: dict[str, dict[str, Any]] = {}
        self.current = ""
        self.hidden_by_user = False
        self.anchor: QPoint | None = None  # a place on screen the reply is about
        self.bubble_corner: QPoint | None = None  # top right; None hangs it under the capsule
        self._bubble_placed = False
        self.spot = self._load_spot()  # top centre of the circle
        self.morph = Morph() if animate else None
        self._last_stop = 0.0
        self._snip: RegionSnipOverlay | None = None

        self._leave = QTimer(self, singleShot=True)
        self._leave.timeout.connect(self._auto_leave)
        self._switch = QTimer(self, singleShot=True)
        self._switch.timeout.connect(self._show_turn)
        self._forget = QTimer(self, singleShot=True)
        self._forget.timeout.connect(self._forget_heard)

        dock = self.dock
        dock.pen.clicked.connect(lambda: self.set_open(not dock.open))
        dock.stop_btn.clicked.connect(self.stop)
        dock.moved.connect(self._drag)
        dock.dropped.connect(self._save_spot)
        dock.toggled.connect(lambda: self.set_big(not dock.big))
        dock.submitted.connect(self.submit)
        dock.send.clicked.connect(self.submit)
        dock.attach.clicked.connect(self.pick_attachment)
        dock.remove_shot.clicked.connect(self.clear_attachment)
        dock.changed.connect(self.sync)
        dock.installEventFilter(self)
        dock.input.installEventFilter(self)
        self.bubble.dismissed.connect(self.dismiss)
        self.bubble.stop.connect(self.stop)
        self.bubble.moved.connect(self._drag_bubble)
        self.command.connect(self.apply)
        self._set_model("")

    # ---- place ----
    def _area(self, point: QPoint) -> QRect:
        screen = QGuiApplication.screenAt(point) or QGuiApplication.primaryScreen()
        return screen.availableGeometry()

    def _load_spot(self) -> QPoint:
        area = QGuiApplication.primaryScreen().availableGeometry()
        try:
            x, y = json.loads(POSITION_FILE.read_text(encoding="utf-8"))
            point = QPoint(int(x), int(y))
            if QGuiApplication.screenAt(point):
                return point
        except (OSError, ValueError, TypeError):
            pass
        return QPoint(area.center().x(), area.top() + 20)

    def _save_spot(self) -> None:
        try:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            POSITION_FILE.write_text(json.dumps([self.spot.x(), self.spot.y()]), encoding="utf-8")
        except OSError:
            pass

    def _drag(self, delta: QPoint) -> None:
        area = self._area(self.spot + delta)
        half = CIRCLE // 2
        self.spot = QPoint(
            max(area.left() + half, min((self.spot + delta).x(), area.right() - half)),
            max(area.top(), min((self.spot + delta).y(), area.bottom() - CIRCLE)),
        )
        self.place()

    def _drag_bubble(self, delta: QPoint) -> None:
        self.anchor = None
        self.bubble_corner = self.bubble.pos() + QPoint(self.bubble.width(), 0) + delta
        self.place()

    @staticmethod
    def _beside(box: QRect, size: QSize, area: QRect) -> QPoint:
        """Next to `box`, on whichever side has room, sharing its nearer vertical edge."""
        centre = box.center()
        x = box.left() if centre.x() < area.center().x() else box.right() - size.width() + 1
        above, below = box.top() - GAP - size.height(), box.bottom() + 1 + GAP
        y = below if centre.y() < area.center().y() else above
        return Pill._inside(QPoint(x, y), size, area)

    @staticmethod
    def _inside(point: QPoint, size: QSize, area: QRect) -> QPoint:
        return QPoint(
            max(area.left() + MARGIN, min(point.x(), area.right() - MARGIN - size.width() + 1)),
            max(area.top() + MARGIN, min(point.y(), area.bottom() - MARGIN - size.height() + 1)),
        )

    def place(self) -> None:
        dock, area = self.dock, self._area(self.spot)
        low = self._low(area)
        dock.put_words_above(low)
        size = dock.size()
        # Everything opens away from the nearer edge, so the circle stays where the user put it.
        edge = 0 if dock.big else WAVE_ROOM
        top = self.spot.y() + CIRCLE + edge - size.height() if low else self.spot.y() - edge
        corner = QPoint(self.spot.x() - size.width() // 2, top)
        if dock.big:
            corner = self._inside(corner, size, area)
        else:  # the waves keep their own margin
            corner.setX(max(area.left(), min(corner.x(), area.right() - size.width() + 1)))
            corner.setY(max(area.top(), min(corner.y(), area.bottom() - size.height() + 1)))
        dock.move(corner)
        size = self.bubble.size()
        if self.anchor is not None:
            point = self._beside(QRect(self.anchor - QPoint(6, 6), QSize(12, 12)), size, self._area(self.anchor))
        elif self.bubble_corner is not None:
            corner = self.bubble_corner
            point = self._inside(corner - QPoint(size.width(), 0), size, self._area(corner - QPoint(1, 0)))
        else:
            box = QRect(self.dock.pos(), self.dock.size())
            point = self._beside(box, size, area)
        box = QRect(self.dock.pos(), self.dock.size())
        if QRect(point, size).intersects(box):  # the capsule grew over it
            point = self._beside(box, size, area)
        self.bubble.move(point)

    def _low(self, area: QRect) -> bool:
        return self.spot.y() + CIRCLE // 2 > area.center().y()

    def _find_room(self) -> QPoint | None:
        """An empty part of the primary screen near the mouse, clear of the capsule and the typing."""
        screen = QGuiApplication.primaryScreen()
        mouse = QCursor.pos()
        if self.look is None or not screen.geometry().contains(mouse):
            return None
        try:
            picture = self.look()
            caret = typing_rect() if QGuiApplication.platformName() == "windows" else None
        except OSError:
            return None
        ratio, area = screen.devicePixelRatio(), screen.availableGeometry()
        ox, oy = area.left() * ratio, area.top() * ratio
        picture = picture.crop((int(ox), int(oy), int(ox + area.width() * ratio), int(oy + area.height() * ratio)))

        def local(x: float, y: float, w: float, h: float) -> tuple[float, float, float, float]:
            return x * ratio - ox, y * ratio - oy, w * ratio, h * ratio

        avoid = [
            local(
                self.spot.x() - CAPSULE_OPEN / 2 - GAP,
                self.spot.y() + CIRCLE + GAP - 260 if self._low(area) else self.spot.y() - GAP,
                CAPSULE_OPEN + 2 * GAP,
                260,
            ),
            local(mouse.x() - 70, mouse.y() - 50, 140, 100),
        ]
        if caret:
            avoid.append((caret[0] - ox, caret[1] - oy, caret[2], caret[3]))
        room = (round(BUBBLE_ROOM[0] * ratio), round(BUBBLE_ROOM[1] * ratio))
        found = quiet_spot(picture, room, avoid, (mouse.x() * ratio - ox, mouse.y() * ratio - oy), round(MARGIN * ratio))
        if found is None:
            return None
        return QPoint(round((found[0] + ox + room[0]) / ratio), round((found[1] + oy) / ratio))

    # ---- write ----
    def set_big(self, big: bool) -> None:
        dock = self.dock
        if big == dock.big:
            return
        before = dock.shape()
        if not big:
            dock.set_open(False)
        dock.big = big
        self.sync()
        if self.morph is not None and dock.isVisible():
            self.morph.run(dock, before, dock.circle.mark)

    def set_open(self, opened: bool) -> None:
        if opened:
            self.set_big(True)
        self.dock.set_open(opened)
        self.sync()
        if opened:
            if self.visible:
                self.dock.activateWindow()
            self.dock.input.setFocus()

    def summon(self) -> None:
        """The shortcut: open ready to type, or back to the circle."""
        self.visible = True
        if self.dock.big:
            self.set_big(False)
        else:
            self.set_open(True)

    def eventFilter(self, watched, event) -> bool:
        if event.type() == QEvent.Type.KeyPress and event.key() == Qt.Key.Key_Escape:
            if self.dock.open:
                self.set_open(False)  # the draft stays
            else:
                self.set_big(False)
            return True
        return super().eventFilter(watched, event)

    def submit(self) -> None:
        text = self.dock.input.toPlainText().strip()
        if not text and not self.attachment:
            return
        emit({"event": "submit_text", "text": text, "attachment": self.attachment})
        self.dock.input.clear()
        self.clear_attachment()

    def stop(self) -> None:
        now = time.perf_counter()
        emit({"event": "stop_clicked", "emergency": now - self._last_stop < 0.45})
        self._last_stop = now

    # ---- what the user said ----
    def hear(self, state: str, text: str, settled: str) -> None:
        self._forget.stop()
        self.dock.speaking = state == "speaking"
        if state == "speaking":
            settled = settled if text.startswith(settled) else ""
            self.dock.set_heard(settled, text[len(settled) :])
            self.dock.set_mode("أسمعك")
        elif state == "settling":
            self.dock.set_mode("أفهم كلامك…")
        else:  # "final" (the corrected words) or "nothing"
            self.dock.set_heard(text)
            self.dock.set_mode("")
        self.sync()

    def _forget_heard(self) -> None:
        self.dock.set_heard("")
        self.sync()

    # ---- attach ----
    def pick_attachment(self) -> None:
        menu = QMenu(self.dock)
        menu.setLayoutDirection(Qt.LayoutDirection.RightToLeft)
        menu.setStyleSheet(
            f"QMenu{{background:{CARD};color:{FOREGROUND};border:1px solid {OUTLINE};padding:5px;font:14px 'Segoe UI'}}"
            f"QMenu::item{{padding:8px 14px;border-radius:6px}}QMenu::item:selected{{background:{HOVER}}}"
        )
        area = menu.addAction("تحديد منطقة")
        full = menu.addAction("لقطة شاشة")
        photo = menu.addAction("صورة من الجهاز")
        choice = menu.exec(self.dock.attach.mapToGlobal(QPoint(0, self.dock.attach.height() + 6)))
        menu.deleteLater()
        if choice is photo:
            path, _ = QFileDialog.getOpenFileName(self.dock, "إرفاق صورة", "", "Images (*.jpg *.jpeg *.png *.webp)")
            if path:
                self.capture(photo=path)
        elif choice is full or choice is area:
            self._hide_windows()
            QTimer.singleShot(90, self.capture if choice is full else self._open_snip)

    def _hide_windows(self) -> None:
        # Screenshots must never include NISH's own windows, even if a reply lands meanwhile.
        self._capturing = True
        self.dock.hide()
        self.bubble.hide()

    def _open_snip(self) -> None:
        self._snip = RegionSnipOverlay()
        self._snip.captured.connect(self._snipped)
        self._snip.show()
        self._snip.activateWindow()

    def _snipped(self, rect: QRect | None) -> None:
        if rect is None:
            self._capturing = False
            self.set_open(True)
            return
        ratio = QGuiApplication.primaryScreen().devicePixelRatio()
        region = tuple(round(v * ratio) for v in (rect.left(), rect.top(), rect.right() + 1, rect.bottom() + 1))
        QTimer.singleShot(60, lambda: self.capture(region=region))

    def capture(self, region: tuple[int, ...] | None = None, photo: str = "") -> None:
        try:
            if photo:
                with Image.open(photo) as original:
                    if original.width * original.height > 16_000_000:
                        raise ValueError("image too large")
                    img = ImageOps.exif_transpose(original).convert("RGB")
            else:
                img = ImageGrab.grab(bbox=region, all_screens=False).convert("RGB")
            shots = DATA_DIR / "pill_screenshots"
            shots.mkdir(parents=True, exist_ok=True)
            path = shots / f"shot_{int(time.time() * 1000)}.png"
            img.save(path, format="PNG")
            preview = img.copy()
            preview.thumbnail((1280, 1280 * max(1, img.height)), Image.Resampling.BILINEAR)
            buf = io.BytesIO()
            preview.save(buf, format="JPEG", quality=78)
            self.attachment = {
                "kind": "user_screenshot",
                "path": str(path),
                "width": img.width,
                "height": img.height,
                "region": list(region) if region else None,
                "jpeg_b64": base64.b64encode(buf.getvalue()).decode("ascii"),
                "ts": round(time.time(), 3),
            }
            thumb = QPixmap(str(path)).scaled(
                56, 34, Qt.AspectRatioMode.KeepAspectRatioByExpanding, Qt.TransformationMode.SmoothTransformation
            )
            self.dock.thumb.setPixmap(thumb.copy((thumb.width() - 56) // 2, (thumb.height() - 34) // 2, 56, 34))
            name = Path(photo).name if photo else ("منطقة من الشاشة" if region else "لقطة شاشة")
            label = self.dock.chip_text
            label.setText(label.fontMetrics().elidedText(name, Qt.TextElideMode.ElideMiddle, 200))
            self.dock.chip.show()
            self.dock.input.set_hint("اسأل عن الصورة…")
        except (OSError, ValueError, Image.DecompressionBombError):
            self.update_turn("attachment", "error", text="ما قدرت أرفق الصورة. جرّب صورة أصغر.")
        finally:
            self._capturing = False
            self.set_open(True)

    def clear_attachment(self) -> None:
        self.attachment = None
        self.dock.chip.hide()
        self.dock.input.set_hint(PLACEHOLDER)
        self.dock.refit()
        self.sync()

    # ---- replies ----
    def latest(self) -> str:
        """The turn an update without an id belongs to: the newest one still waiting, else a new one."""
        for turn, state in reversed(self.turns.items()):
            if state["running"]:
                return turn
        return f"local-{time.monotonic_ns()}"

    def update_turn(self, turn: str, kind: str, *, text: str | None = None, note: str = "", running: bool = False) -> None:
        turn = turn or self.latest()
        state = self.turns.setdefault(turn, {"text": "", "seen": False})
        state.update(kind=kind, note=note, running=running, seen=False)
        if text is not None:
            state["text"] = text
        if not running:
            state["done_at"] = time.monotonic()
        while len(self.turns) > 12:
            self.turns.pop(next(iter(self.turns)))
        self._show_turn()

    def _show_turn(self) -> None:
        """Newest turn first, but a finished short answer stays up long enough to read."""
        shown = self.turns.get(self.current)
        waiting = [t for t, s in self.turns.items() if t != self.current and not s["seen"]]
        if shown is None or not shown["running"]:
            held = shown["done_at"] + SHORT_REPLY_HOLD_S - time.monotonic() if shown else 0
            newer = [t for t in waiting if list(self.turns).index(t) > list(self.turns).index(self.current)] if shown else waiting
            if newer:
                self.current = newer[-1]
            elif waiting and held > 0:
                self._switch.start(int(held * 1000) + 20)
            elif waiting:
                self.current = waiting[-1]
        elif waiting:
            newest = list(self.turns)[-1]
            if newest in waiting:
                self.current = newest
        state = self.turns.get(self.current)
        if state is None:
            return
        state["seen"] = not state["running"]
        if self.hidden_by_user or not self._bubble_placed:
            # Chosen once as it appears; a reply never moves while it is being read.
            self.bubble_corner = None if self.anchor else self._find_room()
            self._bubble_placed = True
        self.hidden_by_user = False
        self.bubble.render_state(state, self.model_mark)
        self.sync()
        self._schedule_leave()

    def _schedule_leave(self) -> None:
        state = self.turns.get(self.current)
        if state is None or state["running"]:
            self._leave.stop()
            return
        self._leave.start(min(60000, 8000 + 70 * len(state["text"])))

    def _auto_leave(self) -> None:
        if self.bubble.underMouse() or self.bubble.reply.textCursor().hasSelection():
            self._leave.start(4000)
        else:
            self.dismiss()

    def dismiss(self) -> None:
        self.hidden_by_user = True
        self.anchor = None
        self.sync()

    def sync(self) -> None:
        dock = self.dock
        running = any(state["running"] for state in self.turns.values())
        if not running and not dock.heard.isHidden() and not dock.mode.text().endswith("…"):
            if not self._forget.isActive():
                self._forget.start(HEARD_HOLD_MS)
        else:
            self._forget.stop()
        shown = self.turns.get(self.current, {"running": False, "kind": ""})
        kind = shown["kind"] if shown["running"] else next((t["kind"] for t in self.turns.values() if t["running"]), "")
        if kind:
            tone = ACTIVITY[kind][0] if kind in ACTIVITY else FOREGROUND
            has_badge = kind in ACTIVITY and kind != "thinking"
            dock.circle.show_state(tone=tone, badge=activity_mark(kind, 13, 2.2) if has_badge else None)
        else:
            settling = dock.mode.text().endswith("…")
            dock.circle.show_state(tone=FOREGROUND if settling else "")
        dock.send.setEnabled(bool(dock.input.toPlainText().strip() or self.attachment))
        dock.refit()
        self.place()
        visible = self.visible and not self._capturing
        dock.setVisible(visible)
        self.bubble.setVisible(visible and self.current in self.turns and not self.hidden_by_user)

    # ---- commands ----
    def apply(self, msg: dict[str, Any]) -> None:
        cmd = msg.get("cmd")
        turn = str(msg.get("turn") or "")
        if msg.get("at"):
            self.anchor = self._logical(msg["at"])
        if cmd == "quit":
            QApplication.quit()
        elif cmd in ("show", "hide"):
            self.visible = cmd == "show"
            self.sync()
        elif cmd == "levels":
            self.dock.wave.levels = ([float(v) for v in msg.get("levels") or []] + [0.0] * 4)[:4]
            self.dock.wave.update()
            self.dock.circle.level = max(self.dock.wave.levels)
        elif cmd == "mic":
            self.dock.mic = bool(msg.get("active"))
            self.dock.speaking = False
            self.dock.set_mode("")
            self.sync()
        elif cmd == "heard":
            self.hear(str(msg.get("state") or ""), str(msg.get("text") or ""), str(msg.get("settled") or ""))
        elif cmd == "model":
            self._set_model(str(msg.get("model") or ""))
        elif cmd == "turn":
            self.anchor = None
            self.update_turn(turn, "thinking", text="", running=True)
        elif cmd == "stream":
            self.update_turn(turn, "reply", text=str(msg.get("text") or ""), running=True)
        elif cmd == "stopped":
            for key, state in list(self.turns.items()):
                if state["running"] and (not turn or key == turn):
                    self.update_turn(key, "error", note="توقف")
        elif cmd == "status":
            self._status(str(msg.get("state") or ""), str(msg.get("label") or "").strip(), turn)
        elif cmd == "clear":
            self._clear()
        elif cmd == "big":
            self.set_big(bool(msg.get("big", True)))
        elif cmd == "open":
            self.set_open(bool(msg.get("open", True)))
        elif cmd == "snapshot":  # visual checks under QT_QPA_PLATFORM=offscreen
            self._snapshot(msg)

    def _status(self, state: str, label: str, turn: str) -> None:
        if state == "idle":
            self._clear()
        elif state in ACTIVITY and state != "error":
            self.update_turn(turn, state, note=label, running=True)
        elif label:
            self.update_turn(turn, "error" if state == "error" else "reply", text=label)

    def _clear(self) -> None:
        self.turns.clear()
        self.current = ""
        self.anchor = None
        self._bubble_placed = False
        self.dock.speaking = False
        self.dock.set_heard("")
        self.dock.set_mode("")
        self.sync()

    def _set_model(self, model: str) -> None:
        low = model.lower()
        icon = next((name for name, pattern in MODEL_ICONS if re.search(pattern, low)), "")
        path = ROOT / "assets" / "model-icons" / f"{icon}.svg"
        if icon and path.is_file():
            raw = path.read_bytes().replace(b"currentColor", FOREGROUND.encode())
        else:
            raw = composer_svg("nish", FOREGROUND)
        self.model_mark = svg_pixmap(raw, 18)
        self.bubble.mark.setToolTip(model)
        self.dock.set_model(model_title(model), self.model_mark, svg_pixmap(raw, 24))
        self.sync()

    @staticmethod
    def _logical(at: list[float]) -> QPoint:
        """Tools report physical pixels; Qt places windows in scaled ones."""
        for screen in QGuiApplication.screens():
            geo, ratio = screen.geometry(), screen.devicePixelRatio()
            x, y = at[0] - geo.left(), at[1] - geo.top()
            if 0 <= x < geo.width() * ratio and 0 <= y < geo.height() * ratio:
                return QPoint(geo.left() + int(x / ratio), geo.top() + int(y / ratio))
        return QPoint(int(at[0]), int(at[1]))

    def _heard_text(self) -> str:
        doc = QTextDocument()
        doc.setHtml(self.dock.heard.text())
        return "" if self.dock.heard.isHidden() else doc.toPlainText()

    def _snapshot(self, msg: dict[str, Any]) -> None:
        canvas = QPixmap(QGuiApplication.primaryScreen().size())
        canvas.fill(QColor(str(msg.get("background") or "#3a4250")))
        p = QPainter(canvas)
        if msg.get("behind"):
            p.drawPixmap(canvas.rect(), QPixmap(str(msg["behind"])))
        for window in (self.bubble, self.dock):
            if window.isVisible():
                window.render(p, window.pos(), flags=QWidget.RenderFlag.DrawChildren)
        p.end()
        canvas.save(str(msg["path"]))
        rects = {
            name: [w.x(), w.y(), w.width(), w.height()] if w.isVisible() else None
            for name, w in (("dock", self.dock), ("bubble", self.bubble))
        }
        emit({"event": "snapshot", "path": msg["path"], "text": self.bubble.reply.toPlainText(), "heard": self._heard_text(), **rects})


def run() -> None:
    # Windows pipes default to the ANSI code page, which garbles Arabic in and drops it on the way out.
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    app = QApplication(sys.argv)
    app.setQuitOnLastWindowClosed(False)
    on_desktop = app.platformName() == "windows"
    pill = Pill(look=grab_screen if on_desktop else None, animate=on_desktop)
    hotkey = None
    if on_desktop:
        hotkey = HotKey(pill.summon)
        app.installNativeEventFilter(hotkey)

    def read_stdin() -> None:
        for raw in sys.stdin:
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if isinstance(msg, dict):
                pill.command.emit(msg)
        pill.command.emit({"cmd": "quit"})

    threading.Thread(target=read_stdin, daemon=True).start()
    sys.exit(app.exec())
