"""Comprehensive Phase-1 Regression, Concurrency, Interruption, AEC, and Integration Tests."""

from __future__ import annotations

import asyncio
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from pc_runtime.audio_aec import AdaptiveEchoCanceller
from pc_runtime.context_corrector import ContextCorrector
from pc_runtime.dialogue_manager import DialogueManager
from pc_runtime.event_bus import (
    CancellationToken,
    EpochController,
    EventPriority,
    PriorityEventBus,
    TaskCancelledError,
)
from pc_runtime.world_state import AppCatalog, AppEntry, WorldState


# ---------------------------------------------------------------------------
# 1. EventBus Concurrency, Head-of-Line Fix, Overflow, Error Isolation & Epochs
# ---------------------------------------------------------------------------

def test_event_bus_no_head_of_line_blocking_for_side_query_and_interrupt() -> None:
    """Prove a slow concurrent=False ACTION handler NEVER blocks SIDE_QUERY / MEDIA_INTERRUPT / TASK_CANCEL."""
    async def _run() -> None:
        bus = PriorityEventBus()
        slow_started = asyncio.Event()
        slow_done = asyncio.Event()
        side_ms: list[float] = []
        interrupt_ms: list[float] = []
        cancel_ms: list[float] = []

        async def slow_serial_action(ev):
            slow_started.set()
            await asyncio.sleep(0.8)
            slow_done.set()

        t_sent: dict[str, float] = {}

        async def on_side(ev):
            side_ms.append((time.perf_counter() - t_sent["side"]) * 1000.0)

        async def on_interrupt(ev):
            interrupt_ms.append((time.perf_counter() - t_sent["interrupt"]) * 1000.0)

        async def on_cancel(ev):
            cancel_ms.append((time.perf_counter() - t_sent["cancel"]) * 1000.0)

        # Register slow NON-concurrent handler on ACTION!
        bus.subscribe("task.slow", slow_serial_action, concurrent=False)
        # Also register slow NON-concurrent wildcard handler — even THAT must NOT block express lanes!
        bus.subscribe("side.query", on_side, concurrent=False)
        bus.subscribe("media.stop", on_interrupt, concurrent=False)
        bus.subscribe("task.cancel", on_cancel, concurrent=False)

        await bus.start()
        try:
            bus.publish("task.slow", {}, priority=EventPriority.ACTION)
            await asyncio.wait_for(slow_started.wait(), timeout=1.0)
            assert not slow_done.is_set()

            # Fire SIDE_QUERY, MEDIA_INTERRUPT, TASK_CANCEL while slow handler is mid-sleep!
            t_sent["side"] = time.perf_counter()
            bus.publish("side.query", {}, priority=EventPriority.SIDE_QUERY)
            t_sent["interrupt"] = time.perf_counter()
            bus.publish("media.stop", {}, priority=EventPriority.MEDIA_INTERRUPT)
            t_sent["cancel"] = time.perf_counter()
            bus.publish("task.cancel", {}, priority=EventPriority.TASK_CANCEL)

            # Wait up to 150ms — ALL THREE must finish well before the 800ms slow task!
            deadline = time.perf_counter() + 0.15
            while time.perf_counter() < deadline and not (side_ms and interrupt_ms and cancel_ms):
                await asyncio.sleep(0.002)

            assert side_ms and side_ms[0] < 30.0, f"SIDE_QUERY blocked: {side_ms}"
            assert interrupt_ms and interrupt_ms[0] < 30.0, f"MEDIA_INTERRUPT blocked: {interrupt_ms}"
            assert cancel_ms and cancel_ms[0] < 30.0, f"TASK_CANCEL blocked: {cancel_ms}"
            assert not slow_done.is_set(), "Express events waited for slow task!"
        finally:
            await bus.stop()

    asyncio.run(_run())


def test_event_bus_queue_overflow_preserves_high_priority_and_never_crashes() -> None:
    """When queue overflows, ONLY lowest-priority BACKGROUND items drop; EMERGENCY/INTERRUPT always survive."""
    async def _run() -> None:
        bus = PriorityEventBus(maxsize=6)
        received: list[str] = []

        async def on_any(ev):
            received.append(ev.kind)

        bus.subscribe("*", on_any, concurrent=True)
        # Manually push BEFORE starting dispatch loop so queue actually fills to capacity!
        bus._loop = asyncio.get_running_loop()
        bus._running = True
        bus._has_items = asyncio.Event()

        for i in range(20):
            bus._enqueue_nowait(
                bus.publish(f"bg.{i}", priority=EventPriority.BACKGROUND)
            )
        # Now push critical events onto the ALREADY FULL queue!
        bus._enqueue_nowait(bus.publish("emergency.kill", priority=EventPriority.EMERGENCY))
        bus._enqueue_nowait(bus.publish("media.pause", priority=EventPriority.MEDIA_INTERRUPT))
        bus._enqueue_nowait(bus.publish("task.cancel", priority=EventPriority.TASK_CANCEL))

        # Start dispatcher now
        bus._runner_task = asyncio.create_task(bus._dispatch_loop())
        await asyncio.sleep(0.08)
        await bus.stop()

        assert "emergency.kill" in received, f"EMERGENCY was lost on overflow: {received}"
        assert "media.pause" in received, f"MEDIA_INTERRUPT was lost on overflow: {received}"
        assert "task.cancel" in received, f"TASK_CANCEL was lost on overflow: {received}"
        # Highest priority must dispatch first
        assert received.index("emergency.kill") < received.index("media.pause") < received.index("task.cancel")
        assert bus.stats["dropped_overflow"] > 0 or bus.stats["evicted_low_priority"] > 0

    asyncio.run(_run())


def test_event_bus_handler_error_isolation_and_two_level_epochs() -> None:
    """Handler exceptions never kill the bus; Level-1 cancel drops stale task events while keeping session alive."""
    async def _run() -> None:
        bus = PriorityEventBus()
        good_events: list[str] = []

        async def bad_handler(ev):
            if ev.kind == "explode":
                raise RuntimeError("boom")

        async def good_handler(ev):
            good_events.append(ev.kind)

        bus.subscribe("*", bad_handler, concurrent=True)
        bus.subscribe("*", good_handler, concurrent=True)
        await bus.start()
        try:
            bus.publish("explode", priority=EventPriority.ACTION)
            await asyncio.sleep(0.02)
            assert bus.stats["handler_errors"] == 1

            # Capture old task epoch, then Level-1 cancel
            old_task_epoch = bus.epochs.task_epoch
            old_session_epoch = bus.epochs.session_epoch
            bus.epochs.cancel_active_task("stop_task")
            assert bus.epochs.session_epoch == old_session_epoch  # Call STILL alive!
            assert bus.epochs.task_epoch == old_task_epoch + 1

            # Stale task-scoped event MUST be dropped!
            bus.publish("stale.step", priority=EventPriority.ACTION, task_scoped=True, task_epoch=old_task_epoch)
            # Fresh event in same session MUST pass!
            bus.publish("fresh.step", priority=EventPriority.ACTION, task_scoped=True)
            await asyncio.sleep(0.04)

            assert "stale.step" not in good_events
            assert "fresh.step" in good_events
            assert bus.stats["dropped_stale"] >= 1
        finally:
            await bus.stop()

    asyncio.run(_run())


# ---------------------------------------------------------------------------
# 2. WorldState Freshness & Bilingual AppCatalog Resolution
# ---------------------------------------------------------------------------

def test_world_state_freshness_and_bilingual_catalog() -> None:
    world = WorldState()
    world.start()
    try:
        t0 = time.perf_counter()
        snap = world.snapshot(compact=True)
        read_ms = (time.perf_counter() - t0) * 1000.0
        assert read_ms < 5.0
        assert snap["freshness_ms"] >= 0.0
        assert snap["window_count"] >= 1

        t1 = time.perf_counter()
        world.refresh_foreground_fast()
        fg_ms = (time.perf_counter() - t1) * 1000.0
        assert fg_ms < 25.0

        # Builtins & installed browsers must resolve cleanly in Arabic!
        assert world.catalog.resolve("المفكرة").status == "installed"
        assert world.catalog.resolve("كروم").status == "installed"
        assert world.catalog.resolve("ايدج").status == "installed"
        assert world.catalog.resolve("ملفاتي").status == "installed"
        # Nonexistent app MUST truthfully report not_installed!
        assert world.catalog.resolve("تطبيق_خرافي_غير_موجود_999").status == "not_installed"

        # Context delta returns full first time, then compact delta on second read
        d1 = world.context_delta("test_client")
        assert d1["delta"] is False
        d2 = world.context_delta("test_client")
        assert d2["delta"] is True
        assert "windows" not in d2  # unchanged windows omitted!
    finally:
        world.stop()


# ---------------------------------------------------------------------------
# 3. Real NLMS Acoustic Echo Cancellation (ERLE + Double-Talk Preservation)
# ---------------------------------------------------------------------------

def test_aec_cancels_delayed_room_echo_and_preserves_double_talk() -> None:
    """Simulate realistic 42ms room echo + double-talk barge-in; prove ERLE >= 12dB & DTD passes user speech."""
    rng = np.random.default_rng(42)
    sr = 16_000
    n_blocks = 80  # 2.56 seconds
    blk = 512

    # Realistic band-limited speech-like far-end playback signal
    raw_ref = rng.standard_normal(n_blocks * blk + 2000).astype(np.float32) * 0.25
    # Simple lowpass smoothing to mimic voice spectral envelope
    kernel = np.array([0.15, 0.25, 0.30, 0.20, 0.10], dtype=np.float32)
    ref_sig = np.convolve(raw_ref, kernel, mode="same").astype(np.float32)

    # Multi-tap acoustic room impulse response with 42ms delay (672 samples)
    lag = 672
    rir = np.zeros(32, dtype=np.float32)
    rir[0] = 0.65
    rir[5] = -0.22
    rir[12] = 0.11

    aec = AdaptiveEchoCanceller(filter_taps=256, step_size=0.45)
    erles: list[float] = []
    dt_detected_during_user = 0

    for b in range(n_blocks):
        pos = 1200 + b * blk
        # Reference history available up to `pos + blk`
        ref_hist = ref_sig[max(0, pos + blk - 3200) : pos + blk]

        # Build echo arriving at microphone (delayed by `lag` samples and convolved with RIR)
        src_start = pos - lag - len(rir) + 1
        src_end = pos + blk - lag
        echo = np.convolve(ref_sig[src_start:src_end], rir, mode="valid")[:blk].astype(np.float32)

        # Inject strong near-end user double-talk in blocks 60..70!
        is_user_talking = 60 <= b < 70
        if is_user_talking:
            t_vec = np.arange(blk, dtype=np.float32) / sr
            user_voice = (0.28 * np.sin(2 * np.pi * 240.0 * t_vec) + 0.18 * np.sin(2 * np.pi * 510.0 * t_vec)).astype(np.float32)
            mic = echo + user_voice
        else:
            mic = echo + rng.standard_normal(blk).astype(np.float32) * 0.001

        out, m = aec.process_block(mic, ref_hist)
        if 25 <= b < 58:  # After convergence, echo-only region
            erles.append(m.erle_db)
        if is_user_talking and m.double_talk:
            dt_detected_during_user += 1

    avg_erle = float(np.mean(erles))
    assert avg_erle >= 12.0, f"Expected ERLE >= 12 dB after NLMS convergence, got {avg_erle:.2f} dB"
    assert dt_detected_during_user >= 7, f"Double-talk detector missed user barge-in ({dt_detected_during_user}/10)"


# ---------------------------------------------------------------------------
# 4. ContextCorrector & Adversarial 24-Case Saudi Dialogue Routing Accuracy
# ---------------------------------------------------------------------------

class _StubExecutor:
    """In-memory stub for deterministic unit testing of DialogueManager concurrency."""

    def __init__(self, slow_ops: dict[str, float] | None = None) -> None:
        self.slow_ops = slow_ops or {}
        self.calls: list[dict] = []

    async def execute_plan(self, steps, *, token: CancellationToken, trace_id="", goal="", idempotency_key=""):
        self.calls.append({"goal": goal, "steps": steps, "ts": time.perf_counter()})
        op = steps[0]["op"] if steps else ""
        delay = self.slow_ops.get(op, 0.0)
        if delay > 0:
            end = time.perf_counter() + delay
            while time.perf_counter() < end:
                token.raise_if_cancelled()
                await asyncio.sleep(0.01)
        return {"ok": True, "verified": True, "goal": goal, "results": [{"op": op, "ok": True, "verified": True}]}


def test_dialogue_adversarial_24_saudi_cases_accuracy() -> None:
    """Compare directly against Phase-1 prototype's 33.3% (8/24) on the exact same 24 adversarial Saudi cases."""
    world = WorldState()
    # Populate simulated installed apps matching typical PC so catalog resolution is tested cleanly
    world.catalog.scan_fast()
    for name, key, exe in (
        ("Blender", "blender", r"C:\Program Files\Blender Foundation\Blender\blender.exe"),
        ("Visual Studio Code", "code", r"C:\VSCode\Code.exe"),
        ("Discord", "discord", r"C:\Discord\Discord.exe"),
    ):
        world.catalog._add_entry(AppEntry(name, key, exe_path=exe, source="test"))
    world.catalog._rebuild_indices()

    bus = PriorityEventBus()
    dm = DialogueManager(bus=bus, world=world, executor=_StubExecutor())  # type: ignore[arg-type]

    cases = [
        ("افتح يوتيوب", "open_youtube"),
        ("تسمعني؟", "side_query_hearing"),
        ("وش تسوي الحين؟", "side_query_status"),
        ("شغل فيديو عبدالله ريفيوز", "youtube_play"),
        ("لا، وقف الفيديو", "media_pause"),
        ("لا تفتح قيت هب", "negated_no_action"),
        ("افتح يوتيوب بدون صوت", "open_youtube_muted"),
        ("ارخ صوت الفيديو شوي", "media_volume_down"),
        ("ارفع صوت الفيديو", "media_volume_up"),
        ("فك الكتم عن الصوت", "media_unmute"),
        ("لا مو هذا، افتح الثاني", "modify_task"),
        ("افتح بلندر", "open_app_blender"),
        ("شغل في اس كود", "open_app_code"),
        ("خش ملفاتي", "open_folder_home"),
        ("افتح التنزيلات", "open_folder_downloads"),
        ("اخف الماوس", "cursor_hide"),
        ("طلع الماوس", "cursor_show"),
        ("وقف", "cancel_task_only"),
        ("انهي المكالمة", "end_call"),
        ("افتح ديسكورد", "open_app_discord"),
        ("وش التبويبات المفتوحة في المتصفح؟", "browser_list_tabs"),
        ("قفل التبويب هذا", "browser_close_tab"),
        ("رجعني للصفحة اللي قبل", "browser_back"),
        ("ابي اشرح لك مشكلة في الكود حقي", "escalate_llm"),
    ]
    failures = []
    for text, expected in cases:
        _corr, dec = dm.classify(text)
        if dec.kind != expected:
            failures.append((text, expected, dec.kind))
    assert not failures, f"Misclassified Saudi cases: {failures}"


def test_dialogue_mandatory_concurrent_4_step_scenario_and_screenshot_flow() -> None:
    """Prove the mandatory 4-step scenario runs concurrently with <15ms side-query & media-interrupt."""
    async def _run() -> None:
        world = WorldState()
        world.catalog.scan_fast()
        bus = PriorityEventBus()
        stub = _StubExecutor(slow_ops={"open_url": 0.45, "youtube_play": 0.25})
        dm = DialogueManager(bus=bus, world=world, executor=stub)  # type: ignore[arg-type]
        dm.attach_to_bus()
        await bus.start()
        try:
            # Step 1: "افتح يوتيوب" starts opening (takes 450ms in background)
            r1 = await dm.handle_utterance("افتح يوتيوب", trace_id="t1")
            assert r1["dispatched"] is True
            await asyncio.sleep(0.03)

            # Step 2 (MID-FLIGHT while YouTube is opening!): "تسمعني؟" -> MUST answer in <15ms!
            t0 = time.perf_counter()
            r2 = await dm.handle_utterance("تسمعني؟", trace_id="t2")
            side_ms = (time.perf_counter() - t0) * 1000.0
            assert side_ms < 15.0, f"Side query waited on YouTube: {side_ms:.2f}ms"
            assert "أسمعك" in r2["reply_ar"]
            assert dm._active_action_task is not None and not dm._active_action_task.done()

            # Step 3: "شغل فيديو عبدالله ريفيوز" extends YouTube context cleanly!
            r3 = await dm.handle_utterance("شغل فيديو عبدالله ريفيوز", trace_id="t3")
            assert r3["decision"]["kind"] == "youtube_play"
            assert r3["decision"]["is_followup"] is True
            await asyncio.sleep(0.03)

            # Step 4 (MID-FLIGHT): "لا، وقف الفيديو" pauses immediately WITHOUT killing call!
            session_before = bus.epochs.session_epoch
            t_pause = time.perf_counter()
            r4 = await dm.handle_utterance("لا، وقف الفيديو", trace_id="t4")
            pause_ms = (time.perf_counter() - t_pause) * 1000.0
            assert pause_ms < 20.0, f"Media interrupt waited: {pause_ms:.2f}ms"
            assert r4["decision"]["kind"] == "media_pause"
            assert bus.epochs.session_epoch == session_before  # Call STILL ALIVE!

            # Bonus: User sends screenshot via NISH floating pill -> arrives as escalation with attachment!
            shot_att = {"kind": "user_screenshot", "path": "C:/tmp/shot.png", "jpeg_b64": "AAAA"}
            r5 = await dm.handle_utterance("وش الخطأ اللي هنا؟", trace_id="t5", source="pill_screenshot", attachment=shot_att)
            assert r5["escalated"] is True
            esc = await dm.pop_next_escalation(timeout=1.0)
            assert esc is not None
            assert esc["attachment"]["path"] == "C:/tmp/shot.png"
        finally:
            dm.detach_from_bus()
            await bus.stop()

    asyncio.run(_run())
