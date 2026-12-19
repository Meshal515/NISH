import os
import io, wave, sys, json, subprocess, psutil
from nish_voice_mcp import rt
from freefall.live.base import resample_pcm16
from fast_commands import normalize_ar
from local_audio import FasterWhisperSTT
from pathlib import Path


def edits(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a):
        n = [i + 1]
        for j, y in enumerate(b):
            n.append(min(n[-1] + 1, d[j + 1] + 1, d[j] + (x != y)))
        d = n
    return d[-1]


samples = [
    "افتح قيت هب",
    "أرخ صوت الفيديو",
    "أخف الماوس",
    "وقف الفيديو",
    "افتح يوتيوب",
    "لا تفتح المتصفح",
    "روح للتنزيلات",
    "وين البرنامج الثاني",
    "افتح بلندر وعلمني كيف أضيف مكعب",
    "أبي أرجع للنافذة السابقة",
    "شغل برنامج كروم",
    "افتح المشروع الأخير",
]
results = {}
for name in sys.argv[1:]:
    stt = FasterWhisperSTT(name, device="cuda", beam_size=3)
    times = []
    errors = words = 0
    lines = []
    for i, phrase in enumerate(samples):
        path = Path(f"runs/arabic{i}.pcm")
        if not path.exists():
            with wave.open(io.BytesIO(rt.tts.synthesize_wav(phrase))) as w:
                path.write_bytes(resample_pcm16(w.readframes(w.getnframes()), w.getframerate(), 16000))
        transcript = stt._transcribe_sync(path.read_bytes(), 16000)
        times.append(round(stt.last_ms, 2))
        ref = normalize_ar(phrase).split()
        words += len(ref)
        errors += edits(ref, normalize_ar(transcript).split())
        lines.append(transcript)
    results[name] = dict(
        times=sorted(times),
        errors=errors,
        words=words,
        text=lines,
        rss=psutil.Process().memory_info().rss,
        gpu=subprocess.check_output(["nvidia-smi", "--query-gpu=memory.used,utilization.gpu", "--format=csv,noheader"])
        .decode()
        .strip(),
    )
    del stt
    print(name, sorted(times), errors, words, flush=True)
rt.close()
Path("runs/" + os.getenv("ASR_REPORT", "speech") + ".json").write_text(
    json.dumps(results, ensure_ascii=False, indent=2)
)
