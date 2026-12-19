"""The on-screen writing: what reaches the user's eyes, through the real process and pipes."""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
pytest.importorskip("PyQt6")

from pc_runtime.cloud_bridge import ParallelCloudBridge  # noqa: E402
from pc_runtime.dialogue_manager import DialogueManager  # noqa: E402
from pc_runtime.event_bus import EventPriority, PriorityEventBus  # noqa: E402
from pc_runtime.quiet_spot import quiet_spot  # noqa: E402
from pc_runtime.world_state import WorldState  # noqa: E402


def _show(tmp_path: Path, *commands: dict) -> list[dict]:
    """Send commands to the real interface process offscreen; a snapshot follows each one."""
    lines = []
    for i, cmd in enumerate(commands):
        lines += [cmd, {"cmd": "snapshot", "path": str(tmp_path / f"{i}.png")}]
    lines.append({"cmd": "quit"})
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONUTF8", "PYTHONIOENCODING")}
    env |= {"QT_QPA_PLATFORM": "offscreen", "QT_QPA_FONTDIR": "C:/Windows/Fonts", "LOCALAPPDATA": str(tmp_path)}
    out = subprocess.run(
        [sys.executable, "-m", "pc_runtime.nish_pill"],
        input="".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines).encode("utf-8"),
        stdout=subprocess.PIPE,
        cwd=ROOT,
        env=env,
        timeout=60,
        check=True,
    ).stdout.decode("utf-8")
    return [json.loads(x) for x in out.splitlines()]


def test_arabic_survives_both_pipes(tmp_path: Path) -> None:
    text = "افتح YouTube ثم ارجع لي"
    [event] = _show(tmp_path, {"cmd": "status", "state": "reply", "label": text})
    assert event["text"] == text


def test_stays_small_and_on_screen_and_shrinks_back(tmp_path: Path) -> None:
    long, act, corner = _show(
        tmp_path,
        {"cmd": "stream", "turn": "a", "text": "سطر طويل من رد النموذج. " * 200},
        {"cmd": "status", "state": "browsing", "label": "أفتح YouTube", "turn": "b"},
        {"cmd": "status", "state": "reply", "label": "هنا", "turn": "c", "at": [3, 3]},
    )
    assert long["dock"][2:] == [84, 84]  # the circle and the room for its waves
    assert long["bubble"][2] <= 400 and long["bubble"][3] <= 250
    assert act["bubble"][3] < 50
    assert corner["bubble"][0] >= 0 and corner["bubble"][1] >= 0


def test_finished_turn_does_not_hide_one_still_running(tmp_path: Path) -> None:
    first, *_, last = _show(
        tmp_path,
        {"cmd": "stream", "turn": "slow", "text": "أفكر في الأول"},
        {"cmd": "turn", "turn": "quick"},
        {"cmd": "status", "state": "reply", "label": "أسمعك", "turn": "quick"},
        {"cmd": "stream", "turn": "slow", "text": "أفكر في الأول أكثر"},
    )
    assert first["text"] == "أفكر في الأول"
    assert last["text"] == "أسمعك"  # held long enough to read


def test_spoken_words_grow_settle_and_are_replaced_by_the_corrected_sentence(tmp_path: Path) -> None:
    first, more, settling, final, *_ = _show(
        tmp_path,
        {"cmd": "heard", "state": "speaking", "text": "افتح يوت"},
        {"cmd": "heard", "state": "speaking", "text": "افتح يوتيوب وشغل", "settled": "افتح يوتيوب"},
        {"cmd": "heard", "state": "settling"},
        {"cmd": "heard", "state": "final", "text": "افتح YouTube وشغّل"},
    )
    assert [e["heard"] for e in (first, more, settling, final)] == [
        "افتح يوت",
        "افتح يوتيوب وشغل",
        "افتح يوتيوب وشغل",
        "افتح YouTube وشغّل",
    ]
    assert all(e["bubble"] is None for e in (first, more, settling, final))  # never shown as a reply


def test_reply_goes_to_empty_space_and_gives_up_when_there_is_none() -> None:
    rng = np.random.default_rng(1)
    noisy = rng.integers(0, 255, (900, 1600), dtype=np.uint8)
    assert quiet_spot(Image.fromarray(noisy), (400, 250), [], (100, 100)) is None
    noisy[300:700, 900:1500] = 30
    x, y = quiet_spot(Image.fromarray(noisy), (400, 250), [], (100, 100))
    assert 900 <= x <= 1100 and 300 <= y <= 450
    plain = Image.new("L", (1600, 900), 30)
    x, y = quiet_spot(plain, (400, 250), [(600, 0, 400, 300)], (800, 100))
    assert x + 400 <= 600 or x >= 1000 or y >= 300  # next to the mouse but not over what must stay visible


class _Overlay:
    def __init__(self) -> None:
        self.calls: list[tuple] = []

    def __getattr__(self, name: str):
        return lambda *args: self.calls.append((name, *args))


class _Cloud(ParallelCloudBridge):
    def launch_background(self, prompt, **kwargs):
        self.prompt, self.request_id = prompt, kwargs["request_id"]


class _Executor:
    async def execute_plan(self, steps, **_kwargs):
        return {"ok": True, "verified": True, "results": []}


QUESTION = "اشرح لي نظرية الأوتار الفائقة بالتفصيل الممل"


def _ask(auto_cloud: bool, **kwargs) -> tuple[DialogueManager, _Overlay, _Cloud]:
    bus, overlay = PriorityEventBus(), _Overlay()
    cloud = _Cloud(bus=bus)
    dm = DialogueManager(
        bus=bus, world=WorldState(), executor=_Executor(), cloud=cloud, overlay=overlay, auto_cloud=auto_cloud
    )
    asyncio.run(dm.handle_utterance(QUESTION, source="pill_text", **kwargs))
    return dm, overlay, cloud


def test_cloud_reply_streams_under_its_question_and_question_is_never_the_reply() -> None:
    _dm, overlay, cloud = _ask(True, attachment={"path": "C:/shot.png"})
    assert "C:/shot.png" in cloud.prompt
    cloud.on_update(cloud.request_id, "text", "أول الرد")
    cloud.on_update(cloud.request_id, "done", "الرد كامل")
    cloud.on_update(cloud.request_id, "error", "ValueError: internal detail")
    turn = overlay.calls[0][1]
    assert overlay.calls[0][0] == "begin_turn"
    assert ("stream", "أول الرد", turn) in overlay.calls
    assert ("set_status", "reply", "الرد كامل", turn) in overlay.calls
    assert "ValueError" not in overlay.calls[-1][2]
    assert [c for c in overlay.calls if QUESTION[:20] in str(c)] == [("heard", "final", QUESTION)]


def test_says_so_when_no_model_is_connected() -> None:
    _dm, overlay, _cloud = _ask(False)
    assert overlay.calls[-1][:2] == ("set_status", "error")


def test_late_guess_never_undoes_the_final_words() -> None:
    async def run() -> list[tuple]:
        bus, overlay = PriorityEventBus(), _Overlay()
        dm = DialogueManager(bus=bus, world=WorldState(), executor=_Executor(), cloud=_Cloud(bus=bus), overlay=overlay)
        dm.attach_to_bus()
        await bus.start()
        for kind, payload in (
            ("asr.partial", {"text": "ضجيج"}),
            ("vad.start", {}),
            ("asr.partial", {"text": "تسمعني", "committed": ""}),
            ("vad.end", {}),
            ("asr.partial", {"text": "تسمع"}),
            ("asr.final", {"text": "تسمعني؟"}),
        ):
            bus.publish(kind, payload, priority=EventPriority.SIDE_QUERY)
            await asyncio.sleep(0.05)
        dm.detach_from_bus()
        await bus.stop()
        return [c[:3] for c in overlay.calls if c[0] == "heard"]

    started, speaking, settling, final = asyncio.run(run())
    assert started == ("heard", "speaking")  # waves start with the voice, before any word is known
    assert speaking == ("heard", "speaking", "تسمعني")
    assert settling == ("heard", "settling")
    assert final[1] == "final" and "تسمعني" in final[2]


EDGES = """
import json, sys
from pc_runtime import pill_ui as u
from PyQt6.QtCore import QPoint, QRect
app = u.QApplication([])
p = u.Pill()
area = u.QGuiApplication.primaryScreen().availableGeometry()
long = "افتح مشروع Unreal_Engine_Lighting وشوف ليش الإضاءة تطلع سوداء ثم عدّل الملف واكتب لي الحل كامل " * 2
bad, checked = [], 0
def fits(label, text, name):
    if label.isVisible() and (label.heightForWidth(label.width()) > label.height() or
        max(label.fontMetrics().horizontalAdvance(w) for w in text.split()) > label.width()):
        bad.append((name, "cut"))
for model in ("claude-opus-5-5", "gpt-6.3-astra-extended-preview"):
    p.apply({"cmd": "model", "model": model})
    for fx in (0, .5, 1):
        for fy in (0, .5, 1):
            for size in ("circle", "big", "open"):
                for kind in ("speaking", "editing", "reply", "rest"):
                    p._clear()
                    p.spot = QPoint(area.center())
                    p._drag(QPoint(int((fx - .5) * 9999), int((fy - .5) * 9999)))
                    p.set_big(size != "circle"); p.set_open(size == "open")
                    p.dock.input.setPlainText(long if size == "open" else "")
                    circle = p.dock.shape()[0] if size == "circle" else None
                    if kind != "rest":
                        p.apply({"cmd": "heard", "state": "speaking", "text": long})
                    if kind == "editing":
                        p.apply({"cmd": "status", "state": "editing", "label": long[:110], "turn": "1"})
                    if kind == "reply":
                        p.apply({"cmd": "stream", "turn": "1", "text": long * 4})
                    app.processEvents()
                    at = (model, fx, fy, size, kind); checked += 1
                    d, b = (QRect(w.pos(), w.size()) for w in (p.dock, p.bubble))
                    if not area.contains(d): bad.append((at, "dock off screen"))
                    if p.bubble.isVisible():
                        if not area.contains(b): bad.append((at, "bubble off screen"))
                        if d.intersects(b): bad.append((at, "bubble over dock"))
                    if circle and abs(circle.y() - p.dock.shape()[0].y()) > 1: bad.append((at, "circle moved"))
                    for label, text in ((p.dock.words, p.dock.plain), (p.dock.heard, p.dock.plain),
                                        (p.bubble.note, p.bubble.note.text()), (p.dock.name, p.dock.name.text()),
                                        (p.dock.mode, p.dock.mode.text())):
                        fits(label, text, (at, text[:12]))
                    if p.dock.name.isVisible() and (p.dock.name.width() < p.dock.name.sizeHint().width() or
                                                    p.dock.mode.width() < p.dock.mode.sizeHint().width()):
                        bad.append((at, "header squeezed"))
print(json.dumps([checked, [str(x) for x in bad[:8]], len(bad)]))
"""


@pytest.mark.parametrize("scale", ["1", "1.25", "1.5"])
def test_nothing_is_cut_or_leaves_the_screen_at_any_edge(tmp_path: Path, scale: str) -> None:
    config = tmp_path / "screen.json"
    size = {"width": 1920, "height": 1080, "logicalDpi": 96, "logicalBaseDpi": 96, "dpr": 1}
    config.write_text(json.dumps({"screens": [{"name": "s", "x": 0, "y": 0, **size}]}), encoding="utf-8")
    env = os.environ | {
        "QT_QPA_PLATFORM": "offscreen:configfile=screen.json",
        "QT_QPA_FONTDIR": "C:/Windows/Fonts",
        "QT_SCALE_FACTOR": scale,
        "LOCALAPPDATA": str(tmp_path),
        "PYTHONPATH": str(ROOT),
        "PYTHONUTF8": "1",
    }
    out = subprocess.run(
        [sys.executable, "-c", EDGES], stdout=subprocess.PIPE, cwd=tmp_path, env=env, timeout=120, check=True
    ).stdout
    checked, bad, count = json.loads(out)
    assert checked == 216
    assert count == 0, bad
