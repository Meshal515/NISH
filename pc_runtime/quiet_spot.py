"""Where a floating reply covers the least: an empty part of the screen, near the work."""

from __future__ import annotations

import numpy as np
from PIL import Image

CELL = 8  # screen pixels per measured cell
STEP = 3  # cells between candidate positions
# Mean contrast inside a cell (0-255). Plain backgrounds sit near 0, text above 8.
BUSY = 3.0

Rect = tuple[float, float, float, float]  # x, y, width, height


def quiet_spot(
    screen: Image.Image, size: tuple[int, int], avoid: list[Rect], near: tuple[float, float], margin: int = 12
) -> tuple[int, int] | None:
    """Top-left corner for a box of `size`, or None when everywhere is busy.

    `avoid` holds places that must stay visible (the capsule, the mouse, the text being typed).
    Among equally empty places the one closest to `near` wins.
    """
    cols, rows = screen.width // CELL, screen.height // CELL
    need_w, need_h = -(-size[0] // CELL), -(-size[1] // CELL)
    pad = -(-margin // CELL)
    if cols < need_w + 2 * pad or rows < need_h + 2 * pad:
        return None
    gray = np.asarray(screen.convert("L"), dtype=np.float32)[: rows * CELL, : cols * CELL]
    blocks = gray.reshape(rows, CELL, cols, CELL)
    # Contrast inside each cell finds thin text that averaging the cell would hide.
    detail = blocks.std(axis=(1, 3))
    total = np.pad(detail.cumsum(0).cumsum(1), ((1, 0), (1, 0)))

    ys = np.arange(pad, rows - need_h - pad + 1, STEP)
    xs = np.arange(pad, cols - need_w - pad + 1, STEP)
    y, x = np.meshgrid(ys, xs, indexing="ij")
    busy = (total[y + need_h, x + need_w] - total[y, x + need_w] - total[y + need_h, x] + total[y, x]) / (
        need_w * need_h
    )
    left, top = x * CELL, y * CELL
    for ax, ay, aw, ah in avoid:
        busy = np.where(
            (left < ax + aw) & (left + size[0] > ax) & (top < ay + ah) & (top + size[1] > ay), np.inf, busy
        )
    if not np.isfinite(busy).any() or busy.min() > BUSY:
        return None
    distance = np.hypot(left + size[0] / 2 - near[0], top + size[1] / 2 - near[1]) / max(screen.size)
    best = np.unravel_index(np.argmin(busy + 2.0 * distance), busy.shape)
    return int(left[best]), int(top[best])
