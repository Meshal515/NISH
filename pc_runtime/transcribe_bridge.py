"""Python bridge to NISH's native `transcribe-cpp` (Vulkan GPU / CPU) speech engine.

Supports BOTH:
1. High-accuracy offline GGUF models (e.g., Cohere Transcribe Arabic — 11.06% catalog WER).
2. True native streaming GGUF models (e.g., Nemotron Streaming 3.5, Voxtral Mini 4B Realtime)
   with live incremental `stream_feed()` -> `{committed, tentative, full}` and zero re-encoding!
3. Hybrid two-stage streaming + high-accuracy refinement (`HybridTranscribeASR`).
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import json
import os
import shutil
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

import numpy as np

SAMPLE_RATE = 16_000
WORKER_SCRIPT = Path(__file__).resolve().parent / "transcribe_worker.mjs"

DEFAULT_MODEL_DIRS = (
    Path(r"E:\nish_phase1_work\speech_models"),
    Path.home() / ".nish" / "userdata" / "speech" / "models",
)


def find_model_file(filename: str) -> Path | None:
    p = Path(filename)
    if p.is_file():
        return p
    for d in DEFAULT_MODEL_DIRS:
        cand = d / filename
        if cand.is_file():
            return cand
    return None


class TranscribeCppEngine:
    """Thread-safe persistent client for a single `transcribe-cpp` GGUF model on GPU/CPU."""

    def __init__(
        self,
        model_path: str | Path,
        *,
        language: str = "ar",
        backend: str = "auto",
        n_threads: int = 6,
        name: str = "",
        world: Any = None,
    ) -> None:
        resolved = find_model_file(str(model_path))
        if resolved is None:
            raise FileNotFoundError(f"GGUF speech model not found: {model_path}")
        self.model_path = resolved
        self.language = language
        self.backend_req = backend
        self.n_threads = n_threads
        self.world = world
        self._lock = threading.Lock()
        self._executor = concurrent.futures.ThreadPoolExecutor(
            max_workers=1,
            thread_name_prefix=f"pc_runtime.tcpp:{resolved.stem[:14]}",
        )
        self._req_id = 0
        self._proc: subprocess.Popen[bytes] | None = None
        self._decode_gen = 0
        self.load_info: dict[str, Any] = {}
        self.last_ms: float = 0.0
        self.total_decodes: int = 0
        self.supports_streaming: bool = False
        self.backend: str = backend
        self.arch: str = ""
        self.name = name or f"transcribe-cpp:{resolved.stem}"
        self._start_and_load()

    def _start_and_load(self) -> None:
        node = shutil.which("node") or r"C:\Program Files\nodejs\node.exe"
        env = dict(os.environ)
        # Prefer E:\nish_phase1_work\speech_bridge where transcribe-cpp@0.6.0 is installed
        bridge_entry = Path(r"E:\nish_phase1_work\speech_bridge\node_modules\transcribe-cpp\dist\index.js")
        if bridge_entry.is_file():
            env["NISH_TRANSCRIBE_CPP_ENTRY"] = str(bridge_entry)
        self._proc = subprocess.Popen(
            [node, str(WORKER_SCRIPT)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=env,
            creationflags=0x08000000 if os.name == "nt" else 0,
        )
        assert self._proc.stdout is not None
        ready_line = self._proc.stdout.readline().decode("utf-8", errors="replace").strip()
        if not ready_line:
            err = self._proc.stderr.read().decode("utf-8", errors="replace") if self._proc.stderr else ""
            raise RuntimeError(f"transcribe_worker failed to start: {err}")
        ready = json.loads(ready_line)
        if not ready.get("ok"):
            raise RuntimeError(f"transcribe_worker init error: {ready}")

        info = self._rpc(
            {
                "cmd": "load",
                "path": str(self.model_path),
                "backend": self.backend_req,
                "nThreads": self.n_threads,
            }
        )
        if not info.get("ok"):
            raise RuntimeError(f"Failed loading {self.model_path.name}: {info.get('error')}")
        self.load_info = info
        self.backend = str(info.get("backend") or self.backend_req)
        self.arch = str(info.get("arch") or "")
        caps = info.get("capabilities") or {}
        self.supports_streaming = bool(caps.get("supportsStreaming"))
        self.name = f"transcribe-cpp:{self.model_path.stem} ({self.backend})"

    def _rpc(self, req: dict[str, Any], pcm_f32: np.ndarray | None = None) -> dict[str, Any]:
        with self._lock:
            if self._proc is None or self._proc.poll() is not None:
                raise RuntimeError("transcribe_worker process is not running")
            assert self._proc.stdin is not None and self._proc.stdout is not None
            self._req_id += 1
            payload = dict(req)
            payload["id"] = self._req_id
            pcm_bytes = b""
            if pcm_f32 is not None and pcm_f32.size > 0:
                arr = np.ascontiguousarray(pcm_f32, dtype=np.float32)
                pcm_bytes = arr.tobytes()
                payload["pcmBytes"] = len(pcm_bytes)
            else:
                payload["pcmBytes"] = 0
            header = (json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8")
            self._proc.stdin.write(header)
            if pcm_bytes:
                self._proc.stdin.write(pcm_bytes)
            self._proc.stdin.flush()
            line = self._proc.stdout.readline().decode("utf-8", errors="replace").strip()
            if not line:
                stderr_tail = ""
                if self._proc.stderr is not None:
                    try:
                        stderr_tail = self._proc.stderr.read(2000).decode("utf-8", errors="replace")
                    except Exception:
                        pass
                raise RuntimeError(f"transcribe_worker EOF (stderr={stderr_tail!r})")
            return json.loads(line)

    def _vocab_hints(self) -> list[str]:
        if self.world is not None:
            try:
                return list(self.world.hotwords_for_asr(max_terms=14))
            except Exception:
                pass
        return []

    def transcribe_sync(
        self,
        audio_f32: np.ndarray,
        *,
        is_partial: bool = False,
        expected_gen: int | None = None,
        use_vocab: bool = False,
    ) -> tuple[str, float]:
        if audio_f32.size < int(0.12 * SAMPLE_RATE):
            return "", 0.0
        if is_partial and expected_gen is not None and expected_gen != self._decode_gen:
            return "", 0.0
        t0 = time.perf_counter()
        req: dict[str, Any] = {"cmd": "transcribe", "language": self.language}
        if use_vocab:
            vocab = self._vocab_hints()
            if vocab:
                req["vocabulary"] = vocab
        res = self._rpc(req, audio_f32)
        ms = (time.perf_counter() - t0) * 1000.0
        if not res.get("ok"):
            raise RuntimeError(f"transcribe error: {res.get('error')}")
        self.last_ms = ms
        self.total_decodes += 1
        return str(res.get("text") or "").strip(), ms

    async def transcribe(self, audio_f32: np.ndarray, *, is_partial: bool = False) -> tuple[str, float]:
        if not is_partial:
            self._decode_gen += 1
        gen = self._decode_gen
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(
            self._executor,
            lambda: self.transcribe_sync(audio_f32, is_partial=is_partial, expected_gen=gen),
        )

    # --- Native Streaming API (for Nemotron Streaming 3.5, Voxtral Mini 4B Realtime) ---

    def stream_begin_sync(self, *, use_vocab: bool = False) -> dict[str, Any]:
        req: dict[str, Any] = {"cmd": "stream_begin", "language": self.language}
        if use_vocab:
            vocab = self._vocab_hints()
            if vocab:
                req["vocabulary"] = vocab
        res = self._rpc(req)
        if not res.get("ok"):
            raise RuntimeError(f"stream_begin error: {res.get('error')}")
        return res

    def stream_feed_sync(self, chunk_f32: np.ndarray) -> dict[str, Any]:
        res = self._rpc({"cmd": "stream_feed"}, chunk_f32)
        if not res.get("ok"):
            raise RuntimeError(f"stream_feed error: {res.get('error')}")
        return res

    def stream_finish_sync(self) -> dict[str, Any]:
        res = self._rpc({"cmd": "stream_finish"})
        if not res.get("ok"):
            raise RuntimeError(f"stream_finish error: {res.get('error')}")
        self.total_decodes += 1
        return res

    def stream_reset_sync(self) -> None:
        try:
            self._rpc({"cmd": "stream_reset"})
        except Exception:
            pass

    async def stream_begin(self) -> dict[str, Any]:
        return await asyncio.get_running_loop().run_in_executor(self._executor, self.stream_begin_sync)

    async def stream_feed(self, chunk_f32: np.ndarray) -> dict[str, Any]:
        return await asyncio.get_running_loop().run_in_executor(
            self._executor, lambda: self.stream_feed_sync(chunk_f32)
        )

    async def stream_finish(self) -> dict[str, Any]:
        return await asyncio.get_running_loop().run_in_executor(self._executor, self.stream_finish_sync)

    async def stream_reset(self) -> None:
        await asyncio.get_running_loop().run_in_executor(self._executor, self.stream_reset_sync)

    def info(self) -> dict[str, Any]:
        return self._rpc({"cmd": "info"})

    def close(self) -> None:
        if self._proc is not None:
            try:
                self._rpc({"cmd": "quit"})
            except Exception:
                pass
            try:
                self._proc.terminate()
                self._proc.wait(timeout=2)
            except Exception:
                try:
                    self._proc.kill()
                except Exception:
                    pass
            self._proc = None
        self._executor.shutdown(wait=False)
