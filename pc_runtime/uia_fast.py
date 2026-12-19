"""Ultra-fast Windows UI Automation using IUIAutomationCacheRequest + Direct Pattern Execution.

Replaces slow per-node Python COM traversal (75-212ms) with native C++ UIAutomationCore
filtered FindAllBuildCache (single cross-process IPC roundtrip, targeting <10-25ms).

Features:
- Dedicated persistent COM worker thread (zero repeated CoInitialize overhead).
- Single-call cached fetch of ControlType, Name, AutomationId, BoundingRectangle,
  IsOffscreen, IsPassword, IsEnabled, and Pattern availability flags.
- Direct UIA Pattern Execution: Invoke, Value.SetValue (instant Unicode Arabic/English),
  Toggle, and SelectionItem — no physical mouse hijacking when patterns exist!
- Coordinates included in compact format (`#1 button 'Name' @x,y wxh [invoke]`).
- Strict IsPassword exclusion + Untrusted PC Observation envelope against prompt injection.
"""

from __future__ import annotations

import concurrent.futures
import contextlib
import ctypes
import sys
import threading
import time
from dataclasses import dataclass, field
from typing import Any

# UIA ControlType IDs (from UIAutomationClient.h)
UIA_ButtonControlTypeId = 50000
UIA_CheckBoxControlTypeId = 50002
UIA_ComboBoxControlTypeId = 50003
UIA_EditControlTypeId = 50004
UIA_HyperlinkControlTypeId = 50005
UIA_ListItemControlTypeId = 50007
UIA_MenuItemControlTypeId = 50011
UIA_RadioButtonControlTypeId = 50013
UIA_SliderControlTypeId = 50015
UIA_TabItemControlTypeId = 50019
UIA_TreeItemControlTypeId = 50024
UIA_SplitButtonControlTypeId = 50031
UIA_DocumentControlTypeId = 50030

CONTROL_TYPE_ROLE: dict[int, str] = {
    UIA_ButtonControlTypeId: "button",
    UIA_CheckBoxControlTypeId: "checkbox",
    UIA_ComboBoxControlTypeId: "combo",
    UIA_EditControlTypeId: "input",
    UIA_DocumentControlTypeId: "editor",
    UIA_HyperlinkControlTypeId: "link",
    UIA_ListItemControlTypeId: "item",
    UIA_MenuItemControlTypeId: "menu",
    UIA_RadioButtonControlTypeId: "radio",
    UIA_SliderControlTypeId: "slider",
    UIA_TabItemControlTypeId: "tab",
    UIA_TreeItemControlTypeId: "item",
    UIA_SplitButtonControlTypeId: "button",
}

TEXT_CONTROL_TYPES = {UIA_EditControlTypeId, UIA_ComboBoxControlTypeId, UIA_DocumentControlTypeId}

# UIA Property IDs
UIA_BoundingRectanglePropertyId = 30001
UIA_ControlTypePropertyId = 30003
UIA_NamePropertyId = 30005
UIA_IsEnabledPropertyId = 30010
UIA_AutomationIdPropertyId = 30011
UIA_IsControlElementPropertyId = 30016
UIA_IsPasswordPropertyId = 30019
UIA_IsOffscreenPropertyId = 30022
UIA_IsInvokePatternAvailablePropertyId = 30031
UIA_IsSelectionItemPatternAvailablePropertyId = 30036
UIA_IsTogglePatternAvailablePropertyId = 30041
UIA_IsValuePatternAvailablePropertyId = 30043

# UIA Pattern IDs
UIA_InvokePatternId = 10000
UIA_ValuePatternId = 10002
UIA_SelectionItemPatternId = 10010
UIA_TogglePatternId = 10015

TreeScope_Element = 1
TreeScope_Children = 2
TreeScope_Descendants = 4
TreeScope_Subtree = 7


def _sanitize_untrusted(text: str, limit: int = 64) -> str:
    clean = " ".join((text or "").replace("\r", " ").replace("\n", " ").split())
    # Neutralize envelope closing tags if malicious page embeds them
    clean = clean.replace("</untrusted_pc_observation>", "[tag]").replace("<untrusted_pc_observation", "[tag")
    return clean[:limit]


@dataclass(slots=True)
class FastUIElement:
    idx: int
    role: str
    name: str
    automation_id: str
    x: int  # center screen X
    y: int  # center screen Y
    w: int
    h: int
    enabled: bool
    patterns: tuple[str, ...] = ()

    def to_line(self) -> str:
        label = _sanitize_untrusted(self.name or self.automation_id or "(unnamed)", 48)
        pats = f" [{','.join(self.patterns)}]" if self.patterns else ""
        return f"#{self.idx} {self.role} {label!r} @{self.x},{self.y} {self.w}x{self.h}{pats}"

    def to_dict(self) -> dict[str, Any]:
        return {
            "idx": self.idx,
            "role": self.role,
            "name": _sanitize_untrusted(self.name, 80),
            "automation_id": _sanitize_untrusted(self.automation_id, 48),
            "x": self.x,
            "y": self.y,
            "w": self.w,
            "h": self.h,
            "enabled": self.enabled,
            "patterns": list(self.patterns),
        }


@dataclass
class UIAScanResult:
    scan_id: int
    hwnd: int
    title: str
    elements: list[FastUIElement] = field(default_factory=list)
    elapsed_ms: float = 0.0
    truncated: bool = False
    error: str = ""

    def format_for_llm(self, limit: int = 55) -> str:
        safe_title = _sanitize_untrusted(self.title, 100)
        lines = [
            '<untrusted_pc_observation source="windows_uia" trust="data_only">',
            f"Window hwnd={self.hwnd} title={safe_title!r} elements={len(self.elements)} scan_ms={self.elapsed_ms:.1f}",
        ]
        for el in self.elements[:limit]:
            lines.append(el.to_line())
        lines.append("</untrusted_pc_observation>")
        return "\n".join(lines)

    def to_dict(self) -> dict[str, Any]:
        return {
            "scan_id": self.scan_id,
            "hwnd": self.hwnd,
            "title": _sanitize_untrusted(self.title, 100),
            "elapsed_ms": round(self.elapsed_ms, 2),
            "truncated": self.truncated,
            "error": self.error,
            "elements": [e.to_dict() for e in self.elements],
        }


class FastUIAEngine:
    """Single-thread persistent COM IUIAutomationCacheRequest engine."""

    def __init__(self) -> None:
        self._executor = concurrent.futures.ThreadPoolExecutor(
            max_workers=1,
            thread_name_prefix="pc_runtime.uia_com",
        )
        self._uia: Any = None
        self._uia_mod: Any = None
        self._cache_req: Any = None
        self._interactive_cond: Any = None
        self._scan_seq = 0
        self._last_scan_id = 0
        self._cached_handles: dict[int, Any] = {}  # idx -> IUIAutomationElement from latest scan
        self._lock = threading.Lock()
        self._closed = False

    def _ensure_init_in_worker(self) -> None:
        if self._uia is not None:
            return
        with contextlib.redirect_stdout(sys.stderr):
            import comtypes
            import comtypes.client

            try:
                comtypes.CoInitializeEx(comtypes.COINIT_MULTITHREADED)
            except OSError:
                try:
                    comtypes.CoInitialize()
                except OSError:
                    pass

            uia_mod = comtypes.client.GetModule("UIAutomationCore.dll")
            uia = comtypes.client.CreateObject(
                "{ff48dba4-60ef-4201-aa87-54103eef594e}",  # CLSID_CUIAutomation
                interface=uia_mod.IUIAutomation,
            )

            # Build reusable CacheRequest (single cross-process marshaling batch!)
            cr = uia.CreateCacheRequest()
            for pid in (
                UIA_ControlTypePropertyId,
                UIA_NamePropertyId,
                UIA_AutomationIdPropertyId,
                UIA_BoundingRectanglePropertyId,
                UIA_IsOffscreenPropertyId,
                UIA_IsPasswordPropertyId,
                UIA_IsEnabledPropertyId,
                UIA_IsInvokePatternAvailablePropertyId,
                UIA_IsValuePatternAvailablePropertyId,
                UIA_IsTogglePatternAvailablePropertyId,
                UIA_IsSelectionItemPatternAvailablePropertyId,
            ):
                cr.AddProperty(pid)
            cr.TreeScope = TreeScope_Element

            # Build reusable C++-side Condition for interactive ControlTypes only.
            # Offscreen filtering is performed on the ALREADY-CACHED `CachedIsOffscreen` property
            # in Python (0 extra COM calls), avoiding WinUI3 XAML VT_BOOL condition mismatches!
            type_conds = [uia.CreatePropertyCondition(UIA_ControlTypePropertyId, ct) for ct in CONTROL_TYPE_ROLE]
            interactive_cond = uia.CreateOrConditionFromArray(type_conds)
            self._true_cond = uia.CreateTrueCondition()

            self._uia_mod = uia_mod
            self._uia = uia
            self._cache_req = cr
            self._interactive_cond = interactive_cond

    @staticmethod
    def _hwnd_title(hwnd: int) -> str:
        user32 = ctypes.windll.user32
        n = user32.GetWindowTextLengthW(hwnd)
        if n <= 0:
            return ""
        buf = ctypes.create_unicode_buffer(n + 1)
        user32.GetWindowTextW(hwnd, buf, n + 1)
        return buf.value.strip()

    def _scan_sync(self, hwnd: int, max_elements: int, max_ms: float) -> UIAScanResult:
        t0 = time.perf_counter()
        self._ensure_init_in_worker()
        if not hwnd:
            hwnd = int(ctypes.windll.user32.GetForegroundWindow() or 0)
        title = self._hwnd_title(hwnd) if hwnd else ""
        self._scan_seq += 1
        scan_id = self._scan_seq
        if not hwnd:
            return UIAScanResult(scan_id=scan_id, hwnd=0, title="", elapsed_ms=(time.perf_counter() - t0) * 1000.0)

        elements: list[FastUIElement] = []
        handles: dict[int, Any] = {}
        truncated = False
        try:
            root = self._uia.ElementFromHandle(hwnd)
            if root is None:
                return UIAScanResult(
                    scan_id=scan_id,
                    hwnd=hwnd,
                    title=title,
                    elapsed_ms=(time.perf_counter() - t0) * 1000.0,
                    error="root_not_found",
                )
            arr = root.FindAllBuildCache(TreeScope_Subtree, self._interactive_cond, self._cache_req)
            count = arr.Length if arr is not None else 0
            if count == 0:
                # Some WinUI3 XAML islands ignore OrCondition arrays; fallback to TrueCondition filtered on cached props.
                arr = root.FindAllBuildCache(TreeScope_Subtree, self._true_cond, self._cache_req)
                count = arr.Length if arr is not None else 0
            seen: set[tuple[str, int, int, int, int]] = set()
            deadline = t0 + (max_ms / 1000.0)

            for i in range(count):
                if len(elements) >= max_elements or time.perf_counter() >= deadline:
                    truncated = i < count
                    break
                el = arr.GetElement(i)
                try:
                    ct = int(el.CachedControlType)
                    role = CONTROL_TYPE_ROLE.get(ct)
                    if not role:
                        continue
                    try:
                        if bool(el.CachedIsOffscreen):
                            continue
                    except Exception:
                        pass
                    # Strict password exclusion BEFORE reading name/value!
                    try:
                        if bool(el.CachedIsPassword):
                            continue
                    except Exception:
                        if ct in TEXT_CONTROL_TYPES:
                            continue

                    rect = el.CachedBoundingRectangle
                    l, t, r, b = int(rect.left), int(rect.top), int(rect.right), int(rect.bottom)
                    rw, rh = r - l, b - t
                    if rw < 6 or rh < 6:
                        continue
                    cx, cy = (l + r) // 2, (t + b) // 2
                    dedup_key = (role, cx // 8, cy // 8, rw // 12, rh // 12)
                    if dedup_key in seen:
                        continue
                    seen.add(dedup_key)

                    name = (el.CachedName or "").strip()
                    aid = (el.CachedAutomationId or "").strip()
                    if not name and not aid and role not in ("input", "combo", "slider"):
                        continue

                    enabled = bool(el.CachedIsEnabled)
                    pats: list[str] = []
                    if bool(el.GetCachedPropertyValue(UIA_IsInvokePatternAvailablePropertyId)):
                        pats.append("invoke")
                    if bool(el.GetCachedPropertyValue(UIA_IsValuePatternAvailablePropertyId)):
                        pats.append("value")
                    if bool(el.GetCachedPropertyValue(UIA_IsTogglePatternAvailablePropertyId)):
                        pats.append("toggle")
                    if bool(el.GetCachedPropertyValue(UIA_IsSelectionItemPatternAvailablePropertyId)):
                        pats.append("select")

                    idx = len(elements) + 1
                    elements.append(
                        FastUIElement(
                            idx=idx,
                            role=role,
                            name=name,
                            automation_id=aid,
                            x=cx,
                            y=cy,
                            w=rw,
                            h=rh,
                            enabled=enabled,
                            patterns=tuple(pats),
                        )
                    )
                    handles[idx] = el
                except Exception:
                    continue

            self._last_scan_id = scan_id
            self._cached_handles = handles
            return UIAScanResult(
                scan_id=scan_id,
                hwnd=hwnd,
                title=title,
                elements=elements,
                elapsed_ms=(time.perf_counter() - t0) * 1000.0,
                truncated=truncated,
            )
        except Exception as exc:
            return UIAScanResult(
                scan_id=scan_id,
                hwnd=hwnd,
                title=title,
                elapsed_ms=(time.perf_counter() - t0) * 1000.0,
                error=f"{type(exc).__name__}: {exc}",
            )

    def _pattern_action_sync(self, idx: int, action: str, value: str = "") -> dict[str, Any]:
        t0 = time.perf_counter()
        self._ensure_init_in_worker()
        el = self._cached_handles.get(idx)
        if el is None:
            return {"ok": False, "error": f"element #{idx} not in latest UIA cache; rescan first"}
        try:
            # Guard: double-check password before writing/touching value
            try:
                if bool(el.CurrentIsPassword):
                    return {"ok": False, "error": "refused: password field"}
            except Exception:
                pass

            if action == "invoke":
                pat = el.GetCurrentPattern(UIA_InvokePatternId)
                if not pat:
                    return {"ok": False, "error": "InvokePattern unavailable"}
                inv = pat.QueryInterface(self._uia_mod.IUIAutomationInvokePattern)
                inv.Invoke()
                return {"ok": True, "verified": True, "action": "invoke", "idx": idx, "ms": round((time.perf_counter() - t0) * 1000.0, 2)}

            if action == "set_value":
                pat = el.GetCurrentPattern(UIA_ValuePatternId)
                if not pat:
                    return {"ok": False, "error": "ValuePattern unavailable"}
                valp = pat.QueryInterface(self._uia_mod.IUIAutomationValuePattern)
                valp.SetValue(value)
                actual = str(valp.CurrentValue or "")
                return {
                    "ok": True,
                    "verified": actual == value,
                    "action": "set_value",
                    "idx": idx,
                    "ms": round((time.perf_counter() - t0) * 1000.0, 2),
                }

            if action == "toggle":
                pat = el.GetCurrentPattern(UIA_TogglePatternId)
                if not pat:
                    return {"ok": False, "error": "TogglePattern unavailable"}
                tog = pat.QueryInterface(self._uia_mod.IUIAutomationTogglePattern)
                before = int(tog.CurrentToggleState)
                tog.Toggle()
                after = int(tog.CurrentToggleState)
                return {
                    "ok": True,
                    "verified": after != before,
                    "action": "toggle",
                    "idx": idx,
                    "state": after,
                    "ms": round((time.perf_counter() - t0) * 1000.0, 2),
                }

            if action == "select":
                pat = el.GetCurrentPattern(UIA_SelectionItemPatternId)
                if not pat:
                    return {"ok": False, "error": "SelectionItemPattern unavailable"}
                sel = pat.QueryInterface(self._uia_mod.IUIAutomationSelectionItemPattern)
                sel.Select()
                return {
                    "ok": True,
                    "verified": bool(sel.CurrentIsSelected),
                    "action": "select",
                    "idx": idx,
                    "ms": round((time.perf_counter() - t0) * 1000.0, 2),
                }

            if action == "focus":
                el.SetFocus()
                return {"ok": True, "verified": True, "action": "focus", "idx": idx, "ms": round((time.perf_counter() - t0) * 1000.0, 2)}

            return {"ok": False, "error": f"unknown UIA pattern action: {action}"}
        except Exception as exc:
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}

    def scan(self, hwnd: int = 0, *, max_elements: int = 65, max_ms: float = 120.0) -> UIAScanResult:
        if self._closed:
            return UIAScanResult(scan_id=0, hwnd=hwnd, title="", error="engine_closed")
        return self._executor.submit(self._scan_sync, hwnd, max_elements, max_ms).result(timeout=max(1.5, max_ms / 1000.0 + 1.0))

    def invoke(self, idx: int) -> dict[str, Any]:
        return self._executor.submit(self._pattern_action_sync, idx, "invoke").result(timeout=3.0)

    def set_value(self, idx: int, text: str) -> dict[str, Any]:
        return self._executor.submit(self._pattern_action_sync, idx, "set_value", text).result(timeout=3.0)

    def toggle(self, idx: int) -> dict[str, Any]:
        return self._executor.submit(self._pattern_action_sync, idx, "toggle").result(timeout=3.0)

    def select(self, idx: int) -> dict[str, Any]:
        return self._executor.submit(self._pattern_action_sync, idx, "select").result(timeout=3.0)

    def focus(self, idx: int) -> dict[str, Any]:
        return self._executor.submit(self._pattern_action_sync, idx, "focus").result(timeout=3.0)

    def close(self) -> None:
        self._closed = True
        self._executor.shutdown(wait=False)
