"""Windows full-duplex voice & screen call runner for Freefall.

Built directly on Freefall's own LiveAgent, Live backends (Gemini Live Duplex,
Gemini Live, OpenAI Realtime), Capturer (mss), SafetyGate, Executor and Esc-x2
KillSwitch — with continuous mic input, 24 kHz speaker output, instant barge-in
cancellation, and Arabic-first instructions.

Examples:
  python call.py --list-devices
  python call.py --provider fake:fixture --seconds 3
  python call.py --provider gemini-duplex:gemini-live-duplex-1
  python call.py --provider openai-realtime:gpt-realtime-2.1 --live
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import os
import queue
import sys
import threading
import time
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

from freefall.act.backend import make_input_backend
from freefall.act.executor import Executor
from freefall.act.interrupt import UserInputMonitor
from freefall.capture.backends import make_backend
from freefall.capture.capturer import Capturer
from freefall.capture.displays import pick_display
from freefall.capture.ring import FrameRing
from freefall.clock import SessionClock
from freefall.commands import Rejected, parse_line
from freefall.config import load_config
from freefall.decide import get_decider
from freefall.live import LiveAgent, ProviderGrounder, Resolver, make_backend as make_live_backend
from freefall.live.agent import LIVE_PROMPT, TOOLS
from freefall.live.base import resample_pcm16
from freefall.safety.gate import SafetyGate, terminal_confirm
from freefall.safety.killswitch import KillSwitch

IN_TARGET_RATE = 24_000  # LiveAgent.feed_audio expects PCM16 24 kHz mono
OUT_SOURCE_RATE = 24_000  # LiveAgent emits PCM16 24 kHz mono

ARABIC_CALL_ADDENDUM = """

Language & call style:
- This is a live, full-duplex voice call. The user speaks Arabic (Modern Standard or any dialect such as Saudi/Gulf, Egyptian, Levantine) and may mix in English tech words.
- Understand Arabic naturally and ALWAYS reply in brief, natural spoken Arabic (unless the user explicitly asks you to switch languages).
- Keep spoken answers short and conversational like a real phone call; never read pixel coordinates or raw commands aloud.
- If the user interrupts you or says "وقف", "توقف", "كفى", "إلغاء", "stop", stop immediately.
- When calling act/find/draw with @"target", match the visible UI label's actual language (English if the app UI is English, Arabic if Arabic).
"""


def _load_env() -> None:
    env_file = Path(__file__).resolve().parent / ".env"
    if env_file.exists():
        load_dotenv(env_file, override=False)


def _pick_default_provider() -> str:
    explicit = (os.environ.get("FREEFALL_LIVE_PROVIDER") or "").strip()
    if explicit:
        return explicit
    if os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"):
        return "gemini-duplex:gemini-live-duplex-1"
    if os.environ.get("OPENAI_API_KEY"):
        return "openai-realtime:gpt-realtime-2.1"
    return ""


def _pick_sample_rate(device: int | None, preferred: tuple[int, ...], *, is_input: bool) -> int:
    import sounddevice as sd

    for rate in preferred:
        try:
            if is_input:
                sd.check_input_settings(device=device, samplerate=rate, channels=1, dtype="int16")
            else:
                sd.check_output_settings(device=device, samplerate=rate, channels=1, dtype="int16")
            return rate
        except Exception:
            continue
    info = sd.query_devices(device, "input" if is_input else "output")
    return int(info.get("default_samplerate") or 48_000)


class Speaker:
    """Thread-safe non-blocking PCM16 mono output stream with instant barge-in clear."""

    def __init__(self, device: int | None = None, *, muted: bool = False):
        self.device = device
        self.muted = muted
        self._buf = bytearray()
        self._lock = threading.Lock()
        self._stream = None
        self.rate = OUT_SOURCE_RATE

    def start(self) -> None:
        if self.muted:
            return
        import sounddevice as sd

        self.rate = _pick_sample_rate(self.device, (OUT_SOURCE_RATE, 48_000, 16_000, 44_100), is_input=False)
        blocksize = max(256, self.rate // 50)  # 20 ms callbacks for snappy barge-in

        def callback(outdata, frames, time_info, status):
            need = frames * 2
            with self._lock:
                if len(self._buf) >= need:
                    chunk = bytes(self._buf[:need])
                    del self._buf[:need]
                elif self._buf:
                    chunk = bytes(self._buf) + bytes(need - len(self._buf))
                    self._buf.clear()
                else:
                    chunk = bytes(need)
            outdata[:] = chunk

        self._stream = sd.RawOutputStream(
            device=self.device,
            samplerate=self.rate,
            channels=1,
            dtype="int16",
            blocksize=blocksize,
            callback=callback,
        )
        self._stream.start()

    def write(self, pcm_24k: bytes) -> None:
        if self.muted or not pcm_24k:
            return
        data = resample_pcm16(pcm_24k, OUT_SOURCE_RATE, self.rate) if self.rate != OUT_SOURCE_RATE else pcm_24k
        with self._lock:
            self._buf.extend(data)

    def clear(self) -> None:
        with self._lock:
            self._buf.clear()

    def close(self) -> None:
        if self._stream is not None:
            with contextlib.suppress(Exception):
                self._stream.stop()
                self._stream.close()
            self._stream = None


class Microphone:
    """Continuous mic capture delivering 24 kHz mono PCM16LE frames to a callback."""

    def __init__(self, device: int | None = None, *, muted: bool = False):
        self.device = device
        self.muted = muted
        self._stream = None
        self.rate = 16_000
        self._q: queue.Queue[bytes] = queue.Queue(maxsize=200)

    def start(self, loop: asyncio.AbstractEventLoop, on_pcm_24k) -> None:
        if self.muted:
            return
        import sounddevice as sd

        self.rate = _pick_sample_rate(self.device, (16_000, 24_000, 48_000, 44_100), is_input=True)
        blocksize = max(256, self.rate * 30 // 1000)  # 30 ms frames

        def callback(indata, frames, time_info, status):
            raw = bytes(indata)
            pcm = resample_pcm16(raw, self.rate, IN_TARGET_RATE) if self.rate != IN_TARGET_RATE else raw
            loop.call_soon_threadsafe(on_pcm_24k, pcm)

        self._stream = sd.RawInputStream(
            device=self.device,
            samplerate=self.rate,
            channels=1,
            dtype="int16",
            blocksize=blocksize,
            callback=callback,
        )
        self._stream.start()

    def close(self) -> None:
        if self._stream is not None:
            with contextlib.suppress(Exception):
                self._stream.stop()
                self._stream.close()
            self._stream = None


class ArabicLiveAgent(LiveAgent):
    """LiveAgent subclass that connects with Arabic call-mode instructions."""

    def __init__(self, *args, system_prompt: str, **kwargs):
        super().__init__(*args, **kwargs)
        self.system_prompt = system_prompt

    async def start(self) -> None:
        await self.backend.connect(self.system_prompt, TOOLS)
        self.metrics.started_t = self.s.clock.now()
        self.loops = [
            asyncio.create_task(self._events()),
            asyncio.create_task(self._frames()),
            asyncio.create_task(self._audio()),
        ]


class CallSession:
    """Minimal Session host adapting LiveAgent directly to local Windows I/O."""

    def __init__(
        self,
        clock: SessionClock,
        ring: FrameRing,
        gate: SafetyGate,
        executor: Executor,
        speaker: Speaker,
        *,
        live_mode: bool,
        quiet: bool = False,
    ):
        self.clock = clock
        self.ring = ring
        self.gate = gate
        self.executor = executor
        self.speaker = speaker
        self.live_mode = live_mode
        self.quiet = quiet
        self.live: LiveAgent | None = None
        self.job = None
        self._turn_busy = False
        self._stop_event = asyncio.Event()
        self._last_agent_partial = ""

    def log(self, msg: str) -> None:
        if not self.quiet:
            print(msg, flush=True)

    @contextlib.contextmanager
    def live_turn(self):
        if self._turn_busy:
            yield False
            return
        self._turn_busy = True
        try:
            yield True
        finally:
            self._turn_busy = False

    async def emit(self, event: str, **kw: Any) -> None:
        if event == "live.transcript":
            role = kw.get("role", "")
            text = (kw.get("text") or "").strip()
            final = bool(kw.get("final"))
            if not text:
                return
            if role == "user":
                if final:
                    self.log(f"\nأنت: {text}")
            elif role == "agent":
                if final:
                    self.log(f"Freefall: {text}")
                    self._last_agent_partial = ""
                else:
                    self._last_agent_partial = text
        elif event == "live.activity":
            if kw.get("interrupted"):
                self.speaker.clear()
                if self._last_agent_partial:
                    self.log(f"Freefall (مقاطعة): {self._last_agent_partial}")
                    self._last_agent_partial = ""
        elif event == "say":
            text = (kw.get("text") or "").strip()
            if text:
                self.log(f"[رسالة على الشاشة] {text}")
        elif event == "ink.draw":
            # Terminal runner has no transparent overlay yet.
            pass

    async def emit_media(self, kind: int, payload: bytes) -> None:
        if kind == 3:
            self.speaker.write(payload)

    async def live_act(self, lines: list[str]) -> list[str]:
        results: list[str] = []
        frame = self.ring.newest()
        for raw in lines:
            p = parse_line(raw, width=frame.width if frame else None, height=frame.height if frame else None)
            if isinstance(p, Rejected):
                results.append(f"{raw} (denied: {p.reason})")
                self.log(f"  [رفض] {raw} -> {p.reason}")
                break
            if p is None:
                results.append(f"{raw} (error: not a command)")
                break
            verdict = await self.gate.check(p, frame=frame)
            verdict = await self.gate.finalize(p, verdict)
            if verdict.action != "allow":
                results.append(f"{raw} (denied: {verdict.reason or verdict.action})")
                self.log(f"  [أمان - مرفوض] {raw} -> {verdict.reason or verdict.action}")
                break
            res = await self.executor.execute(p, frame)
            tag = "ok" if not res.error else f"error: {res.error}"
            if not self.live_mode:
                self.log(f"  [dry-run] {raw} -> {tag}")
            else:
                self.log(f"  [تنفيذ] {raw} -> {tag}")
            results.append(f"{raw} ({tag})")
            if res.error:
                break
        return results

    async def stop(self) -> None:
        self.speaker.clear()
        self.executor.release_all()
        if self.live is not None:
            self.live.cancel_tools()

    async def start(self, text: str, user: bool = False) -> dict[str, Any]:
        raise ValueError("delegated background planner is not enabled in standalone call.py yet")

    async def live_stop(self, *, disconnected: bool = False) -> None:
        if disconnected:
            self.log("\n[انقطع الاتصال بالنموذج]")
        self._stop_event.set()


def print_devices() -> None:
    import sounddevice as sd

    print("الأجهزة الافتراضية (Default [input, output]):", sd.default.device)
    for i, d in enumerate(sd.query_devices()):
        kind = []
        if d["max_input_channels"] > 0:
            kind.append(f"in:{d['max_input_channels']}")
        if d["max_output_channels"] > 0:
            kind.append(f"out:{d['max_output_channels']}")
        print(f"  [{i:>2}] {d['name']}  ({', '.join(kind)}, {int(d['default_samplerate'])} Hz)")


async def run_call(args: argparse.Namespace) -> int:
    _load_env()
    cfg = load_config()
    if not cfg.stt_language:
        cfg.stt_language = "ar"

    provider_spec = args.provider or _pick_default_provider()
    if not provider_spec:
        print(
            "لا يوجد مفتاح API مضبوط في البيئة أو في ملف .env.\n"
            "للمكالمة المباشرة بالعربية، ضع واحداً من هذه المفاتيح في freefall\\.env:\n"
            "  GEMINI_API_KEY=...   (موصى به: gemini-duplex:gemini-live-duplex-1)\n"
            "  OPENAI_API_KEY=...   (openai-realtime:gpt-realtime-2.1)\n"
            "أو للاختبار بدون مفتاح:\n"
            "  python call.py --provider fake:fixture --seconds 3",
            file=sys.stderr,
        )
        return 2

    if provider_spec.startswith("fake:"):
        extra_kw: dict[str, Any] = {}
    elif provider_spec.startswith(("openai", "realtime", "qwen", "dashscope")):
        extra_kw = {"speak": True, "silence_ms": args.silence_ms}
    elif provider_spec.startswith("gemini-duplex"):
        extra_kw = {"voice": args.voice} if args.voice else {}
    else:
        extra_kw = {"silence_ms": args.silence_ms}

    try:
        live_backend = make_live_backend(provider_spec, cfg, **extra_kw)
    except Exception as exc:
        print(f"تعذّر تهيئة المزوّد {provider_spec}: {exc}", file=sys.stderr)
        return 2

    live_mode = bool(args.live)
    mode_label = "LIVE (تحكم فعلي)" if live_mode else "dry-run (معاينة بدون ضغط فعلي)"
    print(f"=== Freefall Call Mode ===")
    print(f"النموذج: {live_backend.name}")
    print(f"الوضع:   {mode_label}")
    print(f"المقاطعة/الإيقاف: تكلّم فوقه للمقاطعة، أو قل 'وقف/توقف'، أو اضغط Esc مرتين، أو Ctrl+C.\n")

    clock = SessionClock()
    ring = FrameRing(cfg.ring_size)
    display = pick_display(cfg.display)
    cap_backend = make_backend("mss", cfg.exclude_bundle_ids)
    killswitch = KillSwitch()
    exec_backend = make_input_backend(live_mode)
    executor = Executor(exec_backend, clock, killswitch, live=live_mode)
    loop = asyncio.get_running_loop()

    capturer = Capturer(
        cap_backend,
        display,
        clock,
        ring,
        fps=min(cfg.fps, 2.0),
        max_edge=cfg.max_edge,
        jpeg_quality=cfg.jpeg_quality,
        on_capture_lost=lambda: (killswitch.trigger("screen capture failed"), loop.call_soon_threadsafe(executor.release_all)),
    )

    decider_spec = cfg.decider
    if decider_spec.startswith("openai:") and not cfg.api_key("openai"):
        decider_spec = "local"
    decider = get_decider(decider_spec, cfg)

    grounder = None
    if args.grounder:
        grounder = ProviderGrounder(args.grounder, cfg)
    elif cfg.api_key("gemini") and provider_spec.startswith("gemini"):
        grounder = ProviderGrounder("gemini:gemini-3.1-flash-lite", cfg)
    elif cfg.api_key("openai") and provider_spec.startswith(("openai", "realtime")):
        grounder = ProviderGrounder("openai:gpt-6-luna", cfg)

    gate = SafetyGate(
        decider=decider,
        threshold=cfg.risk_threshold,
        timeout_s=cfg.risk_timeout_s,
        mode=cfg.risk_check,
        confirm=terminal_confirm if live_mode else None,
        live=live_mode,
        confirmations=cfg.confirmations,
        fast_path=cfg.risk_fast_path,
    )

    speaker = Speaker(device=args.out_device, muted=args.no_audio)
    mic = Microphone(device=args.in_device, muted=args.no_audio)
    session = CallSession(clock, ring, gate, executor, speaker, live_mode=live_mode)
    resolver = Resolver(ax_query=None, grounder=grounder, frame=ring.newest, chooser=decider, ring=ring)

    prompt = LIVE_PROMPT + ARABIC_CALL_ADDENDUM
    agent = ArabicLiveAgent(session, live_backend, resolver, decider, speak=True, system_prompt=prompt)
    session.live = agent

    monitor = UserInputMonitor(
        killswitch,
        on_user_input=None,
        on_kill=lambda: (
            loop.call_soon_threadsafe(speaker.clear),
            loop.call_soon_threadsafe(session._stop_event.set),
            loop.call_soon_threadsafe(print, "\n[KILL SWITCH: Esc x2 - تم الإيقاف]"),
        ),
    ).start()

    capturer.start()
    try:
        speaker.start()
        if not args.no_audio:
            print(f"السماعة: جاهزة ({speaker.rate} Hz) | المايك: جاري الفتح...")
        await agent.start()
        mic.start(loop, agent.feed_audio)
        if not args.no_audio:
            print(f"المايك: مفتوح ({mic.rate} Hz) — المكالمة شغالة الآن! تكلّم بالعربي مباشرة.\n")
        else:
            print("المكالمة شغالة (بدون صوت - وضع الاختبار).\n")

        if args.seconds and args.seconds > 0:
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(session._stop_event.wait(), timeout=args.seconds)
        else:
            await session._stop_event.wait()
    except KeyboardInterrupt:
        print("\n[تم إنهاء المكالمة]")
    finally:
        mic.close()
        speaker.close()
        with contextlib.suppress(Exception):
            await agent.close()
        capturer.stop()
        with contextlib.suppress(Exception):
            monitor.stop()
        executor.release_all()
        summary = agent.summary()
        print(
            f"\nملخص المكالمة: frames={summary['frames_sent']}, audio={summary['audio_s']}s, "
            f"tools={summary['tool_calls']}, interrupts={summary['interrupts']}, "
            f"errors={summary['errors']}"
        )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Freefall Windows full-duplex Arabic call mode")
    parser.add_argument("--provider", default="", help="gemini-duplex:gemini-live-duplex-1 | gemini-live:gemini-live-1 | openai-realtime:gpt-realtime-2.1 | fake:fixture")
    parser.add_argument("--grounder", default="", help="Optional vision model spec for finding UI targets on screen")
    parser.add_argument("--voice", default="", help="Optional voice name for Gemini Live Duplex")
    parser.add_argument("--silence-ms", type=int, default=350, help="VAD silence duration (non-duplex backends)")
    parser.add_argument("--live", action="store_true", help="Allow actual mouse/keyboard actions (default: dry-run)")
    parser.add_argument("--in-device", type=int, default=None, help="Input microphone device index (see --list-devices)")
    parser.add_argument("--out-device", type=int, default=None, help="Output speaker device index (see --list-devices)")
    parser.add_argument("--no-audio", action="store_true", help="Do not open mic/speaker (for offline testing)")
    parser.add_argument("--seconds", type=float, default=0, help="Auto-end call after N seconds (0 = until Ctrl+C / Esc x2)")
    parser.add_argument("--list-devices", action="store_true", help="List available microphones and speakers")
    args = parser.parse_args()

    if args.list_devices:
        print_devices()
        return 0
    return asyncio.run(run_call(args))


if __name__ == "__main__":
    raise SystemExit(main())
