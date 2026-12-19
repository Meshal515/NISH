"""Fallback-only DXGI GPU Screen Capture (dxcam) with Last-Frame Cache, ROI & Frame Differencing.

NEVER used on every command — strictly a fallback when Windows UIA and Chrome CDP
cannot see rendered content (e.g., Blender 3D viewport, games, custom OpenGL/Canvas).
- Uses Windows Desktop Duplication API via dxcam on RTX 4060.
- Caches the latest full DXGI GPU frame so when Desktop Duplication returns `None`
  (proving 0 pixels changed on the GPU since last grab), ROI crops return in <3ms
  with ZERO GDI fallback and ZERO wasted sleep!
"""

from __future__ import annotations

import base64
import io
import threading
import time
from typing import Any

import numpy as np
from PIL import Image


class FastVisionFallback:
    """Lazy DXGI Desktop Duplication capture with last-frame cache, ROI, and diff detection."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._cam: Any = None
        self._last_full_frame: np.ndarray | None = None
        self._last_thumb: np.ndarray | None = None
        self._last_capture_ms: float = 0.0
        self.captures_total: int = 0
        self.skipped_unchanged: int = 0

    def _ensure_cam(self) -> Any:
        if self._cam is None:
            import dxcam

            self._cam = dxcam.create(output_color="RGB")
        return self._cam

    def capture_jpeg(
        self,
        *,
        region: tuple[int, int, int, int] | None = None,
        max_width: int = 1280,
        quality: int = 72,
        skip_if_unchanged: bool = False,
        diff_threshold: float = 1.2,
    ) -> dict[str, Any]:
        """Capture screen or ROI via DXGI. Returns base64 JPEG + metadata."""
        t0 = time.perf_counter()
        with self._lock:
            full_frame: np.ndarray | None = None
            backend = "dxcam"
            dxgi_unchanged = False
            try:
                cam = self._ensure_cam()
                full_frame = cam.grab()
                if full_frame is not None:
                    self._last_full_frame = full_frame
                elif self._last_full_frame is not None:
                    # DXGI returns None when the desktop compositor presented zero changed frames!
                    full_frame = self._last_full_frame
                    backend = "dxcam_cached_unchanged"
                    dxgi_unchanged = True
            except Exception:
                full_frame = None

            if full_frame is None:
                from PIL import ImageGrab

                backend = "imagegrab_bootstrap"
                img = ImageGrab.grab(all_screens=False).convert("RGB")
                full_frame = np.asarray(img)
                self._last_full_frame = full_frame

            if skip_if_unchanged and dxgi_unchanged:
                self.skipped_unchanged += 1
                return {
                    "ok": True,
                    "unchanged": True,
                    "diff_score": 0.0,
                    "backend": backend,
                    "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
                }

            fh, fw = full_frame.shape[:2]
            if region is not None:
                l, t, r, b = region
                l = max(0, min(fw - 1, int(l)))
                t = max(0, min(fh - 1, int(t)))
                r = max(l + 1, min(fw, int(r)))
                b = max(t + 1, min(fh, int(b)))
                frame = full_frame[t:b, l:r]
            else:
                frame = full_frame

            h, w = frame.shape[:2]
            thumb = frame[:: max(1, h // 36), :: max(1, w // 64), :].astype(np.float32)
            changed = not dxgi_unchanged
            diff_score = 0.0 if dxgi_unchanged else 99.0
            if not dxgi_unchanged and self._last_thumb is not None and self._last_thumb.shape == thumb.shape:
                diff_score = float(np.mean(np.abs(thumb - self._last_thumb)))
                changed = diff_score >= diff_threshold
            self._last_thumb = thumb

            if skip_if_unchanged and not changed:
                self.skipped_unchanged += 1
                return {
                    "ok": True,
                    "unchanged": True,
                    "diff_score": round(diff_score, 3),
                    "backend": backend,
                    "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 2),
                }

            pil_img = Image.fromarray(frame)
            if w > max_width:
                scale = max_width / float(w)
                pil_img = pil_img.resize((max_width, max(1, int(h * scale))), Image.Resampling.BILINEAR)
            buf = io.BytesIO()
            pil_img.save(buf, format="JPEG", quality=quality, optimize=False)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            elapsed = (time.perf_counter() - t0) * 1000.0
            self._last_capture_ms = elapsed
            self.captures_total += 1
            return {
                "ok": True,
                "unchanged": not changed,
                "diff_score": round(diff_score, 3),
                "backend": backend,
                "orig_size": [w, h],
                "out_size": [pil_img.width, pil_img.height],
                "bytes": len(buf.getvalue()),
                "jpeg_b64": b64,
                "elapsed_ms": round(elapsed, 2),
            }

    def close(self) -> None:
        with self._lock:
            self._last_full_frame = None
            if self._cam is not None:
                try:
                    del self._cam
                except Exception:
                    pass
                self._cam = None
