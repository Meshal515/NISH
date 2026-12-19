"""Hands-free Arabic voice call wrapper for ANY Freefall model (e.g. Opus 5.5).

Unlike native realtime models (Gemini Live / OpenAI Realtime), text+vision
models like Claude Opus 5.5, Sonnet, DeepSeek or local Ollama models do not
accept live audio sockets directly. This runner gives ANY Freefall provider a
continuous phone-call-style loop:

  [Continuous Mic + Auto VAD (no button)]
        -> [Fast Arabic STT: gemini / openai / groq / deepseek / whisper-local]
        -> [ANY Freefall Model + latest screen frame + short conversation memory]
        -> [Streamed actions through SafetyGate + Esc x2]
        -> [Offline Saudi Arabic TTS: Windows Microsoft Naayf, instant barge-in]

Examples:
  python voice_agent.py --provider fake:demo --stt "fake:افتح المتصفح" --no-mic --seconds 5
  python voice_agent.py --provider openrouter:anthropic/claude-opus-5.5 --stt gemini:gemini-3.1-flash-lite
  python voice_agent.py --provider anthropic:claude-opus-5.5 --stt openai:gpt-4o-mini-transcribe --live
  python voice_agent.py --list-devices
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import contextlib
import io
import os
import subprocess
import sys
import threading
import wave
from collections import deque
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

from freefall.act.backend import make_input_backend
from freefall.act.executor import Executor
from freefall.act.interrupt import UserInputMonitor
from freefall.audio.stt import make_stt, normalize_language
from freefall.audio.utterance import clean_transcript, is_stop
from freefall.audio.vad import EnergyVAD
from freefall.capture.backends import make_backend
from freefall.capture.capturer import Capturer
from freefall.capture.displays import pick_display
from freefall.capture.ring import FrameRing
from freefall.clock import SessionClock
from freefall.commands import GRID, NORM1000, Rejected, coordinate_space, grid_to_frame, parse_line
from freefall.config import load_config
from freefall.decide import get_decider
from freefall.live.base import resample_pcm16
from freefall.providers import get_provider
from freefall.providers.base import Message
from freefall.safety.gate import SafetyGate, terminal_confirm
from freefall.safety.killswitch import KillSwitch

MIC_RATE = 16_000
MAX_HISTORY_TURNS = 8

SYSTEM_PROMPT = """You are Freefall, a hands-free Arabic voice and screen assistant on the user's Windows PC.
You receive:
- The user's spoken request transcribed from Arabic (Modern Standard or dialect such as Saudi/Gulf, Egyptian, Levantine; may mix English tech words).
- A live screenshot of the user's screen.
- Recent conversation turns.

Output ONLY Freefall command lines, one per line, with NO markdown fences and NO extra prose:
  say "رد عربي قصير وطبيعي"
  click X Y [left|right|middle] [xN]
  double X Y
  move X Y
  drag X1 Y1 X2 Y2
  scroll X Y DX DY
  type "text"
  press KEY[+KEY]
  wait MS
  done "ملخص قصير بالعربي"

Rules:
- Always include a brief, natural Arabic `say "..."` reply so the user hears you speak back like a phone call.
- Never read pixel coordinates aloud inside `say`.
- Coordinates are {coord_desc}.
- If the user is just chatting or asking a question about the screen, answer with `say "..."` and `done "..."`.
- Be safe: ask via `say` before destructive or irreversible steps.
"""

_PS_TTS_WORKER = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $type) { $m = $asTaskGeneric.MakeGenericMethod($type); $t = $m.Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
[Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Language -like 'ar*' } | Select-Object -First 1
if ($voice) { $synth.Voice = $voice }
$stdout = [Console]::OpenStandardOutput()
$utf8 = [Text.Encoding]::UTF8
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  if ($line -eq '__QUIT__') { break }
  try {
    $text = $utf8.GetString([Convert]::FromBase64String($line))
    $stream = Await ($synth.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
    $size = [uint32]$stream.Size
    $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
    [void](Await ($reader.LoadAsync($size)) ([uint32]))
    $bytes = New-Object byte[] $size
    $reader.ReadBytes($bytes)
    $reader.Dispose()
    $stream.Dispose()
    $hdr = $utf8.GetBytes("$size`n")
    $stdout.Write($hdr, 0, $hdr.Length)
    $stdout.Write($bytes, 0, $bytes.Length)
    $stdout.Flush()
  } catch {
    $hdr = $utf8.GetBytes("0`n")
    $stdout.Write($hdr, 0, $hdr.Length)
    $stdout.Flush()
  }
}
"""


def _load_env() -> None:
    env_file = Path(__file__).resolve().parent / ".env"
    if env_file.exists():
        load_dotenv(env_file, override=False)


def _auto_stt() -> str:
    try:
        import faster_whisper  # noqa: F401

        return "local:large-v3-turbo"
    except ImportError:
        pass
    if os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"):
        return "gemini:gemini-3.1-flash-lite"
    if os.environ.get("OPENAI_API_KEY"):
        return "openai:gpt-4o-mini-transcribe"
    if os.environ.get("GROQ_API_KEY"):
        return "groq:whisper-large-v3-turbo"
    if os.environ.get("DEEPSEEK_API_KEY"):
        return "deepseek:asr"
    return ""


def _auto_provider() -> str:
    if os.environ.get("FREEFALL_PROVIDER"):
        return os.environ["FREEFALL_PROVIDER"].strip()
    if os.environ.get("ANTHROPIC_API_KEY"):
        return "anthropic:claude-opus-5.5"
    if os.environ.get("OPENROUTER_API_KEY"):
        return "openrouter:anthropic/claude-opus-5.5"
    if os.environ.get("OPENAI_API_KEY"):
        return "openai:gpt-6-luna"
    if os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"):
        return "gemini:gemini-3.1-flash-lite"
    if os.environ.get("DEEPSEEK_API_KEY"):
        return "deepseek:deepseek-flash"
    return ""


def _pick_rate(device: int | None, preferred: tuple[int, ...], *, is_input: bool) -> int:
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


class NaayfTTS:
    """Persistent offline Saudi Arabic TTS worker using Windows WinRT Microsoft Naayf."""

    def __init__(self) -> None:
        self._proc: subprocess.Popen[bytes] | None = None
        self._lock = threading.Lock()

    def start(self) -> None:
        if self._proc is not None:
            return
        encoded = base64.b64encode(_PS_TTS_WORKER.encode("utf-16-le")).decode("ascii")
        self._proc = subprocess.Popen(
            ["powershell", "-NoProfile", "-EncodedCommand", encoded],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )

    def synthesize_wav(self, text: str) -> bytes:
        text = (text or "").strip()
        if not text:
            return b""
        with self._lock:
            if self._proc is None or self._proc.poll() is not None:
                self.start()
            assert self._proc and self._proc.stdin and self._proc.stdout
            b64 = base64.b64encode(text.encode("utf-8")) + b"\n"
            self._proc.stdin.write(b64)
            self._proc.stdin.flush()
            header = self._proc.stdout.readline()
            if not header:
                return b""
            size = int(header.decode("ascii", errors="ignore").strip() or "0")
            if size <= 0:
                return b""
            data = bytearray()
            while len(data) < size:
                chunk = self._proc.stdout.read(size - len(data))
                if not chunk:
                    break
                data.extend(chunk)
            return bytes(data)

    def close(self) -> None:
        with self._lock:
            if self._proc is not None:
                with contextlib.suppress(Exception):
                    if self._proc.stdin:
                        self._proc.stdin.write(b"__QUIT__\n")
                        self._proc.stdin.flush()
                with contextlib.suppress(Exception):
                    self._proc.terminate()
                    self._proc.wait(timeout=2)
                self._proc = None


class Speaker:
    """Thread-safe non-blocking speaker with instant barge-in clear."""

    def __init__(self, device: int | None = None, *, muted: bool = False):
        self.device = device
        self.muted = muted
        self._buf = bytearray()
        self._lock = threading.Lock()
        self._stream = None
        self.rate = 24_000
        self.speaking_until = 0.0

    def start(self) -> None:
        if self.muted:
            return
        import sounddevice as sd

        self.rate = _pick_rate(self.device, (24_000, 16_000, 48_000, 44_100), is_input=False)
        blocksize = max(256, self.rate // 50)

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

    def play_wav(self, wav_bytes: bytes) -> None:
        if self.muted or not wav_bytes:
            return
        try:
            with wave.open(io.BytesIO(wav_bytes), "rb") as w:
                src_rate = w.getframerate()
                pcm = w.readframes(w.getnframes())
                if w.getnchannels() > 1:
                    import array

                    ch = w.getnchannels()
                    s = array.array("h")
                    s.frombytes(pcm)
                    pcm = array.array("h", (sum(s[i : i + ch]) // ch for i in range(0, len(s), ch))).tobytes()
        except Exception:
            return
        if src_rate != self.rate:
            pcm = resample_pcm16(pcm, src_rate, self.rate)
        dur = len(pcm) / 2 / max(1, self.rate)
        with self._lock:
            self._buf.extend(pcm)
            import time

            now = time.monotonic()
            self.speaking_until = max(now, self.speaking_until) + dur

    def clear(self) -> None:
        with self._lock:
            self._buf.clear()
            self.speaking_until = 0.0

    def is_playing(self) -> bool:
        import time

        with self._lock:
            return bool(self._buf) or time.monotonic() < self.speaking_until

    def close(self) -> None:
        if self._stream is not None:
            with contextlib.suppress(Exception):
                self._stream.stop()
                self._stream.close()
            self._stream = None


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


async def run_turn(
    user_text: str,
    *,
    provider,
    ring: FrameRing,
    gate: SafetyGate,
    executor: Executor,
    tts: NaayfTTS,
    speaker: Speaker,
    history: deque[tuple[str, str]],
    live_mode: bool,
    no_tts: bool,
    cancel_event: asyncio.Event,
) -> None:
    frame = ring.newest()
    if frame is None:
        print("  [لا توجد صورة للشاشة حالياً]", flush=True)
        return

    grid = coordinate_space(provider) == NORM1000
    coord_desc = (
        f"on a 0-{GRID} grid (0 0 top-left, {GRID} {GRID} bottom-right)"
        if grid
        else f"in screenshot pixels ({frame.width}x{frame.height})"
    )
    msgs = [Message("system", SYSTEM_PROMPT.format(coord_desc=coord_desc))]
    for u, a in history:
        msgs.append(Message("user", u))
        if a:
            msgs.append(Message("assistant", a))
    msgs.append(Message("user", user_text))

    buf = ""
    spoken_parts: list[str] = []
    ran_lines: list[str] = []

    async def handle_line(raw: str) -> None:
        raw = raw.strip()
        if not raw or cancel_event.is_set():
            return
        if grid:
            p = parse_line(raw, width=GRID + 1, height=GRID + 1)
            p = grid_to_frame(p, frame.width, frame.height) if isinstance(p, Rejected) is False and p is not None else p
        else:
            p = parse_line(raw, width=frame.width, height=frame.height)
        if isinstance(p, Rejected):
            print(f"  [رفض] {raw} -> {p.reason}", flush=True)
            return
        if p is None:
            return
        ran_lines.append(raw)
        if p.verb == "say":
            text = (p.args.get("text") or "").strip()
            if text:
                print(f"Freefall: {text}", flush=True)
                spoken_parts.append(text)
                if not no_tts and not cancel_event.is_set():
                    wav = await asyncio.to_thread(tts.synthesize_wav, text)
                    if wav and not cancel_event.is_set():
                        speaker.play_wav(wav)
            return
        if p.verb == "done":
            text = (p.args.get("summary") or p.args.get("text") or "").strip()
            if text:
                print(f"[تم] {text}", flush=True)
            return
        verdict = await gate.check(p, frame=frame)
        verdict = await gate.finalize(p, verdict)
        if verdict.action != "allow":
            print(f"  [أمان - مرفوض] {raw} -> {verdict.reason or verdict.action}", flush=True)
            return
        if cancel_event.is_set():
            return
        res = await executor.execute(p, frame)
        label = "تنفيذ" if live_mode else "dry-run"
        print(f"  [{label}] {raw} -> {'ok' if not res.error else res.error}", flush=True)

    try:
        async for chunk in provider.stream(msgs, images=[frame], max_tokens=500):
            if cancel_event.is_set():
                print("  [مقاطعة! توقف الرد]", flush=True)
                break
            buf += chunk
            while "\n" in buf:
                line, buf = buf.split("\n", 1)
                await handle_line(line)
        if buf.strip() and not cancel_event.is_set():
            await handle_line(buf)
    except asyncio.CancelledError:
        speaker.clear()
        executor.release_all()
        raise
    except Exception as exc:
        print(f"  [خطأ من النموذج] {exc}", flush=True)

    summary = " ".join(spoken_parts).strip() or "\n".join(ran_lines[:3])
    history.append((user_text, summary))


async def main_async(args: argparse.Namespace) -> int:
    _load_env()
    cfg = load_config()
    cfg.stt_language = normalize_language(args.language or cfg.stt_language or "ar")

    provider_spec = args.provider or _auto_provider()
    stt_spec = args.stt or _auto_stt()

    if not provider_spec:
        print(
            "لا يوجد نموذج محدد أو مفتاح API في .env.\n"
            "مثال لـ Opus 5.5:\n"
            "  ضع ANTHROPIC_API_KEY أو OPENROUTER_API_KEY في freefall\\.env\n"
            "  وضع GEMINI_API_KEY (مجاني) أو OPENAI_API_KEY أو GROQ_API_KEY لخدمة السمع (STT).",
            file=sys.stderr,
        )
        return 2
    if not stt_spec:
        print(
            "لا توجد خدمة سمع (STT) مضبوطة لتحويل صوتك إلى نص للنموذج.\n"
            "أسهل خيار مجاني للعربي:\n"
            "  ضع GEMINI_API_KEY=... في freefall\\.env (تُستخدم تلقائياً كأذن سمع مجانية)\n"
            "أو حدد --stt openai:gpt-4o-mini-transcribe أو --stt groq:whisper-large-v3-turbo أو --stt whisper-local",
            file=sys.stderr,
        )
        return 2

    provider = get_provider(provider_spec, cfg)
    if stt_spec.startswith("local:") or stt_spec == "local":
        from local_audio import FasterWhisperSTT

        model_name = stt_spec.split(":", 1)[1].strip() if ":" in stt_spec else "large-v3-turbo"
        print(f"جاري تحميل نموذج السمع المحلي ({model_name}) على RTX GPU...", flush=True)
        stt = FasterWhisperSTT(
            model_name or "large-v3-turbo",
            language=cfg.stt_language or "ar",
            device=args.stt_device,
            beam_size=args.beam_size,
        )
    else:
        stt = make_stt(stt_spec, cfg)
    if getattr(stt, "key_missing", False):
        print(f"مفتاح خدمة السمع {stt.name} مفقود! ضعه في .env أو غيّر --stt.", file=sys.stderr)
        return 2

    live_mode = bool(args.live)
    mode_label = "LIVE (تحكم فعلي)" if live_mode else "dry-run (معاينة آمنة)"

    vad_name = args.vad
    if vad_name == "auto":
        try:
            from local_audio import SileroStreamVAD

            vad: Any = SileroStreamVAD(rate=MIC_RATE, hangover_ms=args.hangover_ms, threshold=args.vad_threshold)
            vad_label = f"Silero VAD (ONNX, threshold={args.vad_threshold})"
        except Exception as exc:
            print(f"  [تحذير VAD] تعذّر تشغيل Silero ({exc})، التحويل إلى EnergyVAD...", flush=True)
            vad = EnergyVAD(rate=MIC_RATE, hangover_ms=args.hangover_ms, margin_db=12.0, min_db=-45.0)
            vad_label = "EnergyVAD"
    elif vad_name == "silero":
        from local_audio import SileroStreamVAD

        vad = SileroStreamVAD(rate=MIC_RATE, hangover_ms=args.hangover_ms, threshold=args.vad_threshold)
        vad_label = f"Silero VAD (ONNX, threshold={args.vad_threshold})"
    else:
        vad = EnergyVAD(rate=MIC_RATE, hangover_ms=args.hangover_ms, margin_db=12.0, min_db=-45.0)
        vad_label = "EnergyVAD"

    print("=== Freefall Hands-Free Call (أي نموذج!) ===")
    print(f"العقل (النموذج): {provider.name}")
    print(f"الأذن (السمع):   {stt.name} (لغة: {cfg.stt_language or 'auto'})")
    print(f"كاشف الكلام:     {vad_label}")
    print(f"الصوت (الرد):    {'مكتوم' if args.no_tts else 'Microsoft Naayf (ar-SA, أوفلاين مجاني)'}")
    print(f"الوضع:           {mode_label}")
    print("تكلّم مباشرة بدون أي زر! للمقاطعة تكلّم فوقه أو قل 'وقف/توقف' أو Esc مرتين.\n")

    clock = SessionClock()
    ring = FrameRing(cfg.ring_size)
    display = pick_display(cfg.display)
    cap_backend = make_backend("mss", cfg.exclude_bundle_ids)
    killswitch = KillSwitch()
    exec_backend = make_input_backend(live_mode)
    executor = Executor(exec_backend, clock, killswitch, live=live_mode)

    decider_spec = cfg.decider
    if decider_spec.startswith("openai:") and not cfg.api_key("openai"):
        decider_spec = "local"
    decider = get_decider(decider_spec, cfg)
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

    tts = NaayfTTS()
    speaker = Speaker(device=args.out_device, muted=args.no_tts)
    stop_event = asyncio.Event()
    cancel_turn = asyncio.Event()
    current_task: asyncio.Task | None = None
    history: deque[tuple[str, str]] = deque(maxlen=MAX_HISTORY_TURNS)
    audio_q: asyncio.Queue[bytes] = asyncio.Queue(maxsize=300)
    mic_stream = None

    def cancel_active() -> None:
        cancel_turn.set()
        speaker.clear()
        executor.release_all()
        if current_task is not None and not current_task.done():
            current_task.cancel()

    monitor = UserInputMonitor(
        killswitch,
        on_user_input=None,
        on_kill=lambda: (
            loop.call_soon_threadsafe(cancel_active),
            loop.call_soon_threadsafe(stop_event.set),
            loop.call_soon_threadsafe(print, "\n[KILL SWITCH: Esc x2 - تم الإيقاف]"),
        ),
    ).start()

    capturer.start()
    try:
        if not args.no_tts:
            tts.start()
            speaker.start()

        # Wait for the first frame before accepting commands
        await ring.wait_for(lambda f: True, timeout=2.0)

        if args.no_mic:
            # Offline smoke test path: synthesize one fake utterance
            text = clean_transcript(await stt.transcribe(bytes(MIC_RATE * 2), MIC_RATE))
            if text:
                print(f"أنت: {text}", flush=True)
                cancel_turn.clear()
                await run_turn(
                    text,
                    provider=provider,
                    ring=ring,
                    gate=gate,
                    executor=executor,
                    tts=tts,
                    speaker=speaker,
                    history=history,
                    live_mode=live_mode,
                    no_tts=args.no_tts,
                    cancel_event=cancel_turn,
                )
            return 0

        import sounddevice as sd

        in_rate = _pick_rate(args.in_device, (MIC_RATE, 24_000, 48_000, 44_100), is_input=True)
        blocksize = max(256, in_rate * 30 // 1000)

        def mic_cb(indata, frames, time_info, status):
            raw = bytes(indata)
            pcm = resample_pcm16(raw, in_rate, MIC_RATE) if in_rate != MIC_RATE else raw
            with contextlib.suppress(asyncio.QueueFull):
                loop.call_soon_threadsafe(audio_q.put_nowait, pcm)

        mic_stream = sd.RawInputStream(
            device=args.in_device,
            samplerate=in_rate,
            channels=1,
            dtype="int16",
            blocksize=blocksize,
            callback=mic_cb,
        )
        mic_stream.start()
        print(f"المايك مفتوح ({in_rate} Hz) — تكلّم بالعربي الآن، وأنا أسمعك!\n", flush=True)

        async def listen_loop() -> None:
            nonlocal current_task
            t_start = clock.now()
            while not stop_event.is_set():
                try:
                    pcm = await asyncio.wait_for(audio_q.get(), timeout=0.25)
                except asyncio.TimeoutError:
                    continue
                events = vad.feed(pcm, clock.now() - t_start)
                for ev in events:
                    if ev.kind == "start":
                        # Instant barge-in if user starts speaking while agent talks or acts
                        if speaker.is_playing() or (current_task is not None and not current_task.done()):
                            cancel_active()
                    elif ev.kind == "end":
                        try:
                            raw_text = await stt.transcribe(ev.pcm, MIC_RATE)
                        except Exception as exc:
                            print(f"  [خطأ سمع/STT] {exc}", flush=True)
                            continue
                        text = clean_transcript(raw_text)
                        if not text:
                            continue
                        ms = getattr(stt, "last_ms", 0.0)
                        ms_tag = f" ({ms:.0f} ms)" if ms else ""
                        print(f"\nأنت{ms_tag}: {text}", flush=True)
                        if is_stop(text):
                            print("[إيقاف صوتي!]", flush=True)
                            cancel_active()
                            continue
                        cancel_turn.clear()
                        current_task = asyncio.create_task(
                            run_turn(
                                text,
                                provider=provider,
                                ring=ring,
                                gate=gate,
                                executor=executor,
                                tts=tts,
                                speaker=speaker,
                                history=history,
                                live_mode=live_mode,
                                no_tts=args.no_tts,
                                cancel_event=cancel_turn,
                            )
                        )

        if args.seconds and args.seconds > 0:
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(listen_loop(), timeout=args.seconds)
        else:
            await listen_loop()
    except KeyboardInterrupt:
        print("\n[تم إنهاء المكالمة]")
    finally:
        if mic_stream is not None:
            with contextlib.suppress(Exception):
                mic_stream.stop()
                mic_stream.close()
        cancel_active()
        speaker.close()
        tts.close()
        capturer.stop()
        with contextlib.suppress(Exception):
            monitor.stop()
        executor.release_all()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Freefall hands-free Arabic voice call for ANY model (e.g. Opus 5.5)")
    parser.add_argument("--provider", default="", help="Any Freefall model spec, e.g. anthropic:claude-opus-5.5 or openrouter:anthropic/claude-opus-5.5")
    parser.add_argument("--stt", default="", help="STT spec: local:large-v3-turbo (RTX GPU) | gemini:gemini-3.1-flash-lite | openai:gpt-4o-mini-transcribe | groq:whisper-large-v3-turbo | deepseek:asr | whisper-local")
    parser.add_argument("--stt-device", default="auto", choices=["auto", "cuda", "cpu"], help="Device for local faster-whisper")
    parser.add_argument("--beam-size", type=int, default=1, help="Beam size for local faster-whisper (1=fastest)")
    parser.add_argument("--vad", default="auto", choices=["auto", "silero", "energy"], help="Voice activity detector")
    parser.add_argument("--vad-threshold", type=float, default=0.50, help="Silero speech probability threshold (0..1)")
    parser.add_argument("--language", default="ar", help="Spoken language ISO code (default: ar)")
    parser.add_argument("--hangover-ms", type=int, default=600, help="Pause duration to end an utterance (ms)")
    parser.add_argument("--live", action="store_true", help="Allow real clicks/typing (default: dry-run)")
    parser.add_argument("--no-tts", action="store_true", help="Print replies instead of speaking them aloud")
    parser.add_argument("--no-mic", action="store_true", help="Offline test mode using --stt fake:...")
    parser.add_argument("--in-device", type=int, default=None, help="Microphone device index")
    parser.add_argument("--out-device", type=int, default=None, help="Speaker device index")
    parser.add_argument("--seconds", type=float, default=0, help="Stop after N seconds (0 = until Ctrl+C / Esc x2)")
    parser.add_argument("--list-devices", action="store_true", help="List available audio devices")
    args = parser.parse_args()

    if args.list_devices:
        print_devices()
        return 0
    return asyncio.run(main_async(args))


if __name__ == "__main__":
    raise SystemExit(main())
