"""Real Windows WASAPI Loopback + Adaptive NLMS Acoustic Echo Cancellation (AEC).

Prevents the runtime from hearing itself (Agent TTS) or system/browser/YouTube audio
on an open microphone, while preserving real user Double-Talk / Barge-In:
- Captures real system playback via `pyaudiowpatch` WASAPI Loopback on the active
  default Windows output device, resampled cleanly to 16 kHz mono float32.
- Estimates speaker-to-mic acoustic lag (0..160ms) via normalized cross-correlation.
- Runs a fast vectorized block-NLMS adaptive filter (<0.6ms per 32ms frame) with
  Geigel/correlation Double-Talk Detector (DTD) so user speech never corrupts weights.
- Applies smooth residual echo suppression when correlated far-end echo dominates,
  while passing uncorrelated near-end user speech cleanly to Silero VAD.
"""

from __future__ import annotations

import threading
import time
from collections import deque
from dataclasses import dataclass
from typing import Any

import numpy as np

SAMPLE_RATE = 16_000


def _resample_float32(samples: np.ndarray, src_rate: int, dst_rate: int = SAMPLE_RATE) -> np.ndarray:
    if src_rate == dst_rate or samples.size == 0:
        return samples.astype(np.float32, copy=False)
    n_out = max(1, int(round(samples.size * dst_rate / float(src_rate))))
    x_old = np.linspace(0.0, 1.0, samples.size, endpoint=False, dtype=np.float32)
    x_new = np.linspace(0.0, 1.0, n_out, endpoint=False, dtype=np.float32)
    return np.interp(x_new, x_old, samples).astype(np.float32)


class WasapiLoopbackCapture:
    """Captures Windows system playback audio via WASAPI Loopback into a 16kHz float32 ring."""

    def __init__(self, *, max_seconds: float = 2.0) -> None:
        self._max_samples = int(max_seconds * SAMPLE_RATE)
        self._lock = threading.Lock()
        self._ring = np.zeros(self._max_samples, dtype=np.float32)
        self._write_pos = 0
        self._total_written = 0
        self._running = False
        self._thread: threading.Thread | None = None
        self.device_name: str = ""
        self.native_rate: int = 0
        self.native_channels: int = 0
        self.last_rms: float = 0.0
        self.error: str = ""

    def start(self) -> bool:
        if self._running:
            return True
        self._running = True
        self.error = ""
        ready = threading.Event()

        def _worker() -> None:
            pa = None
            stream = None
            try:
                import pyaudiowpatch as pyaudio

                pa = pyaudio.PyAudio()
                wasapi_info = pa.get_host_api_info_by_type(pyaudio.paWASAPI)
                default_speakers = pa.get_device_info_by_index(wasapi_info["defaultOutputDevice"])
                loopback = None
                all_loopbacks = list(pa.get_loopback_device_info_generator())
                if not default_speakers.get("isLoopbackDevice", False):
                    sp_name = str(default_speakers.get("name") or "").lower()
                    sp_stem = sp_name.split("(")[0].strip()
                    # 1. Exact/substring match against Windows default output speaker
                    for dev in all_loopbacks:
                        dname = str(dev.get("name") or "").lower()
                        if sp_name and (sp_name in dname or (len(sp_stem) >= 4 and sp_stem in dname)):
                            loopback = dev
                            break
                    # 2. Fallback: pick first real playback/speaker loopback (NEVER a Microphone virtual loopback!)
                    if loopback is None:
                        for dev in all_loopbacks:
                            dname = str(dev.get("name") or "").lower()
                            if "microphone" not in dname and "mic (" not in dname:
                                loopback = dev
                                break
                else:
                    loopback = default_speakers

                if loopback is None and all_loopbacks:
                    loopback = all_loopbacks[0]
                if loopback is None:
                    self.error = "no_wasapi_loopback_device"
                    ready.set()
                    return

                self.device_name = str(loopback["name"])
                self.native_rate = int(loopback["defaultSampleRate"])
                self.native_channels = max(1, int(loopback["maxInputChannels"]))
                frames_per_buf = max(256, int(self.native_rate * 0.02))  # ~20ms blocks

                def _cb(in_data, _frame_count, _time_info, _status):
                    if not self._running:
                        return (None, pyaudio.paComplete)
                    arr = np.frombuffer(in_data, dtype=np.float32)
                    if self.native_channels > 1:
                        n_frames = arr.size // self.native_channels
                        arr = arr[: n_frames * self.native_channels].reshape(n_frames, self.native_channels).mean(axis=1)
                    mono16 = _resample_float32(arr, self.native_rate, SAMPLE_RATE)
                    self.push_reference(mono16)
                    return (None, pyaudio.paContinue)

                stream = pa.open(
                    format=pyaudio.paFloat32,
                    channels=self.native_channels,
                    rate=self.native_rate,
                    input=True,
                    input_device_index=int(loopback["index"]),
                    frames_per_buffer=frames_per_buf,
                    stream_callback=_cb,
                )
                stream.start_stream()
                ready.set()
                while self._running and stream.is_active():
                    time.sleep(0.05)
            except Exception as exc:
                self.error = f"{type(exc).__name__}: {exc}"
                ready.set()
            finally:
                if stream is not None:
                    try:
                        stream.stop_stream()
                        stream.close()
                    except Exception:
                        pass
                if pa is not None:
                    try:
                        pa.terminate()
                    except Exception:
                        pass

        self._thread = threading.Thread(target=_worker, name="pc_runtime.wasapi_loopback", daemon=True)
        self._thread.start()
        ready.wait(timeout=2.0)
        return not bool(self.error)

    def push_reference(self, samples_16k: np.ndarray) -> None:
        """Push 16kHz float32 reference audio (used by loopback callback or tests/TTS injection)."""
        n = samples_16k.size
        if n == 0:
            return
        rms = float(np.sqrt(np.mean(samples_16k * samples_16k)))
        self.last_rms = rms
        with self._lock:
            if n >= self._max_samples:
                self._ring[:] = samples_16k[-self._max_samples :]
                self._write_pos = 0
            else:
                end = self._write_pos + n
                if end <= self._max_samples:
                    self._ring[self._write_pos : end] = samples_16k
                    self._write_pos = end % self._max_samples
                else:
                    first = self._max_samples - self._write_pos
                    self._ring[self._write_pos :] = samples_16k[:first]
                    rem = n - first
                    self._ring[:rem] = samples_16k[first:]
                    self._write_pos = rem
            self._total_written += n

    def read_recent(self, n_samples: int) -> np.ndarray:
        """Return the most recent `n_samples` of 16kHz playback reference."""
        n = min(n_samples, self._max_samples)
        with self._lock:
            pos = self._write_pos
            if pos >= n:
                return self._ring[pos - n : pos].copy()
            first = n - pos
            return np.concatenate((self._ring[self._max_samples - first :], self._ring[:pos]))

    def stop(self) -> None:
        self._running = False


@dataclass(slots=True)
class AECMetrics:
    mic_rms: float
    ref_rms: float
    out_rms: float
    erle_db: float
    correlation: float
    double_talk: bool
    echo_suppressed: bool
    estimated_lag_samples: int


class AdaptiveEchoCanceller:
    """Real-time NLMS Adaptive Echo Canceller + Acoustic Lag Tracker + Double-Talk Detector.

    Processes 16kHz float32 blocks (e.g. 512 samples = 32ms) in <0.6ms using vectorized numpy.
    """

    def __init__(
        self,
        *,
        filter_taps: int = 256,
        step_size: float = 0.35,
        max_lag_samples: int = 2400,  # up to 150ms acoustic+buffer delay at 16kHz
        eps: float = 1e-5,
    ) -> None:
        self.filter_taps = filter_taps
        self.step_size = step_size
        self.max_lag_samples = max_lag_samples
        self.eps = eps
        self._weights = np.zeros(filter_taps, dtype=np.float32)
        self._lag_samples: int = 0
        self._tts_active: bool = False
        self._tts_end_ts: float = 0.0
        self._frame_count: int = 0
        self._erle_history: deque[float] = deque(maxlen=60)
        self.last_metrics = AECMetrics(0.0, 0.0, 0.0, 0.0, 0.0, False, False, 0)

    def set_tts_active(self, active: bool) -> None:
        self._tts_active = active
        if not active:
            self._tts_end_ts = time.perf_counter()

    @property
    def tts_active_or_tail(self) -> bool:
        return self._tts_active or (time.perf_counter() - self._tts_end_ts) < 0.22

    def reset(self) -> None:
        self._weights.fill(0.0)
        self._lag_samples = 0
        self._erle_history.clear()

    def _estimate_lag(self, mic: np.ndarray, ref_window: np.ndarray) -> int:
        """FFT cross-correlation delay estimator between far-end reference window and current mic block."""
        n = mic.size
        m = ref_window.size
        if m <= n + 16:
            return 0
        # Compute cross-correlation via FFT (fast O(M log M), ~0.12ms for M=4096)
        fft_len = 1 << (m + n - 1).bit_length()
        # Reverse mic for correlation with ref_window
        R = np.fft.rfft(ref_window, n=fft_len)
        M = np.fft.rfft(mic, n=fft_len)
        corr = np.fft.irfft(R * np.conj(M), n=fft_len)
        # Valid positive lags where ref precedes mic: ref[m - n - lag : m - lag] aligns with mic[0:n]
        max_lag = min(self.max_lag_samples, m - n)
        best_lag = self._lag_samples
        best_val = 0.0
        # Evaluate lags in [0, max_lag]
        # In FFT correlation of R with conj(M), index k corresponds to ref starting at k aligning with mic[0]
        # So lag = (m - n) - k  =>  k = (m - n) - lag
        base = m - n
        if base <= 0:
            return 0
        lo = max(0, base - max_lag)
        seg = np.abs(corr[lo : base + 1])
        if seg.size == 0:
            return 0
        idx = int(np.argmax(seg))
        best_val = float(seg[idx])
        denom = float(np.linalg.norm(mic) * np.linalg.norm(ref_window[lo + idx : lo + idx + n]) + 1e-8)
        norm_corr = best_val / denom
        if norm_corr >= 0.30:
            best_lag = base - (lo + idx)
        return max(0, min(max_lag, best_lag))

    def process_block(self, mic_block: np.ndarray, ref_history: np.ndarray) -> tuple[np.ndarray, AECMetrics]:
        """Cancel far-end echo from `mic_block` (float32, 16kHz) using recent `ref_history`."""
        self._frame_count += 1
        mic = mic_block.astype(np.float32, copy=False)
        n = mic.size
        mic_rms = float(np.sqrt(np.mean(mic * mic))) if n else 0.0

        needed = n + self.filter_taps + self.max_lag_samples
        if ref_history.size < needed:
            pad = np.zeros(needed - ref_history.size, dtype=np.float32)
            ref_hist = np.concatenate((pad, ref_history.astype(np.float32, copy=False)))
        else:
            ref_hist = ref_history[-needed:].astype(np.float32, copy=False)

        ref_tail = ref_hist[-(n + self.max_lag_samples) :]
        ref_rms = float(np.sqrt(np.mean(ref_tail[-n:] * ref_tail[-n:]))) if n else 0.0

        # If speaker/system audio is silent, pass microphone through untouched!
        if ref_rms < 0.0025 and not self.tts_active_or_tail:
            metrics = AECMetrics(mic_rms, ref_rms, mic_rms, 0.0, 0.0, False, False, self._lag_samples)
            self.last_metrics = metrics
            return mic.copy(), metrics

        # Periodically track acoustic lag when far-end is active
        if ref_rms >= 0.005 and (self._frame_count % 4 == 1 or self._lag_samples == 0):
            self._lag_samples = self._estimate_lag(mic, ref_tail)

        # Slice lag-aligned reference segment of length (n + filter_taps - 1)
        end_idx = ref_hist.size - self._lag_samples
        start_idx = end_idx - (n + self.filter_taps - 1)
        if start_idx < 0:
            start_idx = 0
            end_idx = n + self.filter_taps - 1
        x_seg = ref_hist[start_idx:end_idx]
        if x_seg.size < n + self.filter_taps - 1:
            x_seg = np.pad(x_seg, (n + self.filter_taps - 1 - x_seg.size, 0))

        # Vectorized Hankel/Toeplitz sliding window matrix X: shape (n, filter_taps)
        # Row i holds [x[i + L - 1], ..., x[i]] so X @ w predicts echo at sample i!
        from numpy.lib.stride_tricks import sliding_window_view

        X = sliding_window_view(x_seg, self.filter_taps)[:, ::-1]  # shape (n, filter_taps)
        if X.shape[0] > n:
            X = X[:n]

        # Predict echo with current adaptive filter weights
        echo_est = X @ self._weights
        err = mic - echo_est

        # Compute correlation between mic and aligned far-end + double-talk detection
        ref_aligned = X[:, 0]
        denom = float(np.linalg.norm(mic) * np.linalg.norm(ref_aligned) + 1e-8)
        raw_corr = abs(float(np.dot(mic, ref_aligned))) / denom
        est_corr = abs(float(np.dot(mic, echo_est))) / float(np.linalg.norm(mic) * np.linalg.norm(echo_est) + 1e-8)
        corr = max(raw_corr, est_corr)

        err_rms = float(np.sqrt(np.mean(err * err)))
        echo_rms = float(np.sqrt(np.mean(echo_est * echo_est)))

        # Double-Talk Detector (DTD):
        # Real near-field user speaking into desk mic over monitor/speaker playback produces
        # substantially stronger uncorrelated residual energy than room-reverb echo leakage.
        double_talk = (
            (err_rms > max(0.038, 1.35 * ref_rms) and corr < 0.34)
            or (err_rms > max(0.055, 1.80 * echo_rms) and corr < 0.45)
        )

        # Block-NLMS adaptive weight update (paused during strong double-talk to avoid divergence!)
        if ref_rms >= 0.003 and not double_talk:
            # 2 fast sub-block updates per 32ms frame for rapid convergence (<150ms)
            half = n // 2
            for s0, s1 in ((0, half), (half, n)):
                Xs = X[s0:s1]
                ms = mic[s0:s1]
                es = ms - (Xs @ self._weights)
                norm = float(np.sum(Xs * Xs)) / max(1, s1 - s0) + self.eps
                grad = (Xs.T @ es) / max(1, s1 - s0)
                self._weights = np.clip(self._weights + (self.step_size / norm) * grad, -4.0, 4.0)
            echo_est = X @ self._weights
            err = mic - echo_est
            err_rms = float(np.sqrt(np.mean(err * err)))

        # Residual Echo Suppression (RES) when playback echo (TTS or YouTube) is active and user is NOT double-talking
        echo_suppressed = False
        out = err
        if not double_talk and (ref_rms >= 0.004 or self.tts_active_or_tail):
            ratio = err_rms / (mic_rms + 1e-7)
            speaker_bleed_band = (ref_rms >= 0.008 and err_rms < max(0.036, 1.25 * ref_rms))
            if corr >= 0.24 or speaker_bleed_band or (self.tts_active_or_tail and err_rms < 0.042) or ratio < 0.65:
                # Smooth residual echo gate that prevents room-reverb TTS/YouTube audio from triggering Silero VAD
                gain = 0.015 if (self.tts_active_or_tail or speaker_bleed_band) else max(0.02, min(0.25, (1.0 - corr) * 0.35))
                out = err * gain
                echo_suppressed = True

        out_rms = float(np.sqrt(np.mean(out * out)))
        erle_db = 20.0 * float(np.log10((mic_rms + 1e-7) / (out_rms + 1e-7))) if mic_rms > 0.002 else 0.0
        if ref_rms >= 0.005 and not double_talk:
            self._erle_history.append(erle_db)

        metrics = AECMetrics(
            mic_rms=round(mic_rms, 5),
            ref_rms=round(ref_rms, 5),
            out_rms=round(out_rms, 5),
            erle_db=round(erle_db, 2),
            correlation=round(corr, 3),
            double_talk=double_talk,
            echo_suppressed=echo_suppressed,
            estimated_lag_samples=self._lag_samples,
        )
        self.last_metrics = metrics
        return np.clip(out, -0.99, 0.99).astype(np.float32), metrics

    def summary(self) -> dict[str, Any]:
        avg_erle = round(float(np.mean(self._erle_history)), 2) if self._erle_history else 0.0
        m = self.last_metrics
        return {
            "avg_erle_db": avg_erle,
            "lag_ms": round(m.estimated_lag_samples * 1000.0 / SAMPLE_RATE, 1),
            "tts_active": self._tts_active,
            "last_mic_rms": m.mic_rms,
            "last_ref_rms": m.ref_rms,
            "last_out_rms": m.out_rms,
            "last_corr": m.correlation,
            "double_talk": m.double_talk,
            "echo_suppressed": m.echo_suppressed,
        }
