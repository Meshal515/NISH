"""One microphone for the whole call. Recognition and action consumers never own it."""

import asyncio
import time
import contextlib
import sounddevice as sd
from freefall.audio.vad import rms_dbfs
from freefall.audio.utterance import clean_transcript
from freefall.live.base import resample_pcm16


async def capture(session, generation, pick_rate):
    rt = session.rt
    loop = asyncio.get_running_loop()
    frames = asyncio.Queue(65)
    segments = asyncio.Queue(4)
    rate = pick_rate(rt.in_device, (16000, 48000, 44100), is_input=True)
    vad, kind = rt.make_vad(hangover_ms=288, threshold=0.45)
    overflow = False

    def push(raw):
        nonlocal overflow
        if frames.full():
            overflow = True
        else:
            frames.put_nowait(raw)

    def callback(indata, count, t, status):
        loop.call_soon_threadsafe(push, bytes(indata))

    async def decode():
        while True:
            pcm, candidate, ended = await segments.get()
            if time.monotonic() - ended > 2:
                session.emit({"error": "stale_audio_discarded"})
                continue
            raw = await (candidate or rt.stt.transcribe(pcm, 16000))
            if generation != session.generation:
                return
            text = clean_transcript(raw)
            rt.index.record("speech", "text" if text else "unclear", 1000 * (time.monotonic() - ended))
            if text:
                rt.overlay.set_caption(text[:80])
                session.submit(text, generation, "voice")
            else:
                rt.overlay.set_caption("ما سمعتك بوضوح")

    worker = asyncio.create_task(decode())
    partial = candidate = None
    last_partial = last_level = 0
    last_activity = time.monotonic()
    try:
        with sd.RawInputStream(
            device=rt.in_device,
            samplerate=rate,
            channels=1,
            dtype="int16",
            latency="low",
            blocksize=round(rate * 0.032),
            callback=callback,
        ):
            rt.overlay.set_state("listening", "أسمعك")
            rt.overlay.mic_active(True)
            session.phase = "listening"
            rt.listening = True
            while generation == session.generation and not rt.killswitch.stopped:
                if worker.done():
                    worker.result()
                raw = await asyncio.wait_for(frames.get(), 2.0)
                if overflow:
                    raise RuntimeError("audio backlog")
                pcm = raw if rate == 16000 else resample_pcm16(raw, rate, 16000)
                now = time.monotonic()
                if now - last_activity > 180:
                    rt.halt()
                    return
                if now - last_level > 0.06:
                    rt.overlay.set_level((rms_dbfs(pcm) + 58) / 40)
                    last_level = now
                for ev in vad.feed(pcm, now):
                    if ev.kind == "start":
                        last_activity = now
                        rt.speech_epoch += 1
                        rt.speaker.clear()
                        last_partial = 0
                    elif ev.kind == "end" and ev.pcm:
                        if partial:
                            partial.cancel()
                        partial = None
                        rt.partial = ""
                        segments.put_nowait((ev.pcm, candidate, now))
                        candidate = None
                if kind != "silero":
                    continue
                if partial and partial.done():
                    rt.partial = clean_transcript(partial.result())
                    partial = None
                    if rt.partial:
                        rt.overlay.set_caption(rt.partial[:80])
                if vad._active and not vad._silence_run and not partial and len(vad._buf) - last_partial >= 38400:
                    last_partial = len(vad._buf)
                    partial = asyncio.create_task(rt.stt.transcribe(bytes(vad._buf), 16000))
                if vad._active and vad._silence_run == 4:
                    candidate = asyncio.create_task(rt.stt.transcribe(vad.provisional(), 16000))
                if candidate and vad._silence_run == 0:
                    candidate.cancel()
                    candidate = None
    finally:
        rt.overlay.mic_active(False)
        rt.listening = False
        rt.partial = ""
        for task in (partial, candidate, worker):
            if task:
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await task
