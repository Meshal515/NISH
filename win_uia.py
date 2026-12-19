"""Fast Windows UI Automation element mapper for Freefall.

Walks the foreground window's control tree with strict time & depth budgets
so every observe/listen call returns exact numbered clickable/editable UI
elements (`#1`, `#2`, ...) in screenshot pixel coordinates — eliminating
blind pixel guessing!

Passwords (IsPassword=True) are NEVER read or included.
"""

from __future__ import annotations

import ctypes
import time
from dataclasses import dataclass
from typing import Any

INTERACTIVE_TYPES = {
    "ButtonControl": "button",
    "EditControl": "input",
    "ComboBoxControl": "combo",
    "CheckBoxControl": "checkbox",
    "RadioButtonControl": "radio",
    "HyperlinkControl": "link",
    "TabItemControl": "tab",
    "ListItemControl": "item",
    "MenuItemControl": "menu",
    "TreeItemControl": "item",
    "SplitButtonControl": "button",
    "SliderControl": "slider",
    "ToggleButtonControl": "button",
}

TEXT_TYPES = {"EditControl", "DocumentControl", "ComboBoxControl"}


@dataclass
class UIElement:
    idx: int
    role: str
    name: str
    x: int  # center X in screenshot coords
    y: int  # center Y in screenshot coords
    w: int
    h: int
    screen_x: int  # center X in physical monitor coords
    screen_y: int  # center Y in physical monitor coords

    def to_line(self) -> str:
        clean = self.name.replace("\n", " ").replace("\r", " ").strip()[:48]
        return f"#{self.idx} {self.role} {clean!r}"


def _foreground_title() -> str:
    try:
        user32 = ctypes.windll.user32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return ""
        n = user32.GetWindowTextLengthW(hwnd)
        if n <= 0:
            return ""
        buf = ctypes.create_unicode_buffer(n + 1)
        user32.GetWindowTextW(hwnd, buf, n + 1)
        return buf.value
    except Exception:
        return ""


def scan_elements(
    *,
    display_x: int = 0,
    display_y: int = 0,
    display_w: int = 1920,
    display_h: int = 1080,
    frame_w: int = 1280,
    frame_h: int = 720,
    max_elements: int = 65,
    max_depth: int = 20,
    budget_s: float = 0.35,
) -> tuple[str, list[UIElement]]:
    """Scan the foreground window and return (window_title, elements)."""
    title = _foreground_title()
    elements: list[UIElement] = []
    deadline = time.perf_counter() + budget_s
    sx = frame_w / max(1, display_w)
    sy = frame_h / max(1, display_h)

    import contextlib
    import sys

    try:
        with contextlib.redirect_stdout(sys.stderr):
            import uiautomation as auto
    except Exception:
        return title, elements

    try:
        with auto.UIAutomationInitializerInThread():
            return _scan_with_uia(
                auto,
                title=title,
                display_x=display_x,
                display_y=display_y,
                display_w=display_w,
                display_h=display_h,
                frame_w=frame_w,
                frame_h=frame_h,
                max_elements=max_elements,
                max_depth=max_depth,
                deadline=deadline,
                sx=sx,
                sy=sy,
            )
    except Exception:
        return title, elements


def _scan_with_uia(
    auto: Any,
    *,
    title: str,
    display_x: int,
    display_y: int,
    display_w: int,
    display_h: int,
    frame_w: int,
    frame_h: int,
    max_elements: int,
    max_depth: int,
    deadline: float,
    sx: float,
    sy: float,
) -> tuple[str, list[UIElement]]:
    elements: list[UIElement] = []
    try:
        hwnd = ctypes.windll.user32.GetForegroundWindow()
        if not hwnd:
            return title, elements
        root = auto.ControlFromHandle(hwnd)
        if root is None:
            return title, elements
        if not title:
            title = root.Name or ""
    except Exception:
        return title, elements

    # Also include taskbar / start button? Focus on active window first for speed.
    stack: list[tuple[Any, int]] = [(root, 0)]
    seen: set[tuple[str, int, int, int, int]] = set()
    visited = 0

    while stack and len(elements) < max_elements and visited < 1500:
        if time.perf_counter() >= deadline:
            break
        ctrl, depth = stack.pop()
        visited += 1
        try:
            ctype = ctrl.ControlTypeName or ""
        except Exception:
            continue

        role = INTERACTIVE_TYPES.get(ctype)
        if role:
            try:
                rect = ctrl.BoundingRectangle
                l, t, r, b = rect.left, rect.top, rect.right, rect.bottom
                rw, rh = r - l, b - t
                if (
                    rw >= 8
                    and rh >= 8
                    and r > display_x
                    and b > display_y
                    and l < display_x + display_w
                    and t < display_y + display_h
                    and not ctrl.IsOffscreen
                ):
                    is_pw = False
                    if ctype in TEXT_TYPES:
                        try:
                            is_pw = bool(ctrl.IsPassword)
                        except Exception:
                            is_pw = True
                    if not is_pw:
                        try:
                            name = (ctrl.Name or "").strip()
                        except Exception:
                            name = ""
                        if not name:
                            try:
                                name = (ctrl.AutomationId or "").strip()
                            except Exception:
                                name = ""
                        if name or role in ("input", "combo"):
                            cx_phys = int((l + r) / 2)
                            cy_phys = int((t + b) / 2)
                            fx = int((cx_phys - display_x) * sx)
                            fy = int((cy_phys - display_y) * sy)
                            fw = max(1, int(rw * sx))
                            fh = max(1, int(rh * sy))
                            key = (role, fx // 6, fy // 6, fw // 10, fh // 10)
                            if key not in seen and 0 <= fx < frame_w and 0 <= fy < frame_h:
                                seen.add(key)
                                elements.append(
                                    UIElement(
                                        idx=len(elements) + 1,
                                        role=role,
                                        name=name or "(unnamed)",
                                        x=fx,
                                        y=fy,
                                        w=fw,
                                        h=fh,
                                        screen_x=cx_phys,
                                        screen_y=cy_phys,
                                    )
                                )
            except Exception:
                pass

        if depth < max_depth:
            try:
                children = ctrl.GetChildren()
                for ch in reversed(children):
                    stack.append((ch, depth + 1))
            except Exception:
                pass

    return title, elements


def format_elements(title: str, elements: list[UIElement], limit: int = 50) -> str:
    header = f"Active window: {title!r} | {len(elements)} interactive UI elements"
    if not elements:
        return header
    lines = [header]
    for el in elements[:limit]:
        lines.append(el.to_line())
    return "\n".join(lines)
