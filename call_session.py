"""Independent call lifecycle. No MCP dependency; one consumer, bounded buffers."""

import asyncio, time
from collections import deque
from fast_commands import is_real_stop


def mic_denied():
    import winreg

    root = r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone"
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        for suffix in ("", r"\NonPackaged"):
            try:
                with winreg.OpenKey(hive, root + suffix) as key:
                    if winreg.QueryValueEx(key, "Value")[0] == "Deny":
                        return True
            except OSError:
                pass
    return False


class CallSession:
    def __init__(self, rt, voice, run):
        self.rt = rt
        self.voice = voice
        self.run = run
        self.phase = "stopped"
        self.jobs = set()
        self.pending = asyncio.Queue(16)
        self.buffer = asyncio.Queue(8)
        self.recent = deque(maxlen=16)
        self.generation = 0
        self.loop = None
        self.started = 0
        self.serial = 0
        self.last_submission = None

    def state(self):
        return dict(
            phase=self.phase,
            mode=self.rt.mode,
            queued=self.pending.qsize(),
            elapsed_ms=round((time.monotonic() - self.started) * 1000) if self.started else 0,
            recent=list(self.recent)[-3:],
        )

    def spawn(self, coroutine):
        task = asyncio.create_task(coroutine)
        self.jobs.add(task)
        task.add_done_callback(self.jobs.discard)

    def begin(self, source, model):
        if self.jobs or self.rt.listening:
            return self.state()
        self.loop = asyncio.get_running_loop()
        self.started = time.monotonic()
        self.last_submission = None
        self.phase = "starting"
        self.generation += 1
        self.buffer = asyncio.Queue(8)
        self.pending = asyncio.Queue(16)
        self.rt.identify(model)
        self.spawn(self.prepare(source, self.generation))
        return self.state()

    async def prepare(self, source, gen):
        try:
            await asyncio.to_thread(self.rt.ensure_monitor)
            await asyncio.to_thread(self.rt.overlay.ensure_started)
            if gen != self.generation:
                return
            self.rt.overlay.on_text = lambda text: self.loop.call_soon_threadsafe(self.submit, text, gen)
            self.rt.overlay.typing(True, source == "text")
            self.phase = "text_ready"
            self.spawn(self.consume(gen))
            if source != "text":
                self.phase = "loading_speech"
                self.rt.overlay.set_state("thinking", "تجهيز الصوت · الكتابة متاحة")
                await asyncio.wait_for(asyncio.to_thread(self.rt.ensure_stt), 25)
                if gen == self.generation and not self.rt.killswitch.stopped:
                    await self.voice(self, gen)
        except Exception as e:
            self.phase = "text_only" if self.rt.overlay.on_text else "failed"
            self.emit(dict(error=type(e).__name__, detail=str(e)[:180], phase=self.phase))
            if self.phase == "text_only":
                if mic_denied():
                    import os

                    os.startfile("ms-settings:privacy-microphone")
                    self.rt.overlay.set_state("error", "اسمح بالميكروفون من إعدادات ويندوز")
                else:
                    self.rt.overlay.set_state("error", "تعذّر الصوت · الكتابة متاحة")
                self.rt.overlay.typing(True, True)

    def emit(self, data):
        if self.pending.full():
            self.rt.halt()
            return
        self.pending.put_nowait(data)

    def submit(self, text, gen, source="text"):
        if gen != self.generation or self.rt.killswitch.stopped:
            return
        if is_real_stop(text):
            self.rt.halt()
            return
        now = time.monotonic()
        if self.last_submission and self.last_submission[:2] == (text, source) and now - self.last_submission[2] < 0.45:
            return
        self.last_submission = (text, source, now)
        if self.buffer.full():
            self.emit(dict(error="busy", source=source))
            return
        self.buffer.put_nowait((source, text))

    async def consume(self, gen):
        while gen == self.generation:
            source, text = await self.buffer.get()
            start = time.perf_counter()
            self.serial += 1
            try:
                result = await self.run(text)
                if gen != self.generation:
                    break
                item = dict(
                    id=self.serial,
                    source=source,
                    action=result.action,
                    ms=round((time.perf_counter() - start) * 1000, 2),
                )
                self.recent.append(item)
                if not result.handled or result.pending or result.error or result.preview:
                    if not result.handled and not self.rt.listening:
                        self.rt.overlay.set_state("thinking", "بانتظار النموذج")
                    self.emit(
                        dict(
                            item,
                            text=text,
                            pending=result.pending,
                            error=result.error,
                            preview=result.preview,
                            feedback=result.reply_ar,
                        )
                    )
            except Exception as e:
                self.emit(dict(error=type(e).__name__, source=source))

    async def next(self, seconds):
        if not self.pending.empty():
            return self.pending.get_nowait()
        if not self.jobs:
            return self.state()
        try:
            return await asyncio.wait_for(self.pending.get(), min(8.0, max(0.0, seconds)))
        except asyncio.TimeoutError:
            return self.state()

    def cancel(self):
        if not self.loop or self.loop.is_closed():
            return
        self.generation += 1
        self.phase = "stopped"
        self.rt.overlay.mic_active(False)
        self.rt.overlay.on_text = None
        self.rt.overlay.typing(False)

        def finish():
            for task in tuple(self.jobs):
                task.cancel()
            for q in (self.pending, self.buffer):
                while not q.empty():
                    q.get_nowait()
            self.pending.put_nowait({"stop": True})

        self.loop.call_soon_threadsafe(finish)
