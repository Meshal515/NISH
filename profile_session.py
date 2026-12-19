"""Test actual local queues, cancellation and UIA. No microphone or live input."""

import asyncio, time, json
from pathlib import Path
import nish_voice_mcp as m
from profile_nish import summarize, out
from fast_commands import FastResult


async def main():
    rt = m.rt
    session = rt.session
    t = time.perf_counter()
    await m.freefall_session("start", source="text", model="GPT-6.3 Astra")
    out["ack_ms"] = (time.perf_counter() - t) * 1000
    for i in range(300):
        if session.phase == "text_ready":
            break
        await asyncio.sleep(0.01)
    assert session.phase == "text_ready"
    out["text_ready_ms"] = (time.perf_counter() - t) * 1000
    vals = []
    for i in range(100):
        t = time.perf_counter()
        rt.overlay.on_text("اشرح العنصر رقم " + str(i))
        response = await session.next(0.5)
        assert response["text"].endswith(str(i))
        vals.append(1000 * (time.perf_counter() - t))
    summarize("typed_to_queue", vals)
    for name, fn, n in [
        ("roi", lambda: rt.grab_region([0, 0, 240, 120]), 25),
        ("cached_ui", lambda: rt.index.read(rt.read_ui, 1280, 720), 100),
    ]:
        vals = []
        for i in range(n):
            t = time.perf_counter()
            fn()
            vals.append(1000 * (time.perf_counter() - t))
        summarize(name, vals)
    out["event_count"] = rt.index.epoch
    if rt.index.events:
        summarize("event_delay", [x[1] for x in rt.index.events])
    vals = []
    for i in range(30):
        seen = []
        began = asyncio.Event()

        async def slow(text):
            seen.append(text)
            began.set()
            await asyncio.sleep(1)
            return FastResult(True)

        session.run = slow
        session.submit("test", session.generation)
        await asyncio.wait_for(began.wait(), 1)
        session.submit("queued", session.generation)
        t = time.perf_counter()
        session.submit("وقف", session.generation)
        while session.jobs:
            await asyncio.sleep(0)
        vals.append(1000 * (time.perf_counter() - t))
        assert seen == ["test"] and session.buffer.empty()
        if i < 29:
            await m.freefall_session("start", source="text")
            while session.phase == "starting":
                await asyncio.sleep(0.001)
    summarize("cancel", vals)
    rt.close()
    print(out)
    Path("runs/session.json").write_text(json.dumps(out, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
