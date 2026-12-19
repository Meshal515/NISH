"""Replay generated phrases at real time via a virtual source with live CUDA. No microphone."""

import asyncio, time
from pathlib import Path
from unittest.mock import patch
import sounddevice as sd
import nish_voice_mcp as m


class Replay:
    opens = 0

    def __init__(self, callback, **kwargs):
        self.callback = callback

    def __enter__(self):
        Replay.opens += 1
        self.job = asyncio.create_task(self.send())
        return self

    async def send(self):
        start = time.perf_counter()
        data = b"".join(Path("runs/speech%d.pcm" % i).read_bytes() for i in (0, 4, 2))
        for i in range(0, len(data), 1024):
            await asyncio.sleep(max(0, start + i / 32000 - time.perf_counter()))
            self.callback(data[i : i + 1024].ljust(1024, b"\0"), 512, None, None)

    def __exit__(self, *a):
        self.job.cancel()


async def main():
    call = m.rt.session
    with patch.object(sd, "RawInputStream", Replay), patch.object(m, "_pick_rate", return_value=16000):
        await m.freefall_session("start", source="both", model="GPT-6.3 Astra")
        for _ in range(320):
            await asyncio.sleep(0.08)
            if len(call.recent) >= 3 or call.phase in {"failed", "text_only"}:
                break
        print(call.state(), list(m.rt.index.audit))
        while not call.pending.empty():
            print(await call.next(0))
        await m.freefall_session("stop")
        await asyncio.sleep(0.1)
        m.rt.close()
        assert len(call.recent) >= 3 and Replay.opens == 1 and not m.rt.listening


asyncio.run(main())
