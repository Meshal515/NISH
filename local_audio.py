"""Local RTX GPU Arabic speech stack for Freefall Windows Call Mode.

Provides:
- add_cuda_dll_paths(): registers pip-installed nvidia-*-cu12 DLL folders on Windows.
- SileroStreamVAD: streaming neural Silero VAD (via faster-whisper's bundled ONNX
  model on onnxruntime — no PyTorch required). Ignores keyboard clicks, fans and
  breathing while keeping a pre-roll buffer so the first syllable is never cut.
- FasterWhisperSTT: fast local CUDA transcription using large-v3-turbo (or any
  Whisper model), directly from PCM16LE bytes in memory with zero temp files.
"""

from __future__ import annotations

import os
import site
import sys
import time
from collections import deque
from dataclasses import dataclass
from pathlib import Path

import numpy as np

SAMPLE_RATE = 16_000
SILERO_WINDOW = 512  # 32 ms at 16 kHz — exact Silero v5/v6 window size

_AR_HALLUCINATIONS = (
    "اشتركوا في القناة",
    "ترجمة نانسي",
    "شكراً للمشاهدة",
    "شكرا للمشاهدة",
    "لا تنسوا الاشتراك",
    "الموسيقى",
)


def add_cuda_dll_paths() -> list[str]:
    """Ensure pip-installed CUDA 12 / cuDNN DLLs are discoverable on Windows."""
    if sys.platform != "win32":
        return []
    added: list[str] = []
    roots = [Path(sys.prefix) / "Lib" / "site-packages"]
    for p in site.getsitepackages():
        rp = Path(p)
        if rp not in roots:
            roots.append(rp)
    subpaths = (
        ("nvidia", "cublas", "bin"),
        ("nvidia", "cudnn", "bin"),
        ("nvidia", "cuda_nvrtc", "bin"),
        ("nvidia", "cuda_runtime", "bin"),
    )
    for root in roots:
        for sub in subpaths:
            d = root.joinpath(*sub)
            if d.is_dir():
                s = str(d)
                if s not in added:
                    added.append(s)
                    try:
                        os.add_dll_directory(s)
                    except OSError:
                        pass
                    if s not in os.environ.get("PATH", ""):
                        os.environ["PATH"] = s + os.pathsep + os.environ.get("PATH", "")
    return added


@dataclass
class VADSegmentEvent:
    kind: str  # "start" | "end"
    pcm: bytes = b""
    t: float = 0.0
    prob: float = 0.0


def _preprocess_audio(audio: np.ndarray) -> np.ndarray:
    """Remove DC/sub-bass drift and auto-gain quiet Arabic speech cleanly."""
    if audio.size < 160:
        return audio
    # Remove DC offset + apply gentle RMS/peak auto-gain (preserves warm 100-400 Hz Arabic voices!).
    out = audio - np.mean(audio)
    rms = float(np.sqrt(np.mean(out * out)))
    peak = float(np.max(np.abs(out)))
    if rms > 0.003 and peak > 0.012:
        gain = min(8.0, 0.14 / rms, 0.92 / peak)
        if gain > 1.05:
            out = np.clip(out * gain, -0.98, 0.98)
    return out


class SileroStreamVAD:
    """Streaming neural Voice Activity Detector using Silero VAD ONNX."""

    def __init__(
        self,
        *,
        rate: int = SAMPLE_RATE,
        threshold: float = 0.45,
        end_threshold: float = 0.30,
        start_ms: int = 64,
        hangover_ms: int = 360,
        pre_roll_ms: int = 380,
        max_utterance_s: float = 20.0,
    ):
        if rate != SAMPLE_RATE:
            raise ValueError(f"SileroStreamVAD expects {SAMPLE_RATE} Hz audio, got {rate}")
        self.rate = rate
        self.threshold = threshold
        self.end_threshold = end_threshold
        self.start_frames = max(1, round(start_ms / 32))
        self.hangover_frames = max(1, round(hangover_ms / 32))
        self.pre_roll_frames = max(1, round(pre_roll_ms / 32))
        self.max_samples = int(max_utterance_s * rate)

        from faster_whisper.vad import get_vad_model

        self._model = get_vad_model()
        self._pending = bytearray()
        self._pre_roll: deque[bytes] = deque(maxlen=self.pre_roll_frames)
        self._buf = bytearray()
        self._active = False
        self._speech_run = 0
        self._silence_run = 0
        self.last_prob = 0.0
        self._reset_state()

    def _reset_state(self) -> None:
        # The bundled batch wrapper resets its LSTM on every call. Keep each
        # microphone stream's recurrent state and the preceding 4 ms locally.
        self._h = np.zeros((1, 1, 128), dtype=np.float32)
        self._c = np.zeros_like(self._h)
        self._window = np.zeros((1, 64 + SILERO_WINDOW), dtype=np.float32)

    def _score_window(self, pcm_512: bytes) -> float:
        self._window[0, :64] = self._window[0, -64:]
        self._window[0, 64:] = np.frombuffer(pcm_512, dtype=np.int16) / 32768.0
        out, self._h, self._c = self._model.session.run(None, {"input": self._window, "h": self._h, "c": self._c})
        return float(out.reshape(-1)[-1])

    def provisional(self):
        """Start decoding after 128 ms of quiet. A resumed phrase invalidates its candidate."""
        if self._active and self._silence_run >= 4:
            return bytes(self._buf)
        return None

    def feed(self, pcm: bytes, t: float = 0.0) -> list[VADSegmentEvent]:
        events: list[VADSegmentEvent] = []
        self._pending.extend(pcm)
        win_bytes = SILERO_WINDOW * 2
        while len(self._pending) >= win_bytes:
            chunk = bytes(self._pending[:win_bytes])
            del self._pending[:win_bytes]
            prob = self._score_window(chunk)
            self.last_prob = prob

            if not self._active:
                self._pre_roll.append(chunk)
                if prob >= self.threshold:
                    self._speech_run += 1
                    if self._speech_run >= self.start_frames:
                        self._active = True
                        self._silence_run = 0
                        self._buf = bytearray(b"".join(self._pre_roll))
                        self._pre_roll.clear()
                        events.append(VADSegmentEvent("start", t=t, prob=prob))
                else:
                    self._speech_run = 0
            else:
                self._buf.extend(chunk)
                if prob < self.end_threshold:
                    self._silence_run += 1
                else:
                    self._silence_run = 0

                too_long = (len(self._buf) // 2) >= self.max_samples
                if self._silence_run >= self.hangover_frames or too_long:
                    out_pcm = bytes(self._buf)
                    self._buf.clear()
                    self._active = False
                    self._speech_run = 0
                    self._silence_run = 0
                    self._reset_state()
                    events.append(VADSegmentEvent("end", pcm=out_pcm, t=t, prob=prob))
        return events


def _looks_like_hallucination(text: str, duration_s: float) -> bool:
    clean = text.strip(" .،!؟…")
    if not clean:
        return True
    if duration_s < 1.2 and any(h in clean for h in _AR_HALLUCINATIONS):
        return True
    return False


class FasterWhisperSTT:
    """Drop-in Freefall STT backend backed by local faster-whisper on CUDA."""

    def __init__(
        self,
        model_name: str = "large-v3-turbo",
        *,
        language: str = "ar",
        device: str = "auto",
        compute_type: str = "auto",
        beam_size: int = 1,
        initial_prompt: str = (
            "اللهجة السعودية: خش على المجلد، افتح ملفاتي، رح للموقع، شغل يوتيوب، علمني كيف، ارخ الصوت، قيت هب، GitHub، أخف الماوس، المؤشر، بلندر، Chrome."
        ),
    ):
        add_cuda_dll_paths()
        from faster_whisper import WhisperModel

        self.model_name = model_name or "large-v3-turbo"
        self.language = language or "ar"
        self.beam_size = beam_size
        self.initial_prompt = initial_prompt
        self.last_ms = 0.0
        self.key_missing = False

        if device == "auto":
            try:
                ct = "float16" if compute_type == "auto" else compute_type
                self._model = WhisperModel(self.model_name, device="cuda", compute_type=ct)
                self.device = "cuda"
                self.compute_type = ct
            except Exception as exc:
                print(f"  [تحذير CUDA] تعذّر تحميل CUDA ({exc})، التحويل إلى CPU...", file=sys.stderr, flush=True)
                ct = "int8" if compute_type == "auto" else compute_type
                self._model = WhisperModel(self.model_name, device="cpu", compute_type=ct)
                self.device = "cpu"
                self.compute_type = ct
        else:
            ct = ("float16" if device == "cuda" else "int8") if compute_type == "auto" else compute_type
            self._model = WhisperModel(self.model_name, device=device, compute_type=ct)
            self.device = device
            self.compute_type = ct

        self.name = f"local-whisper:{self.model_name} ({self.device}/{self.compute_type})"
        # Warm CUDA kernels once so the very first spoken phrase is instant (~200 ms).
        try:
            dummy = np.zeros(SAMPLE_RATE // 2, dtype=np.float32)
            list(self._model.transcribe(dummy, language=self.language, beam_size=1, vad_filter=False)[0])
        except Exception:
            pass

    def _transcribe_sync(self, pcm: bytes, rate: int) -> str:
        if not pcm:
            return ""
        if rate != SAMPLE_RATE:
            from freefall.live.base import resample_pcm16

            pcm = resample_pcm16(pcm, rate, SAMPLE_RATE)
        audio = np.frombuffer(pcm[: len(pcm) // 2 * 2], dtype=np.int16).astype(np.float32) / 32768.0
        duration_s = len(audio) / SAMPLE_RATE
        if duration_s < 0.16:
            return ""
        audio = _preprocess_audio(audio)

        t0 = time.perf_counter()
        segments, _info = self._model.transcribe(
            audio,
            language=self.language if self.language != "auto" else None,
            beam_size=self.beam_size,
            best_of=1,
            without_timestamps=True,
            temperature=0.0,
            no_speech_threshold=0.55,
            condition_on_previous_text=False,
            vad_filter=False,
            initial_prompt=self.initial_prompt,
        )
        text = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
        self.last_ms = (time.perf_counter() - t0) * 1000
        if _looks_like_hallucination(text, duration_s):
            return ""
        return text

    async def transcribe(self, pcm: bytes, rate: int = SAMPLE_RATE) -> str:
        import asyncio

        return await asyncio.to_thread(self._transcribe_sync, pcm, rate)
