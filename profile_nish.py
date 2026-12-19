"""Local benchmark. No keyboard, microphone or network. Only opens disposable empty folders with --folders."""

import sys, json, asyncio, statistics, os, tempfile
from pathlib import Path
import psutil, win_desktop as d, fast_commands as f
from unittest.mock import patch
from time import perf_counter as clock
import nish_voice_mcp as m
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

out = {}


def summarize(k, t):
    v = sorted(t)
    out[k] = [len(v)] + [round(v[round((len(v) - 1) * q)], 5) for q in (0.5, 0.95, 0.99)]


def bench(k, fn, n=300):
    t = []
    for _ in range(n):
        start = clock()
        fn()
        t.append((clock() - start) * 1000)
    summarize(k, t)


async def run():
    proc = psutil.Process()
    start = clock()
    cpu = proc.cpu_times()
    bench("catalog_cold", d.apps, 1)
    bench("catalog_cached", d.apps)
    bench("all_windows", d.windows, 60)
    bench("intent_preview", lambda: f.run_fast_command("افتح قيت هب"))
    with patch.object(d, "open_target", lambda *a: {"status": "verified"}):
        bench("resolve_mock", lambda: f.run_fast_command("افتح Blender", live=True))
    bench("ui_scan", lambda: m.rt.read_ui(1280, 720), 12)
    bench("jpeg", lambda: m.rt.grab_jpeg(1280), 15)
    bench("serialize", lambda: json.dumps({"items": list(range(100))}))
    if "--folders" in sys.argv:
        with tempfile.TemporaryDirectory(dir="runs") as tmp:
            path = Path(tmp).resolve()
            old = set(d.windows())
            dispatched = []
            complete = []
            verified = 0
            launch = os.startfile

            def timed(*a):
                launch(*a)
                dispatched.append(1000 * (clock() - t))

            with patch.object(os, "startfile", timed):
                for i in range(5):
                    t = clock()
                    res = d.open_target("folder", str(path), True, lambda: False)
                    complete.append(1000 * (clock() - t))
                    verified += int(res["status"] == "verified")
                    with d.shell() as sh:
                        for w in sh.Windows():
                            if str(w.HWND) not in old and Path(w.Document.Folder.Self.Path) == path:
                                w.Quit()
                    await asyncio.sleep(0.35)
            summarize("folder_dispatch", dispatched)
            summarize("folder_total", complete)
            out["folder_verified"] = verified
    params = StdioServerParameters(command=sys.executable, args=["nish_voice_mcp.py"], env=dict(os.environ))
    t = clock()
    async with stdio_client(params) as (r, w):
        async with ClientSession(r, w) as c:
            await c.initialize()
            out["cold_mcp_ms"] = round((clock() - t) * 1000, 2)
            out["schema_bytes"] = len((await c.list_tools()).model_dump_json().encode())
            for key, name, args, n in [
                ("ping", None, {}, 100),
                ("mcp_routing", "freefall_fast", {"text": "ما معنى السرعة"}, 100),
                ("mcp_inspect", "freefall_desktop", {"operation": "inspect"}, 15),
            ]:
                vals = []
                sizes = []
                for i in range(n):
                    t = clock()
                    res = await c.call_tool(name, args) if name else await c.send_ping()
                    vals.append((clock() - t) * 1000)
                    if name:
                        assert not res.isError
                        sizes.append(len(res.content[0].text.encode()))
                summarize(key, vals)
                if sizes:
                    out[key + "_bytes"] = statistics.mean(sizes)
    out["rss_mb"] = round(proc.memory_info().rss / 1048576, 1)
    out["cpu_seconds"] = round(sum(proc.cpu_times()[:2]) - sum(cpu[:2]), 2)
    out["wall_s"] = round(clock() - start, 2)
    m.rt.close()
    print(json.dumps(out))
    Path("runs/" + sys.argv[1] + ".json").write_text(json.dumps(out, indent=2))


if __name__ == "__main__":
    asyncio.run(run())
