"""Fair Head-to-Head Arabic ASR Architecture Benchmark on NVIDIA GeForce RTX 4060.

Compares ALL 4 candidate engines fairly on identical audio sets with ZERO prompt leakage:
1. faster-whisper large-v3-turbo (CUDA int8_float16) — baseline
2. Nemotron Streaming 3.5 (0.6B Q8_0 GGUF, Vulkan RTX 4060) — BOTH offline AND native streaming!
3. Cohere Transcribe Arabic (07-2026 Q8_0 GGUF, Vulkan RTX 4060) — highest catalog Arabic accuracy
4. Voxtral Mini 4B Realtime (2602 Q8_0 GGUF, Vulkan RTX 4060) — BOTH offline AND native streaming!

Evaluates two independent datasets:
- Dataset A (`indep_20`): Exact 20 independent Arabic clips from `runs/indep_ar/` (apples-to-apples).
- Dataset B (`scenario_16`): 16 real-world Saudi & bilingual code-switched user scenario clips
  (YouTube, GitHub, After Effects, عبدالله ريفيوز, contrast/negation, media controls, unseen phrasings).

Measures for EVERY engine:
- Raw WER (%) & Post-ContextCorrector WER (%) & CER (%)
- Warm Inference Latency (P50 / P95 / P99 / Mean) & Real-Time Factor (RTF)
- Native Streaming: Time-to-First-Partial (TTFP), per-chunk step ms, Finalize tail ms
- Load + Warmup ms, Process RSS (MB), and GPU VRAM delta (MB)
"""

from __future__ import annotations

import io
import json
import os
import statistics
import sys
import time
import wave
from pathlib import Path
from typing import Any

import numpy as np
import psutil

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from pc_runtime.audio_pipeline import NaayfSpeaker, SerializedWhisperGPU
from pc_runtime.benchmark_baseline import (
    INDEPENDENT_AR_SET,
    gpu_vram_mb,
    process_tree_rss_mb,
    summarize,
    word_error_rate,
)
from pc_runtime.context_corrector import ContextCorrector
from pc_runtime.transcribe_bridge import TranscribeCppEngine, find_model_file
from pc_runtime.world_state import WorldState, levenshtein, normalize_text

SAMPLE_RATE = 16_000

SCENARIO_AR_SET: list[str] = [
    "افتح يوتيوب",
    "تسمعني",
    "شغل فيديو عبدالله ريفيوز",
    "لا اقصد فيديو ثاني",
    "ارخ الصوت شوي",
    "وقف الفيديو",
    "افتح قيت هب",
    "هل افتر افكتس مثبت عندي",
    "وطي حس المقطع شويه",
    "لا مو هذا حط غيره",
    "صوتي واصل الحين",
    "خش على اليوتيوب بدون صوت",
    "لا تفتح قيت هب",
    "ارفع صوت الفيديو شوي",
    "وش البرامج المفتوحه عندي",
    "شوف لي لو بلندر موجود بجهازي",
]


def char_error_rate(ref: str, hyp: str) -> float:
    r = normalize_text(ref).replace(" ", "")
    h = normalize_text(hyp).replace(" ", "")
    if not r:
        return 0.0 if not h else 1.0
    return levenshtein(r, h) / float(len(r))


def _load_or_synth_datasets() -> tuple[list[tuple[str, np.ndarray]], list[tuple[str, np.ndarray]]]:
    indep_dir = ROOT / "runs" / "indep_ar"
    ds_a: list[tuple[str, np.ndarray]] = []
    for i, ref in enumerate(INDEPENDENT_AR_SET):
        p = indep_dir / f"clip_{i:02d}.pcm"
        pcm = np.fromfile(p, dtype=np.int16).astype(np.float32) / 32768.0
        ds_a.append((ref, pcm))

    scen_dir = ROOT / "runs" / "scenario_ar"
    scen_dir.mkdir(parents=True, exist_ok=True)
    ds_b: list[tuple[str, np.ndarray]] = []
    speaker: NaayfSpeaker | None = None
    try:
        for i, ref in enumerate(SCENARIO_AR_SET):
            p = scen_dir / f"scen_{i:02d}.pcm"
            if p.is_file() and p.stat().st_size > 1600:
                pcm = np.fromfile(p, dtype=np.int16).astype(np.float32) / 32768.0
            else:
                if speaker is None:
                    speaker = NaayfSpeaker()
                wav_b = speaker.synthesize_wav(ref)
                with wave.open(io.BytesIO(wav_b), "rb") as wf:
                    sr = wf.getframerate()
                    ch = wf.getnchannels()
                    raw = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
                if ch > 1:
                    raw = raw.reshape(-1, ch).mean(axis=1).astype(np.int16)
                arr = raw.astype(np.float32) / 32768.0
                if sr != SAMPLE_RATE:
                    n_out = max(1, int(round(arr.size * SAMPLE_RATE / float(sr))))
                    arr = np.interp(
                        np.linspace(0.0, 1.0, n_out, endpoint=False),
                        np.linspace(0.0, 1.0, arr.size, endpoint=False),
                        arr,
                    ).astype(np.float32)
                # Add clean 160ms silence padding head+tail like real VAD output
                pad = np.zeros(int(0.16 * SAMPLE_RATE), dtype=np.float32)
                pcm = np.concatenate((pad, arr, pad)).astype(np.float32)
                np.clip(pcm * 32767.0, -32768, 32767).astype(np.int16).tofile(p)
            ds_b.append((ref, pcm))
    finally:
        if speaker is not None:
            speaker.close()
    return ds_a, ds_b


def _eval_offline(
    fn,
    dataset: list[tuple[str, np.ndarray]],
    corrector: ContextCorrector,
) -> dict[str, Any]:
    lat_ms: list[float] = []
    rtfs: list[float] = []
    raw_ed, raw_tot = 0, 0
    corr_ed, corr_tot = 0, 0
    raw_cers: list[float] = []
    samples: list[dict[str, Any]] = []
    for ref, pcm in dataset:
        dur_s = pcm.size / float(SAMPLE_RATE)
        hyp, ms = fn(pcm)
        corr = corrector.correct(hyp).corrected
        r_e, r_n = word_error_rate(ref, hyp)
        c_e, c_n = word_error_rate(ref, corr)
        rw = r_e / float(max(1, r_n))
        cw = c_e / float(max(1, c_n))
        rc = char_error_rate(ref, hyp)
        lat_ms.append(ms)
        rtfs.append((ms / 1000.0) / max(0.05, dur_s))
        raw_ed += r_e
        raw_tot += r_n
        corr_ed += c_e
        corr_tot += c_n
        raw_cers.append(rc)
        samples.append(
            {
                "ref": ref,
                "hyp": hyp,
                "corrected": corr,
                "ms": round(ms, 1),
                "dur_s": round(dur_s, 2),
                "raw_wer": round(rw, 3),
                "corr_wer": round(cw, 3),
            }
        )
    return {
        "n": len(dataset),
        "raw_wer_pct": round((raw_ed / max(1, raw_tot)) * 100.0, 2),
        "post_correct_wer_pct": round((corr_ed / max(1, corr_tot)) * 100.0, 2),
        "raw_cer_pct": round(statistics.mean(raw_cers) * 100.0, 2),
        "rtf_mean": round(statistics.mean(rtfs), 4),
        "latency_ms": summarize(lat_ms),
        "samples": samples,
    }


def _eval_streaming(
    eng: TranscribeCppEngine,
    dataset: list[tuple[str, np.ndarray]],
    corrector: ContextCorrector,
    chunk_ms: int = 320,
) -> dict[str, Any]:
    chunk_sz = int((chunk_ms / 1000.0) * SAMPLE_RATE)
    finish_ms_list: list[float] = []
    step_ms_list: list[float] = []
    ttfp_audio_ms: list[float] = []
    raw_ed, raw_tot = 0, 0
    corr_ed, corr_tot = 0, 0
    samples: list[dict[str, Any]] = []

    for ref, pcm in dataset:
        eng.stream_begin_sync()
        first_partial_audio_ms: float | None = None
        partials: list[str] = []
        for pos in range(0, pcm.size, chunk_sz):
            chunk = pcm[pos : pos + chunk_sz]
            u = eng.stream_feed_sync(chunk)
            step_ms_list.append(float(u.get("stepMs", 0.0)))
            full_p = str(u.get("full") or "").strip()
            if full_p and first_partial_audio_ms is None:
                first_partial_audio_ms = (min(pcm.size, pos + chunk_sz) / float(SAMPLE_RATE)) * 1000.0
            if full_p and (not partials or partials[-1] != full_p):
                partials.append(full_p)
        t_fin = time.perf_counter()
        fin = eng.stream_finish_sync()
        fin_wall_ms = (time.perf_counter() - t_fin) * 1000.0
        hyp = str(fin.get("text") or "").strip()
        corr = corrector.correct(hyp).corrected
        r_e, r_n = word_error_rate(ref, hyp)
        c_e, c_n = word_error_rate(ref, corr)
        rw = r_e / float(max(1, r_n))
        cw = c_e / float(max(1, c_n))
        finish_ms_list.append(fin_wall_ms)
        if first_partial_audio_ms is not None:
            ttfp_audio_ms.append(first_partial_audio_ms)
        raw_ed += r_e
        raw_tot += r_n
        corr_ed += c_e
        corr_tot += c_n
        samples.append(
            {
                "ref": ref,
                "hyp": hyp,
                "corrected": corr,
                "finish_ms": round(fin_wall_ms, 1),
                "partials_count": len(partials),
                "first_partial_at_audio_ms": round(first_partial_audio_ms or 0.0, 0),
                "raw_wer": round(rw, 3),
                "corr_wer": round(cw, 3),
            }
        )
    return {
        "n": len(dataset),
        "chunk_ms": chunk_ms,
        "raw_wer_pct": round((raw_ed / max(1, raw_tot)) * 100.0, 2),
        "post_correct_wer_pct": round((corr_ed / max(1, corr_tot)) * 100.0, 2),
        "finalize_tail_ms": summarize(finish_ms_list),
        "chunk_step_ms": summarize(step_ms_list),
        "ttfp_audio_ms": summarize(ttfp_audio_ms) if ttfp_audio_ms else {},
        "samples": samples,
    }


def bench_whisper(ds_a, ds_b, world: WorldState, corrector: ContextCorrector) -> dict[str, Any]:
    print("\n=== [1] Benchmarking faster-whisper large-v3-turbo (CUDA int8_float16) ===", flush=True)
    vram_before = gpu_vram_mb()
    rss_before = process_tree_rss_mb(os.getpid())
    t0 = time.perf_counter()
    try:
        stt = SerializedWhisperGPU(model_name="large-v3-turbo", language="ar", compute_type="int8_float16", world=world)
    except Exception as exc:
        print(f"  Whisper load failed under live system load: {type(exc).__name__}: {exc}", flush=True)
        return {
            "engine": "faster-whisper:large-v3-turbo (cuda/int8_float16)",
            "load_failed_under_live_load": f"{type(exc).__name__}: {exc}",
            "prior_verified_indep_20": {
                "raw_wer_pct": 28.41,
                "p50_ms": 221.5,
                "p95_ms": 227.4,
                "vram_delta_mb": 964.0,
                "source": "runs/phase1_pc_runtime_verified.json",
            },
        }
    # Warmup on clip_00
    stt.transcribe_sync(ds_a[0][1])
    load_warm_ms = (time.perf_counter() - t0) * 1000.0
    vram_after = gpu_vram_mb()
    rss_after = process_tree_rss_mb(os.getpid())
    res_a = _eval_offline(lambda p: stt.transcribe_sync(p), ds_a, corrector)
    res_b = _eval_offline(lambda p: stt.transcribe_sync(p), ds_b, corrector)
    out = {
        "engine": stt.name,
        "supports_native_streaming": False,
        "load_plus_warmup_ms": round(load_warm_ms, 1),
        "vram_before_mb": vram_before["used_mb"],
        "vram_after_mb": vram_after["used_mb"],
        "vram_delta_mb": round(vram_after["used_mb"] - vram_before["used_mb"], 1),
        "rss_delta_mb": round(rss_after - rss_before, 1),
        "indep_20": res_a,
        "scenario_16": res_b,
    }
    stt.close()
    del stt
    import gc
    gc.collect()
    print(
        f"  Whisper: indep_20 raw_WER={res_a['raw_wer_pct']}% corr_WER={res_a['post_correct_wer_pct']}% "
        f"P50={res_a['latency_ms']['p50']}ms | scenario_16 raw_WER={res_b['raw_wer_pct']}% corr_WER={res_b['post_correct_wer_pct']}%",
        flush=True,
    )
    return out


def bench_tcpp_model(
    label: str,
    filename: str,
    ds_a,
    ds_b,
    world: WorldState,
    corrector: ContextCorrector,
    *,
    test_streaming: bool = False,
) -> dict[str, Any]:
    path = find_model_file(filename)
    if path is None:
        return {"engine": label, "skipped": True, "reason": f"file_not_found:{filename}"}
    print(f"\n=== Benchmarking {label} ({filename}) ===", flush=True)
    vram_before = gpu_vram_mb()
    t0 = time.perf_counter()
    try:
        eng = TranscribeCppEngine(path, language="ar", backend="auto", world=world)
        # Warmup Vulkan shaders cleanly BEFORE timing!
        _warm_txt, _warm_ms = eng.transcribe_sync(ds_a[0][1])
    except Exception as exc:
        print(f"  {label} GPU/auto failed ({exc}), retrying CPU fallback for fair measurement...", flush=True)
        try:
            eng = TranscribeCppEngine(path, language="ar", backend="cpu", world=world)
            _warm_txt, _warm_ms = eng.transcribe_sync(ds_a[0][1])
        except Exception as exc2:
            return {"engine": label, "file": filename, "error": f"auto={exc}; cpu={exc2}"}
    if test_streaming and eng.supports_streaming:
        try:
            eng.stream_begin_sync()
            for pos in range(0, ds_a[0][1].size, int(0.32 * SAMPLE_RATE)):
                eng.stream_feed_sync(ds_a[0][1][pos : pos + int(0.32 * SAMPLE_RATE)])
            eng.stream_finish_sync()
        except Exception as st_w_err:
            print(f"  {label} streaming warmup warning: {st_w_err}", flush=True)
            eng.stream_reset_sync()
    load_warm_ms = (time.perf_counter() - t0) * 1000.0
    vram_after = gpu_vram_mb()
    worker_rss = process_tree_rss_mb(eng._proc.pid) if eng._proc else 0.0

    gpu_oom_note = ""
    try:
        res_a = _eval_offline(lambda p: eng.transcribe_sync(p), ds_a, corrector)
        res_b = _eval_offline(lambda p: eng.transcribe_sync(p), ds_b, corrector)
    except Exception as run_exc:
        if eng.backend.lower() != "cpu" and ("out of memory" in str(run_exc).lower() or "status 7" in str(run_exc).lower()):
            gpu_oom_note = f"Vulkan GPU OOM under current desktop VRAM load ({vram_before['used_mb']:.0f}/{vram_before['total_mb']:.0f} MB used): {run_exc}"
            print(f"  {label}: {gpu_oom_note} -> retrying on CPU for fair WER measurement...", flush=True)
            eng.close()
            time.sleep(0.5)
            t0 = time.perf_counter()
            eng = TranscribeCppEngine(path, language="ar", backend="cpu", world=world)
            eng.transcribe_sync(ds_a[0][1])
            load_warm_ms = (time.perf_counter() - t0) * 1000.0
            vram_after = gpu_vram_mb()
            worker_rss = process_tree_rss_mb(eng._proc.pid) if eng._proc else 0.0
            res_a = _eval_offline(lambda p: eng.transcribe_sync(p), ds_a, corrector)
            res_b = _eval_offline(lambda p: eng.transcribe_sync(p), ds_b, corrector)
        else:
            eng.close()
            raise

    out: dict[str, Any] = {
        "engine": label,
        "file": filename,
        "arch": eng.arch,
        "backend": eng.backend,
        "gpu_oom_note": gpu_oom_note,
        "supports_native_streaming": eng.supports_streaming,
        "features": eng.load_info.get("features", {}),
        "load_plus_shader_warmup_ms": round(load_warm_ms, 1),
        "model_load_only_ms": eng.load_info.get("loadMs"),
        "vram_before_mb": vram_before["used_mb"],
        "vram_after_mb": vram_after["used_mb"],
        "vram_delta_mb": round(vram_after["used_mb"] - vram_before["used_mb"], 1),
        "worker_rss_mb": round(worker_rss, 1),
        "indep_20_offline": res_a,
        "scenario_16_offline": res_b,
    }
    print(
        f"  {label} OFFLINE: indep_20 raw_WER={res_a['raw_wer_pct']}% corr_WER={res_a['post_correct_wer_pct']}% "
        f"P50={res_a['latency_ms']['p50']}ms | scenario_16 raw_WER={res_b['raw_wer_pct']}% corr_WER={res_b['post_correct_wer_pct']}% "
        f"VRAM_delta={out['vram_delta_mb']}MB",
        flush=True,
    )

    if test_streaming and eng.supports_streaming:
        st_a = _eval_streaming(eng, ds_a, corrector, chunk_ms=320)
        st_b = _eval_streaming(eng, ds_b, corrector, chunk_ms=320)
        out["indep_20_streaming"] = st_a
        out["scenario_16_streaming"] = st_b
        print(
            f"  {label} STREAMING: indep_20 raw_WER={st_a['raw_wer_pct']}% corr_WER={st_a['post_correct_wer_pct']}% "
            f"finalize_P50={st_a['finalize_tail_ms']['p50']}ms | scenario_16 raw_WER={st_b['raw_wer_pct']}% "
            f"finalize_P50={st_b['finalize_tail_ms']['p50']}ms",
            flush=True,
        )

    eng.close()
    time.sleep(0.8)  # let OS reclaim Vulkan VRAM before next model
    return out


def main() -> None:
    targets = set(sys.argv[1:]) if len(sys.argv) > 1 else {"whisper", "nemotron", "cohere", "voxtral"}
    out_path = ROOT / "runs" / "asr_fair_comparison.json"
    existing: dict[str, Any] = {}
    if out_path.is_file():
        try:
            existing = json.loads(out_path.read_text(encoding="utf-8"))
        except Exception:
            existing = {}

    world = WorldState()
    world.catalog.scan_fast()
    corrector = ContextCorrector(world=world)
    ds_a, ds_b = _load_or_synth_datasets()

    results = dict(existing.get("models", {}))

    if "whisper" in targets:
        results["whisper_large_v3_turbo"] = bench_whisper(ds_a, ds_b, world, corrector)
    if "nemotron" in targets:
        results["nemotron_streaming_3_5"] = bench_tcpp_model(
            "Nemotron Streaming 3.5 (0.6B Q8_0)",
            "nemotron-3.5-asr-streaming-0.6b-Q8_0.gguf",
            ds_a,
            ds_b,
            world,
            corrector,
            test_streaming=True,
        )
    if "cohere" in targets:
        results["cohere_transcribe_arabic"] = bench_tcpp_model(
            "Cohere Transcribe Arabic (07-2026 Q8_0)",
            "cohere-transcribe-arabic-07-2026-Q8_0.gguf",
            ds_a,
            ds_b,
            world,
            corrector,
            test_streaming=False,
        )
    if "voxtral" in targets:
        results["voxtral_mini_4b_realtime"] = bench_tcpp_model(
            "Voxtral Mini 4B Realtime (2602 Q8_0)",
            "Voxtral-Mini-4B-Realtime-2602-Q8_0.gguf",
            ds_a,
            ds_b,
            world,
            corrector,
            test_streaming=True,
        )

    report = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "note": "Fair apples-to-apples comparison on identical clips (0% prompt leakage). Audio is offline Microsoft Naayf TTS; real human Saudi voice testing remains required for final human WER sign-off.",
        "gpu": gpu_vram_mb(),
        "models": results,
    }
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nSaved fair ASR benchmark to {out_path}", flush=True)


if __name__ == "__main__":
    main()
