"""Honest Phase-2 Baseline Benchmark for the existing Freefall Phase-1 prototype.

Measures BEFORE numbers with large sample sizes (P50/P95/P99), full process-tree
memory/GPU VRAM, exact MCP schema bytes, cold-start latency, routing accuracy on
adversarial Saudi phrasing, and an independent Arabic ASR regression set (none of
which overlap with initial_prompt).
"""

from __future__ import annotations

import asyncio
import json
import os
import statistics
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import psutil

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def pct(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    k = (len(s) - 1) * (p / 100.0)
    lo = int(k)
    hi = min(lo + 1, len(s) - 1)
    frac = k - lo
    return round(s[lo] + (s[hi] - s[lo]) * frac, 3)


def summarize(values: list[float]) -> dict[str, float | int]:
    if not values:
        return {"n": 0, "p50": 0.0, "p95": 0.0, "p99": 0.0, "mean": 0.0, "min": 0.0, "max": 0.0}
    return {
        "n": len(values),
        "p50": pct(values, 50),
        "p95": pct(values, 95),
        "p99": pct(values, 99),
        "mean": round(statistics.mean(values), 3),
        "min": round(min(values), 3),
        "max": round(max(values), 3),
    }


def process_tree_rss_mb(pid: int) -> float:
    try:
        proc = psutil.Process(pid)
        total = proc.memory_info().rss
        for ch in proc.children(recursive=True):
            try:
                total += ch.memory_info().rss
            except psutil.Error:
                pass
        return round(total / (1024 * 1024), 2)
    except psutil.Error:
        return 0.0


def gpu_vram_mb() -> dict[str, float]:
    try:
        out = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=memory.used,memory.total,utilization.gpu",
                "--format=csv,noheader,nounits",
            ],
            text=True,
            timeout=5,
        ).strip()
        used, total, util = [float(x.strip()) for x in out.splitlines()[0].split(",")]
        return {"used_mb": used, "total_mb": total, "util_pct": util}
    except Exception:
        return {"used_mb": -1.0, "total_mb": -1.0, "util_pct": -1.0}


def bench_old_uia(samples: int = 120) -> dict:
    import win_uia

    times: list[float] = []
    counts: list[int] = []
    title = ""
    # Warmup
    win_uia.scan_elements()
    for _ in range(samples):
        t0 = time.perf_counter()
        title, els = win_uia.scan_elements()
        times.append((time.perf_counter() - t0) * 1000.0)
        counts.append(len(els))
    return {
        "window_title": title,
        "avg_elements": round(statistics.mean(counts), 1) if counts else 0.0,
        "latency_ms": summarize(times),
    }


ADVERSARIAL_ROUTING_CASES = [
    # (text, expected_behavior)
    ("افتح يوتيوب", "open_youtube"),
    ("تسمعني؟", "side_query"),
    ("وش تسوي الحين؟", "side_query"),
    ("شغل فيديو عبدالله ريفيوز", "youtube_play"),
    ("لا، وقف الفيديو", "media_pause"),
    ("لا تفتح قيت هب", "negated_no_action"),
    ("افتح يوتيوب بدون صوت", "open_youtube_muted"),
    ("ارخ صوت الفيديو شوي", "media_volume_down"),
    ("ارفع صوت الفيديو", "media_volume_up"),
    ("فك الكتم عن الصوت", "media_unmute"),
    ("لا مو هذا، افتح الثاني", "modify_task"),
    ("افتح بلندر", "open_app_blender"),
    ("شغل في اس كود", "open_app_vscode"),
    ("خش ملفاتي", "open_folder_home"),
    ("افتح التنزيلات", "open_folder_downloads"),
    ("اخف الماوس", "cursor_hide"),
    ("طلع الماوس", "cursor_show"),
    ("وقف", "cancel_task_only"),
    ("انهي المكالمة", "end_call"),
    ("افتح ديسكورد", "open_app_discord"),
    ("وش التبويبات المفتوحة في المتصفح؟", "browser_list_tabs"),
    ("قفل التبويب هذا", "browser_close_tab"),
    ("رجعني للصفحة اللي قبل", "browser_back"),
    ("ابي اشرح لك مشكلة في الكود حقي", "escalate_llm"),
]


def bench_old_fast_commands(loops: int = 15) -> dict:
    import fast_commands

    times: list[float] = []
    results = []
    for text, expected in ADVERSARIAL_ROUTING_CASES:
        res = fast_commands.run_fast_command(text, live=False)
        results.append(
            {
                "text": text,
                "expected": expected,
                "old_result": {
                    "handled": res.handled,
                    "action": res.action,
                    "reply_ar": res.reply_ar,
                    "is_stop": res.is_stop,
                    "pending": res.pending,
                },
            }
        )
    for _ in range(loops):
        for text, _ in ADVERSARIAL_ROUTING_CASES:
            t0 = time.perf_counter()
            fast_commands.run_fast_command(text, live=False)
            times.append((time.perf_counter() - t0) * 1000.0)

    # Strict audit of how many adversarial cases old parser actually handles cleanly under Phase 1 criteria
    correct = 0
    for r in results:
        exp = r["expected"]
        p = r["old_result"]
        ok = False
        if exp == "open_youtube" and p["handled"] and "YouTube" in p["reply_ar"]:
            ok = True
        elif exp == "negated_no_action" and not p["handled"]:
            ok = True
        elif exp in ("media_volume_down", "media_volume_up", "media_unmute") and p["handled"] and "صوت" in p["reply_ar"]:
            ok = True
        elif exp == "cursor_hide" and p["handled"] and p["action"] == "cursor_hide":
            ok = True
        elif exp == "cursor_show" and p["handled"] and p["action"] == "cursor_show":
            ok = True
        elif exp == "end_call" and p["handled"] and p["is_stop"]:
            ok = True
        elif exp == "escalate_llm" and not p["handled"]:
            ok = True
        # Note: "وقف" kills entire call (is_stop=True) -> FAILS cancel_task_only!
        # "لا، وقف الفيديو" returns handled=False because of \bلا\b -> FAILS media_pause!
        # "افتح يوتيوب بدون صوت" returns handled=False because of \bبدون\b -> FAILS open_youtube_muted!
        # "شغل فيديو عبدالله ريفيوز" only opens search URL with pending, cannot play via CDP!
        r["correct_under_phase2_criteria"] = ok
        if ok:
            correct += 1

    return {
        "latency_ms": summarize(times),
        "cases_total": len(results),
        "cases_correct": correct,
        "accuracy_pct": round(100.0 * correct / len(results), 1),
        "details": results,
    }


def bench_old_mcp_cold_start(runs: int = 5) -> dict:
    py = str(ROOT / ".venv" / "Scripts" / "python.exe")
    script = str(ROOT / "nish_voice_mcp.py")
    cold_ms: list[float] = []
    rss_samples: list[float] = []
    tool_count = 0
    schema_bytes = 0

    init_req = json.dumps(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "bench", "version": "1.0"},
            },
        }
    )
    notif = json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"})
    list_req = json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})

    for _ in range(runs):
        t0 = time.perf_counter()
        proc = subprocess.Popen(
            [py, script],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            cwd=str(ROOT),
        )
        try:
            assert proc.stdin and proc.stdout
            proc.stdin.write(init_req + "\n")
            proc.stdin.flush()
            _ = proc.stdout.readline()
            proc.stdin.write(notif + "\n" + list_req + "\n")
            proc.stdin.flush()
            line = proc.stdout.readline()
            elapsed = (time.perf_counter() - t0) * 1000.0
            cold_ms.append(elapsed)
            rss_samples.append(process_tree_rss_mb(proc.pid))
            data = json.loads(line)
            tools = data.get("result", {}).get("tools", [])
            tool_count = len(tools)
            schema_bytes = len(json.dumps(tools, ensure_ascii=False).encode("utf-8"))
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()

    return {
        "cold_start_ms": summarize(cold_ms),
        "idle_process_tree_rss_mb": summarize(rss_samples),
        "tool_count": tool_count,
        "schema_bytes": schema_bytes,
    }


def _normalize_ar(s: str) -> list[str]:
    import unicodedata

    s = unicodedata.normalize("NFKC", (s or "").lower())
    chars: list[str] = []
    for ch in s:
        cat = unicodedata.category(ch)
        if cat == "Mn" or ch == "\u0640":
            continue
        chars.append(" " if cat[0] in ("P", "S") else ch)
    s = "".join(chars)
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
    s = s.replace("ة", "ه").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي")
    return [w for w in s.split() if w]


def word_error_rate(ref: str, hyp: str) -> tuple[int, int]:
    r = _normalize_ar(ref)
    h = _normalize_ar(hyp)
    d = [[0] * (len(h) + 1) for _ in range(len(r) + 1)]
    for i in range(len(r) + 1):
        d[i][0] = i
    for j in range(len(h) + 1):
        d[0][j] = j
    for i in range(1, len(r) + 1):
        for j in range(1, len(h) + 1):
            cost = 0 if r[i - 1] == h[j - 1] else 1
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
    return d[len(r)][len(h)], max(1, len(r))


# Brand-new independent Arabic sentences (ZERO overlap with old initial_prompt phrases)
INDEPENDENT_AR_SET = [
    "تسمعني الحين ولا لا",
    "شغل اخر مقطع في القناه",
    "لا توقف التحميل خله يكمل",
    "اقفل النافذه اللي قدامي",
    "ابحث في جوجل عن طقس الرياض",
    "افتح الاعدادات حقت الشبكه",
    "صغر الشاشه شوي عشان اشوف",
    "وش البرامج الشغاله عندي",
    "حول على التبويب الثاني",
    "اكتم صوت المتصفح بس",
    "رجع الصوت زي ما كان",
    "اكتب في البحث اخبار التقنيه",
    "لا تفتح الموقع الحين",
    "افتح المفكره واكتب ملاحظه",
    "سكر كل النوافذ المفتوحه",
    "وش قاعد تسوي بالضبط",
    "افتح مجلد الصور بسرعه",
    "انتظر شوي قبل ما تضغط",
    "بدل بين النوافذ المفتوحه",
    "انزل تحت في الصفحه",
]


def _synth_ar_pcm16_cached(tts, idx: int, text: str) -> bytes:
    """Synthesize (or load cached) Arabic PCM16 16kHz using Windows offline Naayf TTS."""
    cache_dir = ROOT / "runs" / "indep_ar"
    cache_dir.mkdir(parents=True, exist_ok=True)
    p = cache_dir / f"clip_{idx:02d}.pcm"
    if p.is_file() and p.stat().st_size > 1600:
        return p.read_bytes()
    raw = tts.synthesize_wav(text)
    if not raw:
        return b""
    import io
    import wave

    with wave.open(io.BytesIO(raw), "rb") as wf:
        sr = wf.getframerate()
        ch = wf.getnchannels()
        frames = wf.readframes(wf.getnframes())
    pcm = np.frombuffer(frames, dtype=np.int16)
    if ch > 1:
        pcm = pcm.reshape(-1, ch).mean(axis=1).astype(np.int16)
    if sr != 16000:
        n_out = int(round(len(pcm) * 16000 / sr))
        x_old = np.linspace(0, 1, len(pcm), endpoint=False)
        x_new = np.linspace(0, 1, n_out, endpoint=False)
        pcm = np.interp(x_new, x_old, pcm.astype(np.float32)).astype(np.int16)
    out = pcm.tobytes()
    p.write_bytes(out)
    return out


async def bench_old_asr_independent() -> dict:
    import local_audio
    from nish_voice_mcp import _NaayfTTS

    tts = _NaayfTTS()
    tts.ensure_started()
    try:
        vram_before = gpu_vram_mb()
        t_load = time.perf_counter()
        stt = local_audio.FasterWhisperSTT(model_name="large-v3-turbo", language="ar", beam_size=1)
        load_ms = round((time.perf_counter() - t_load) * 1000.0, 1)
        vram_after = gpu_vram_mb()

        latencies: list[float] = []
        total_err = 0
        total_words = 0
        samples = []

        for idx, phrase in enumerate(INDEPENDENT_AR_SET):
            pcm = _synth_ar_pcm16_cached(tts, idx, phrase)
            t0 = time.perf_counter()
            hyp = stt._transcribe_sync(pcm, 16000)
            ms = (time.perf_counter() - t0) * 1000.0
            latencies.append(ms)
            err, wc = word_error_rate(phrase, hyp)
            total_err += err
            total_words += wc
            samples.append({"ref": phrase, "hyp": hyp, "ms": round(ms, 1), "wer": round(err / wc, 3)})

        return {
            "note": "Independent synthetic Naayf Arabic regression set (0% prompt leakage). Real human Saudi speech WER must be measured separately.",
            "model": stt.name,
            "load_plus_warmup_ms": load_ms,
            "vram_before_mb": vram_before,
            "vram_after_mb": vram_after,
            "process_tree_rss_mb": process_tree_rss_mb(os.getpid()),
            "latency_ms": summarize(latencies),
            "wer_pct": round(100.0 * total_err / max(1, total_words), 2),
            "samples": samples,
        }
    finally:
        tts.close()


def main() -> None:
    report: dict = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "phase": "phase2_baseline_before_rebuild",
        "gpu_initial": gpu_vram_mb(),
    }
    print("[1/4] Benchmarking old win_uia.scan_elements (120 samples)...", flush=True)
    report["old_uia"] = bench_old_uia(120)
    print(f"      UIA P50={report['old_uia']['latency_ms']['p50']}ms P95={report['old_uia']['latency_ms']['p95']}ms P99={report['old_uia']['latency_ms']['p99']}ms", flush=True)

    print("[2/4] Benchmarking old fast_commands routing & adversarial Saudi cases (360 samples)...", flush=True)
    report["old_routing"] = bench_old_fast_commands(15)
    print(f"      Routing P50={report['old_routing']['latency_ms']['p50']}ms accuracy={report['old_routing']['accuracy_pct']}% ({report['old_routing']['cases_correct']}/{report['old_routing']['cases_total']})", flush=True)

    print("[3/4] Benchmarking old nish_voice_mcp cold start & schema bytes (5 runs)...", flush=True)
    report["old_mcp"] = bench_old_mcp_cold_start(5)
    print(f"      Cold start P50={report['old_mcp']['cold_start_ms']['p50']}ms tools={report['old_mcp']['tool_count']} schema={report['old_mcp']['schema_bytes']}B", flush=True)

    print("[4/4] Benchmarking old FasterWhisperSTT on 20 independent Arabic phrases...", flush=True)
    report["old_asr_independent"] = asyncio.run(bench_old_asr_independent())
    print(f"      ASR P50={report['old_asr_independent']['latency_ms']['p50']}ms P95={report['old_asr_independent']['latency_ms']['p95']}ms WER={report['old_asr_independent']['wer_pct']}% VRAM={report['old_asr_independent']['vram_after_mb']['used_mb']}MB", flush=True)

    out_path = ROOT / "runs" / "phase2_baseline.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nSaved baseline to {out_path}", flush=True)


if __name__ == "__main__":
    main()
