"""True Parallel Non-Blocking Cloud LLM Orchestrator & Real Latency Telemetry Bridge.

Runs cloud model reasoning (e.g., real Claude Opus via Claude Code CLI stream-json with live
MCP tools, or Codex CLI) on an independent background `asyncio.Task` lane so cloud waits
NEVER block local interaction:
- Side queries (`تسمعني؟`), media interrupts (`وقف الفيديو`, `ارخ الصوت شوي`),
  local commands (`افتح GitHub`, `هل After Effects مثبت عندي؟`), and cancellation (`وقف`)
  continue executing in <15ms while Opus thinks/streams in parallel!
- Tracks REAL wall-clock cloud telemetry per request (zero mocks):
    * `t_send` (0.0 ms baseline)
    * `t_first_event_ms` (stream init)
    * `t_first_token_ms` (TTFT — first real streamed text/thinking delta)
    * `t_first_tool_call_ms` (first real MCP tool_use call emitted by the cloud model)
    * `t_exec_start_ms` (when tool execution begins on the PC Runtime)
    * `t_complete_ms` (full verified completion)
- Strictly epoch-guarded: if `CancellationToken` cancels while Opus is streaming or before a
  late tool call/reply lands, the subprocess tree is terminated via `Win32JobGuard` and the
  stale output is dropped with ZERO post-cancel side effects!
"""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

from .event_bus import CancellationToken, EventPriority, PriorityEventBus, TaskCancelledError
from .plan_executor import Win32JobGuard


@dataclass
class CloudTrace:
    request_id: str
    provider: str
    model: str
    prompt: str
    task_epoch: int
    session_epoch: int
    ok: bool = False
    cancelled: bool = False
    error: str = ""
    t_first_event_ms: float | None = None
    t_first_token_ms: float | None = None
    t_first_tool_call_ms: float | None = None
    t_exec_start_ms: float | None = None
    t_first_tool_result_ms: float | None = None
    t_complete_ms: float = 0.0
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    final_text: str = ""
    raw_model_reported: str = ""
    usage: dict[str, Any] = field(default_factory=dict)
    cost_usd: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "request_id": self.request_id,
            "provider": self.provider,
            "model": self.model,
            "raw_model_reported": self.raw_model_reported,
            "task_epoch": self.task_epoch,
            "session_epoch": self.session_epoch,
            "ok": self.ok,
            "cancelled": self.cancelled,
            "error": self.error,
            "t_first_event_ms": self.t_first_event_ms,
            "t_first_token_ms": self.t_first_token_ms,
            "t_first_tool_call_ms": self.t_first_tool_call_ms,
            "t_exec_start_ms": self.t_exec_start_ms,
            "t_first_tool_result_ms": self.t_first_tool_result_ms,
            "t_complete_ms": self.t_complete_ms,
            "tool_calls": self.tool_calls,
            "final_text": self.final_text[:800],
            "usage": self.usage,
            "cost_usd": self.cost_usd,
        }


def find_claude_cli() -> str | None:
    for cand in (
        shutil.which("claude.cmd"),
        r"C:\Users\Geekay\AppData\Roaming\npm\claude.cmd",
        shutil.which("claude"),
    ):
        if cand and Path(cand).is_file():
            return str(cand)
    return None


def tool_detail(args: Any) -> str:
    """What a tool call is about, in the model's own words when it gave any."""
    if not isinstance(args, dict):
        return ""
    if args.get("description"):
        return str(args["description"])[:120]
    for key in ("file_path", "path"):
        if args.get(key):
            return Path(str(args[key]).replace("\\", "/")).name[:120]
    for key in ("query", "pattern", "url", "goal", "action"):
        if args.get(key):
            return str(args[key])[:120]
    return ""


class ParallelCloudBridge:
    """Executes real cloud LLM escalations in parallel without blocking local real-time lanes."""

    def __init__(
        self,
        *,
        bus: PriorityEventBus,
        default_model: str = "opus",
        mcp_shim_script: Path | None = None,
        python_exe: Path | None = None,
    ) -> None:
        self.bus = bus
        self.default_model = default_model
        root = Path(__file__).resolve().parent.parent
        self.mcp_shim_script = mcp_shim_script or (root / "nish_mcp_shim.py")
        self.python_exe = python_exe or (root / ".venv" / "Scripts" / "python.exe")
        # (request_id, kind, text): "text" is the reply so far, "tool" a tool name, then one of
        # "done", "error" or "stopped". Shows the user what the model is doing as it happens.
        self.on_update: Callable[[str, str, str], None] | None = None
        self._active_tasks: dict[str, asyncio.Task[CloudTrace]] = {}
        self._completed_traces: list[CloudTrace] = []

    @property
    def active_count(self) -> int:
        return sum(1 for t in self._active_tasks.values() if not t.done())

    def recent_traces(self, limit: int = 10) -> list[dict[str, Any]]:
        return [tr.to_dict() for tr in self._completed_traces[-limit:]]

    def _notify(self, request_id: str, kind: str, text: str = "") -> None:
        if self.on_update is not None:
            try:
                self.on_update(request_id, kind, text)
            except Exception:
                pass

    def launch_background(
        self,
        prompt: str,
        *,
        context_delta: dict[str, Any] | None = None,
        model: str | None = None,
        token: CancellationToken | None = None,
        with_mcp: bool = True,
        mcp_config_override: dict[str, Any] | None = None,
        timeout_s: float = 90.0,
        request_id: str = "",
    ) -> asyncio.Task[CloudTrace]:
        """Fire a real cloud request in the background and return immediately (<1ms!)."""
        rid = request_id or f"cloud-{int(time.time() * 1000) % 1000000}"
        tok = token or self.bus.epochs.task_token
        task = asyncio.create_task(
            self.run_claude_opus(
                prompt,
                context_delta=context_delta,
                model=model or self.default_model,
                token=tok,
                with_mcp=with_mcp,
                mcp_config_override=mcp_config_override,
                timeout_s=timeout_s,
                request_id=rid,
            ),
            name=f"pc_runtime.cloud:{rid}",
        )
        self._active_tasks[rid] = task
        task.add_done_callback(lambda _t: self._active_tasks.pop(rid, None))
        return task

    async def run_claude_opus(
        self,
        prompt: str,
        *,
        context_delta: dict[str, Any] | None = None,
        model: str = "opus",
        token: CancellationToken | None = None,
        with_mcp: bool = True,
        mcp_config_override: dict[str, Any] | None = None,
        timeout_s: float = 90.0,
        request_id: str = "",
    ) -> CloudTrace:
        """Run a REAL streaming Claude Opus request with real MCP tool execution & exact telemetry."""
        rid = request_id or f"cloud-{int(time.time() * 1000) % 1000000}"
        tok = token or self.bus.epochs.task_token
        trace = CloudTrace(
            request_id=rid,
            provider="claude_code_cli",
            model=model,
            prompt=prompt,
            task_epoch=self.bus.epochs.task_epoch,
            session_epoch=self.bus.epochs.session_epoch,
        )

        cli = find_claude_cli()
        if not cli:
            trace.error = "claude_cli_not_found"
            self._notify(rid, "error", "Claude Code غير مثبّت على الجهاز.")
            self._completed_traces.append(trace)
            return trace

        # Build compact grounded prompt using live WorldState Context Delta (NO bloated screenshots!)
        full_prompt = prompt
        if context_delta:
            ctx_json = json.dumps(context_delta, ensure_ascii=False)
            full_prompt = (
                f"Live Windows PC Context Delta (fresh, no screenshot needed unless asked):\n{ctx_json}\n\n"
                f"User request: {prompt}\n"
                "Your reply floats in a small bubble on the user's screen: a few short lines, in their language. "
                "Be truthful. Use PC runtime tools when asked to inspect or act on the PC."
            )

        mcp_cfg_file: Path | None = None
        if with_mcp:
            cfg = mcp_config_override or {
                "mcpServers": {
                    "freefall": {
                        "command": str(self.python_exe),
                        "args": [str(self.mcp_shim_script)],
                        "env": {"NISH_PC_MODEL": f"claude-{model}"},
                    }
                }
            }
            fd, tmp_name = tempfile.mkstemp(prefix="nish_cloud_mcp_", suffix=".json")
            os.close(fd)
            mcp_cfg_file = Path(tmp_name)
            mcp_cfg_file.write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")

        args = [
            "cmd.exe",
            "/c",
            cli,
            "--print",
            "--output-format",
            "stream-json",
            "--verbose",
            "--include-partial-messages",
            "--model",
            model,
            "--permission-mode",
            "bypassPermissions",
            "--no-session-persistence",
        ]
        if mcp_cfg_file is not None:
            args.extend(["--mcp-config", str(mcp_cfg_file), "--strict-mcp-config"])

        job = Win32JobGuard()
        t_send = time.perf_counter()
        self.bus.publish(
            "cloud.started",
            {"request_id": rid, "model": model, "prompt": prompt[:120]},
            priority=EventPriority.BACKGROUND,
            task_scoped=True,
        )

        proc: asyncio.subprocess.Process | None = None
        try:
            if tok.is_cancelled:
                trace.cancelled = True
                trace.error = f"cancelled_before_send:{tok.reason}"
                return trace

            proc = await asyncio.create_subprocess_exec(
                *args,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                # One JSON event is one line, and tool lists or images far exceed the 64 KB default.
                limit=64 * 1024 * 1024,
                creationflags=0x08000000 if os.name == "nt" else 0,
            )
            if proc.pid:
                job.add_pid(proc.pid)

            def _kill_on_cancel(_reason: str) -> None:
                job.terminate_all()
                if proc and proc.returncode is None:
                    try:
                        proc.kill()
                    except Exception:
                        pass

            tok.register_callback(_kill_on_cancel)

            # Deliver full UTF-8 multi-line prompt over stdin (avoids Windows cmd.exe newline truncation!)
            assert proc.stdin is not None and proc.stdout is not None
            proc.stdin.write(full_prompt.encode("utf-8"))
            await proc.stdin.drain()
            proc.stdin.close()
            text_chunks: list[str] = []
            last_shown = 0.0
            seen_tool_ids: set[str] = set()
            deadline = t_send + timeout_s

            while True:
                if tok.is_cancelled:
                    trace.cancelled = True
                    trace.error = f"cancelled_in_flight:{tok.reason}"
                    _kill_on_cancel(tok.reason)
                    break
                rem = deadline - time.perf_counter()
                if rem <= 0:
                    trace.error = f"timeout_after_{timeout_s}s"
                    _kill_on_cancel("timeout")
                    break
                try:
                    raw_line = await asyncio.wait_for(proc.stdout.readline(), timeout=min(0.5, rem))
                except asyncio.TimeoutError:
                    continue
                if not raw_line:
                    break
                now_ms = round((time.perf_counter() - t_send) * 1000.0, 2)
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line:
                    continue
                try:
                    ev = json.loads(line)
                except Exception:
                    continue

                if trace.t_first_event_ms is None:
                    trace.t_first_event_ms = now_ms

                ev_type = ev.get("type", "")
                if ev_type == "system" and ev.get("model"):
                    trace.raw_model_reported = str(ev["model"])

                elif ev_type == "stream_event":
                    inner = ev.get("event") or {}
                    itype = inner.get("type", "")
                    if itype == "message_start":
                        msg = inner.get("message") or {}
                        if msg.get("model"):
                            trace.raw_model_reported = str(msg["model"])
                    elif itype == "content_block_start":
                        cb = inner.get("content_block") or {}
                        if cb.get("type") == "text" and text_chunks:
                            text_chunks.append("\n\n")
                        if cb.get("type") == "tool_use":
                            self._notify(rid, "tool", str(cb.get("name") or ""))
                            if trace.t_first_tool_call_ms is None:
                                trace.t_first_tool_call_ms = now_ms
                            if trace.t_first_token_ms is None:
                                trace.t_first_token_ms = now_ms
                    elif itype == "content_block_delta":
                        delta = inner.get("delta") or {}
                        dtype = delta.get("type", "")
                        if dtype in ("text_delta", "thinking_delta", "input_json_delta"):
                            if trace.t_first_token_ms is None:
                                trace.t_first_token_ms = now_ms
                            if dtype == "text_delta" and delta.get("text"):
                                text_chunks.append(str(delta["text"]))
                                if now_ms - last_shown >= 80.0:
                                    last_shown = now_ms
                                    self._notify(rid, "text", "".join(text_chunks).strip())

                elif ev_type == "assistant":
                    msg = ev.get("message") or {}
                    if msg.get("model"):
                        trace.raw_model_reported = str(msg["model"])
                    for blk in msg.get("content") or []:
                        btype = blk.get("type")
                        if btype == "tool_use":
                            tid = str(blk.get("id") or "")
                            if tid not in seen_tool_ids:
                                seen_tool_ids.add(tid)
                                if trace.t_first_tool_call_ms is None:
                                    trace.t_first_tool_call_ms = now_ms
                                if trace.t_exec_start_ms is None:
                                    trace.t_exec_start_ms = now_ms
                                self._notify(rid, "tool", f"{blk.get('name')}\n{tool_detail(blk.get('input'))}")
                                trace.tool_calls.append(
                                    {
                                        "id": tid,
                                        "name": blk.get("name"),
                                        "input": blk.get("input"),
                                        "called_at_ms": now_ms,
                                    }
                                )
                        elif btype == "text" and blk.get("text"):
                            if trace.t_first_token_ms is None:
                                trace.t_first_token_ms = now_ms

                elif ev_type == "user":
                    msg = ev.get("message") or {}
                    for blk in msg.get("content") or []:
                        if blk.get("type") == "tool_result":
                            if trace.t_first_tool_result_ms is None:
                                trace.t_first_tool_result_ms = now_ms
                            tid = str(blk.get("tool_use_id") or "")
                            for tc in trace.tool_calls:
                                if tc.get("id") == tid:
                                    tc["result_at_ms"] = now_ms
                                    tc["is_error"] = bool(blk.get("is_error"))

                elif ev_type == "result":
                    trace.ok = not bool(ev.get("is_error"))
                    if ev.get("result"):
                        trace.final_text = str(ev["result"])
                    if ev.get("usage"):
                        trace.usage = dict(ev["usage"])
                    if ev.get("total_cost_usd") is not None:
                        trace.cost_usd = float(ev["total_cost_usd"])
                    if ev.get("is_error") and not trace.error:
                        trace.error = str(ev.get("result") or "provider_error")

            if tok.is_cancelled:
                trace.cancelled = True
                trace.ok = False
                if not trace.error:
                    trace.error = f"cancelled_in_flight:{tok.reason}"
            if proc.returncode is None:
                try:
                    await asyncio.wait_for(proc.wait(), timeout=2.0)
                except asyncio.TimeoutError:
                    _kill_on_cancel("wait_timeout")

            if not trace.final_text and text_chunks and not trace.cancelled:
                trace.final_text = "".join(text_chunks).strip()
            if not trace.ok and not trace.cancelled and not trace.error and proc.stderr is not None:
                err_b = await proc.stderr.read()
                err_s = err_b.decode("utf-8", errors="replace").strip()
                if err_s:
                    trace.error = err_s[:400]
            if not trace.cancelled and proc.returncode == 0 and trace.final_text:
                trace.ok = True

        except Exception as exc:
            trace.error = f"{type(exc).__name__}: {exc}"
        finally:
            trace.t_complete_ms = round((time.perf_counter() - t_send) * 1000.0, 2)
            job.close()
            if mcp_cfg_file is not None:
                mcp_cfg_file.unlink(missing_ok=True)
            self._completed_traces.append(trace)
            if len(self._completed_traces) > 50:
                self._completed_traces.pop(0)
            if trace.cancelled or tok.is_cancelled:
                self._notify(rid, "stopped")
            elif trace.ok:
                self._notify(rid, "done", trace.final_text)
            else:
                self._notify(rid, "error", trace.error)
            # Only publish completion if NOT cancelled/stale!
            if not trace.cancelled and not tok.is_cancelled:
                self.bus.publish(
                    "cloud.completed",
                    trace.to_dict(),
                    priority=EventPriority.ACTION,
                    task_scoped=True,
                    task_epoch=trace.task_epoch,
                    session_epoch=trace.session_epoch,
                )
            else:
                self.bus.publish(
                    "cloud.cancelled_dropped",
                    {"request_id": rid, "task_epoch": trace.task_epoch, "reason": trace.error},
                    priority=EventPriority.TASK_CANCEL,
                )
        return trace
