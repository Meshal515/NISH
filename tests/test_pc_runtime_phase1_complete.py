"""Comprehensive Regression Tests for Phase-1 Completion Upgrades:
- Multilingual E5 Neural SemanticRouter generalization on unseen Saudi/Gulf/English phrasings
- Contextual anaphora & alternative switching ("لا، أقصد فيديو ثاني", "مب هذا غيره")
- Software installation queries ("هل After Effects مثبت عندي؟", "عندي بلندر؟")
- ContextCorrector protected Arabic stopword guard ("خش على اليوتيوب" must never drop "على")
- EventBus 5,000-event flood without dropping express SIDE_QUERY/MEDIA_INTERRUPT
- Parallel non-blocking cancellation & stale-epoch rejection
"""

from __future__ import annotations

import asyncio
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from pc_runtime.context_corrector import ContextCorrector
from pc_runtime.dialogue_manager import DialogueManager
from pc_runtime.event_bus import EventPriority, PriorityEventBus
from pc_runtime.semantic_router import DiscourseContext, SemanticRouter
from pc_runtime.world_state import AppEntry, WorldState


class _DummyExecutor:
    async def execute_plan(self, steps, *, token, trace_id="", idempotency_key="", goal=""):
        token.raise_if_cancelled()
        return {"ok": True, "verified": True, "steps_executed": len(steps), "results": [{"ok": True, "verified": True}]}


def test_context_corrector_preserves_arabic_prepositions_and_stopwords() -> None:
    world = WorldState()
    world.catalog.scan_fast()
    corr = ContextCorrector(world=world)
    r = corr.correct("خش على اليوتيوب بدون صوت")
    assert "على" in r.corrected, f"Preposition 'على' was wrongly stripped: {r.corrected!r}"
    r2 = corr.correct("لا تفتح قيت هب")
    assert r2.corrected.startswith("لا تفتح"), f"Negation was wrongly altered: {r2.corrected!r}"


def test_semantic_router_generalizes_unseen_saudi_and_english_phrasings() -> None:
    world = WorldState()
    world.catalog.scan_fast()
    world.catalog._add_entry(AppEntry("Blender", "blender", exe_path=r"C:\Blender\blender.exe", source="test"))
    world.catalog._rebuild_indices()
    router = SemanticRouter(world=world)
    assert router.encoder.ready, f"multilingual-e5-small encoder should load: {router.encoder.error}"

    ctx_yt = DiscourseContext(last_youtube_query="عبدالله ريفيوز", last_youtube_index=0, media_active=True)

    checks = [
        ("خش لي على اليوتيوب", "open_site", DiscourseContext()),
        ("صوتي واصل عندك؟", "side_query_hearing", DiscourseContext()),
        ("حط لي مقطع حق عبدالله ريفيوز", "youtube_play", DiscourseContext()),
        ("لا، أقصد فيديو ثاني", "switch_alternative", ctx_yt),
        ("مب هذا، غيره للثاني", "switch_alternative", ctx_yt),
        ("وطي حس المقطع شويه", "media_volume_down", ctx_yt),
        ("سوي بوز للمقطع", "media_pause", ctx_yt),
        ("أبي أشيك على قيت هاب", "open_site", DiscourseContext()),
        ("هل After Effects مثبت عندي؟", "check_app_installed", DiscourseContext()),
        ("شيك لي لو أفتر إفكتس موجود على جهازي", "check_app_installed", DiscourseContext()),
        ("عندي برنامج بلندر ولا لا؟", "check_app_installed", DiscourseContext()),
        ("لا توقف التحميل خله يكمل", "negated_no_action", DiscourseContext()),
        ("اكتب لي سكريبت بايثون يرتب ملفات التنزيلات", "complex_escalate", DiscourseContext()),
        ("افتح بلندر وعلمني كيف أسوي إضاءة سينمائية", "complex_escalate", DiscourseContext()),
    ]
    misses = []
    for text, exp, ctx in checks:
        m = router.route(text, ctx=ctx)
        if m.intent != exp:
            misses.append((text, exp, m.intent, round(m.score, 3)))
    assert not misses, f"Semantic router misses: {misses}"


def test_dialogue_software_check_and_alternative_switching_state() -> None:
    world = WorldState()
    world.catalog.scan_fast()
    world.catalog._add_entry(AppEntry("Blender", "blender", exe_path=r"C:\Blender\blender.exe", source="test"))
    world.catalog._rebuild_indices()

    bus = PriorityEventBus()
    dm = DialogueManager(bus=bus, world=world, executor=_DummyExecutor())  # type: ignore[arg-type]

    # 1. Check uninstalled app (After Effects) -> truthful local answer, installed=False
    _, d_ae = dm.classify("هل After Effects مثبت عندي؟")
    assert d_ae.kind == "check_app_installed"
    assert d_ae.lane == EventPriority.SIDE_QUERY
    assert d_ae.meta["installed"] is False
    assert "غير مثبت" in d_ae.reply_ar

    # 2. Check installed app (Blender) -> truthful local answer, installed=True
    _, d_bl = dm.classify("عندي برنامج بلندر ولا لا؟")
    assert d_bl.kind == "check_app_installed"
    assert d_bl.meta["installed"] is True
    assert "مثبت" in d_bl.reply_ar

    # 3. Contextual YouTube alternative switching ("لا، أقصد فيديو ثاني")
    dm._last_youtube_query = "عبدالله ريفيوز"
    dm._last_youtube_index = 0
    _, d_alt = dm.classify("لا، أقصد فيديو ثاني")
    assert d_alt.kind == "modify_task"
    assert d_alt.cancels_current is True
    assert d_alt.steps[0]["op"] == "youtube_play"
    assert d_alt.steps[0]["pick_index"] == 1


def test_event_bus_survives_5000_background_flood_without_dropping_side_queries() -> None:
    async def _run() -> None:
        bus = PriorityEventBus(maxsize=256)
        await bus.start()
        try:
            got_side: list[float] = []
            done = asyncio.Event()

            def on_side(ev):
                got_side.append((time.perf_counter() - ev.payload["t0"]) * 1000.0)
                if len(got_side) >= 10:
                    done.set()

            bus.subscribe("flood.side", on_side, concurrent=True)
            for i in range(5000):
                bus.publish("flood.bg", {"i": i}, priority=EventPriority.BACKGROUND)
                if i % 500 == 0:
                    bus.publish("flood.side", {"t0": time.perf_counter()}, priority=EventPriority.SIDE_QUERY)
            await asyncio.wait_for(done.wait(), timeout=2.0)
            assert len(got_side) == 10
            assert max(got_side) < 80.0
        finally:
            await bus.stop()

    asyncio.run(_run())
