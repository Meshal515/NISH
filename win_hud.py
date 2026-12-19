"""Quiet, non-interactive Windows overlay components. All coordinates are Qt pixels."""

from functools import lru_cache
from pathlib import Path
import re

from PyQt6.QtCore import QPointF, QRectF, Qt
from PyQt6.QtGui import QColor, QFont, QFontMetricsF, QPen, QTextOption
from PyQt6.QtSvg import QSvgRenderer

CENTER = Qt.AlignmentFlag.AlignCenter
INK = QColor("#f4f4f3")
SUB = QColor("#b5b5b3")
SURFACE = QColor(26, 26, 25, 251)


def identity(value):
    name = " ".join((value or "").split())[:56]
    low = name.lower()
    for icon, pattern in (
        ("claude", "claude|opus|sonnet|haiku|anthropic"),
        ("codex", "codex"),
        ("openai", r"openai|gpt|\bo[134]\b"),
        ("gemini", "gemini"),
        ("antigravity", "antigravity"),
        ("deepseek", "deepseek"),
        ("qwen", "qwen"),
        ("grok", "grok"),
        ("mistral", "mistral|mixtral"),
    ):
        if re.search(pattern, low):
            return name, icon
    return name, ""


@lru_cache(maxsize=10)
def logo(icon):
    # Only fixed, bundled Lobe Icons filenames are passed here.
    path = Path(__file__).parent / "assets" / "model-icons" / (icon + ".svg")
    if icon and path.is_file():
        return QSvgRenderer(path.read_bytes().replace(b"currentColor", b"#f4f4f3"))


def font(px, bold=False):
    f = QFont("Segoe UI")
    f.setPixelSize(px)
    f.setWeight(QFont.Weight.DemiBold if bold else QFont.Weight.Normal)
    return f


def surface(p, rect, radius=10):
    p.setPen(Qt.PenStyle.NoPen)
    for offset, opacity in ((3, 9), (2, 13), (1, 22)):
        p.setBrush(QColor(0, 0, 0, opacity))
        p.drawRoundedRect(rect.adjusted(-offset, 0, offset, offset * 1.6), radius + offset, radius + offset)
    p.setPen(QPen(QColor("#454543"), 1))
    p.setBrush(SURFACE)
    p.drawRoundedRect(rect, radius, radius)


def measured(text, f, limit):
    fm = QFontMetricsF(f)
    text = fm.elidedText(text, Qt.TextElideMode.ElideRight, max(1, limit))
    return text, fm.horizontalAdvance(text)


def brand(p, model, x, y, limit, paint=True):
    name, icon = identity(model)
    if not name:
        return 0
    renderer = logo(icon)
    gap = 26 if renderer else 0
    name, length = measured(name, font(13, True), limit - gap)
    if paint:
        if renderer:
            renderer.render(p, QRectF(x, y - 9, 18, 18))
        p.setFont(font(13, True))
        p.setPen(INK)
        p.drawText(QRectF(x + gap, y - 12, length + 1, 24), CENTER, name)
    return length + gap


def status(p, width, model, state, label, levels, preview):
    if state == "idle":
        return
    listening = state == "listening"
    name_w = brand(p, model, 0, 0, min(width * 0.32, 218), False)
    key = "Esc ×2" if listening else ""
    if listening and preview:
        label = "أسمعك · معاينة"
    left = name_w + 25 if name_w else 0
    right = 62 if key else 0
    label, tw = measured(label, font(15), min(450, width - left - right - 88))
    w = left + tw + right + 60
    x, y = round((width - w) / 2), 35
    surface(p, QRectF(x + 0.5, y - 21.5, round(w), 43), 12)
    x += 14
    if name_w:
        brand(p, model, x, y, min(width * 0.32, 218))
        x += left
        p.setPen(QPen(QColor("#484847"), 1))
        p.drawLine(QPointF(x - 12, y - 8), QPointF(x - 12, y + 8))
    p.setPen(INK)
    p.setFont(font(15))
    p.drawText(QRectF(x, y - 14, tw + 2, 28), CENTER, label)
    x += tw + 18
    if listening:
        p.setPen(QPen(INK, 2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        for i, level in enumerate(levels):
            h = 0.6 + 8 * level
            p.drawLine(QPointF(x + i * 4, y - h), QPointF(x + i * 4, y + h))
    else:
        p.setPen(QPen(INK, 1.6, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        if state == "done":
            p.drawLine(QPointF(x, y), QPointF(x + 4, y + 4))
            p.drawLine(QPointF(x + 4, y + 4), QPointF(x + 12, y - 5))
        elif state == "error":
            p.drawLine(QPointF(x + 6, y - 6), QPointF(x + 6, y + 1))
            p.drawPoint(QPointF(x + 6, y + 5))
        else:
            for i in range(3):
                p.drawPoint(QPointF(x + 5 * i, y))
    if key:
        rect = QRectF(x + 31, y - 10, 47, 20)
        p.setPen(QPen(QColor("#494947"), 1))
        p.setBrush(QColor("#292928"))
        p.drawRoundedRect(rect, 5, 5)
        p.setPen(SUB)
        p.setFont(font(11))
        p.drawText(rect, CENTER, key)


def tag(p, width, height, x, y, text, alpha, align="left", size=15):
    if not text:
        return
    p.save()
    p.setOpacity(alpha)
    f = font(size, True)
    text, tw = measured(text, f, min(340, width - 46))
    w = tw + 22
    x -= {"center": w / 2, "right": w}.get(align, 0)
    r = QRectF(max(8, min(width - w - 8, x)), max(8, min(height - 40, y - 16)), w, 32)
    surface(p, r, 7)
    p.setFont(f)
    p.setPen(INK)
    p.drawText(r, CENTER, text)
    p.restore()


def card(p, width, height, model, text, rtl, pos, alpha, remaining):
    p.save()
    p.setOpacity(alpha)
    f = font(17)
    fm = QFontMetricsF(f)
    pad = 18
    w = min(width - 32, 384, max(256, fm.horizontalAdvance(text) + 2 * pad + 2))
    header = 30 if model else 0
    flags = Qt.TextFlag.TextWordWrap
    max_h = max(40, height - 120 - header)
    bounds = fm.boundingRect(QRectF(0, 0, w - 2 * pad, 10000), flags, text)
    h = min(max_h, bounds.height() + 5) + 2 * pad + header
    x, y = pos if pos else (width - w - 22, 76)
    x, y = max(12, min(width - w - 12, x)), max(12, min(height - h - 12, y))
    rect = QRectF(x, y, w, h)
    surface(p, rect, 13)
    if model:
        brand(p, model, x + pad, y + pad + 8, w - 2 * pad)
    opt = QTextOption(Qt.AlignmentFlag.AlignLeft)
    opt.setTextDirection(Qt.LayoutDirection.RightToLeft if rtl else Qt.LayoutDirection.LeftToRight)
    opt.setWrapMode(QTextOption.WrapMode.WrapAtWordBoundaryOrAnywhere)
    p.setFont(f)
    p.setPen(INK)
    body = rect.adjusted(pad, pad + header, -pad, -pad)
    p.setClipRect(body)
    p.drawText(body, text, opt)
    p.setClipping(False)
    if remaining is not None:
        p.setPen(QPen(QColor("#71716e"), 1.5))
        p.drawLine(QPointF(x + pad, y + h - 8), QPointF(x + pad + (w - 2 * pad) * remaining, y + h - 8))
    p.restore()
