"""Priority Async Event Bus, Two-Level Cancellation, Epoch Guard, and Stage Tracer.

Core spine of the NISH PC Real-Time Full-Duplex Runtime:
- Strict priority ordering (EMERGENCY > MEDIA_INTERRUPT > TASK_CANCEL > SIDE_QUERY > MODIFY > ACTION > BACKGROUND).
- ZERO head-of-line blocking: `_dispatch_loop()` NEVER awaits any subscriber inline!
  * Express lane (`priority <= SIDE_QUERY` or `concurrent=True`): dispatched immediately in parallel tasks.
  * Ordered lane (`concurrent=False` for `MODIFY`/`ACTION`/`BACKGROUND`): each subscriber runs on its own
    isolated worker queue so slow tasks NEVER delay `SIDE_QUERY`, `TASK_CANCEL`, `MEDIA_INTERRUPT`, or `EMERGENCY`.
- Priority-safe bounded queue overflow: when full, evicts ONLY the lowest-priority queued item (never evicts
  higher-priority interrupts/cancels!).
- Two-Level Cancellation:
    1) Task-level cancel (`cancel_active_task`): aborts only the active task + its child Win32 Job,
       bumps `task_epoch`, drops stale steps/replies, keeps the call & microphone alive.
    2) Emergency stop (`emergency_stop`): ends the entire call session cleanly.
- Microsecond stage latency tracing (`SpanRecorder`) per trace_id.
"""

from __future__ import annotations

import asyncio
import heapq
import itertools
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from enum import IntEnum
from typing import Any, Awaitable, Callable


class EventPriority(IntEnum):
    EMERGENCY = 0
    MEDIA_INTERRUPT = 1
    TASK_CANCEL = 2
    SIDE_QUERY = 3
    MODIFY = 4
    ACTION = 5
    BACKGROUND = 6


class TaskCancelledError(Exception):
    """Raised when a task-scoped CancellationToken is triggered."""

    def __init__(self, reason: str = "task_cancelled") -> None:
        super().__init__(reason)
        self.reason = reason


class CancellationToken:
    """Thread-safe / asyncio-safe cancellation token with immediate abort callbacks."""

    def __init__(self, *, task_id: str, epoch: int) -> None:
        self.task_id = task_id
        self.epoch = epoch
        self._cancelled = False
        self.reason: str = ""
        self.cancelled_at: float = 0.0
        self._callbacks: list[Callable[[str], Any]] = []
        self._loop: asyncio.AbstractEventLoop | None = None
        self._async_event: asyncio.Event | None = None

    @property
    def is_cancelled(self) -> bool:
        return self._cancelled

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop
        if self._async_event is None:
            self._async_event = asyncio.Event()
            if self._cancelled:
                self._async_event.set()

    def register_callback(self, cb: Callable[[str], Any]) -> None:
        if self._cancelled:
            try:
                cb(self.reason)
            except Exception:
                pass
            return
        self._callbacks.append(cb)

    def cancel(self, reason: str = "cancelled") -> bool:
        if self._cancelled:
            return False
        self._cancelled = True
        self.reason = reason
        self.cancelled_at = time.perf_counter()
        if self._async_event is not None:
            if self._loop and self._loop.is_running():
                self._loop.call_soon_threadsafe(self._async_event.set)
            else:
                self._async_event.set()
        callbacks = list(self._callbacks)
        self._callbacks.clear()
        for cb in callbacks:
            try:
                cb(reason)
            except Exception:
                pass
        return True

    def raise_if_cancelled(self) -> None:
        if self._cancelled:
            raise TaskCancelledError(self.reason)

    async def wait(self) -> str:
        if self._cancelled:
            return self.reason
        if self._async_event is None:
            self.bind_loop(asyncio.get_running_loop())
        assert self._async_event is not None
        await self._async_event.wait()
        return self.reason


@dataclass(slots=True)
class RuntimeEvent:
    kind: str
    priority: EventPriority
    payload: dict[str, Any] = field(default_factory=dict)
    session_epoch: int = 0
    task_epoch: int = 0
    trace_id: str = field(default_factory=lambda: uuid.uuid4().hex[:10])
    ts: float = field(default_factory=time.perf_counter)
    wall_ts: float = field(default_factory=time.time)
    seq: int = 0
    task_scoped: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": self.kind,
            "priority": self.priority.name,
            "payload": self.payload,
            "session_epoch": self.session_epoch,
            "task_epoch": self.task_epoch,
            "trace_id": self.trace_id,
            "ts": round(self.ts, 6),
            "wall_ts": round(self.wall_ts, 3),
            "seq": self.seq,
        }


class EpochController:
    """Manages two-level monotonic epochs: session_epoch vs task_epoch."""

    def __init__(self) -> None:
        self._session_epoch = 1
        self._task_epoch = 1
        self._session_token = CancellationToken(task_id="session-1", epoch=1)
        self._task_token = CancellationToken(task_id="task-1", epoch=1)

    @property
    def session_epoch(self) -> int:
        return self._session_epoch

    @property
    def task_epoch(self) -> int:
        return self._task_epoch

    @property
    def session_token(self) -> CancellationToken:
        return self._session_token

    @property
    def task_token(self) -> CancellationToken:
        return self._task_token

    def new_session(self) -> tuple[int, CancellationToken]:
        self._task_token.cancel("new_session")
        self._session_token.cancel("new_session")
        self._session_epoch += 1
        self._task_epoch += 1
        self._session_token = CancellationToken(
            task_id=f"session-{self._session_epoch}",
            epoch=self._session_epoch,
        )
        self._task_token = CancellationToken(
            task_id=f"task-{self._task_epoch}",
            epoch=self._task_epoch,
        )
        return self._session_epoch, self._session_token

    def cancel_active_task(self, reason: str = "user_cancel") -> tuple[int, CancellationToken]:
        """Level-1 cancel: stops active task ONLY; keeps call session & mic alive."""
        old = self._task_token
        old.cancel(reason)
        self._task_epoch += 1
        self._task_token = CancellationToken(
            task_id=f"task-{self._task_epoch}",
            epoch=self._task_epoch,
        )
        return self._task_epoch, self._task_token

    def emergency_stop(self, reason: str = "emergency_stop") -> int:
        """Level-2 cancel: terminates active task AND entire call session."""
        self._task_token.cancel(reason)
        self._session_token.cancel(reason)
        self._session_epoch += 1
        self._task_epoch += 1
        self._session_token = CancellationToken(
            task_id=f"session-{self._session_epoch}",
            epoch=self._session_epoch,
        )
        self._task_token = CancellationToken(
            task_id=f"task-{self._task_epoch}",
            epoch=self._task_epoch,
        )
        return self._session_epoch

    def is_stale(self, event: RuntimeEvent) -> bool:
        if event.session_epoch != 0 and event.session_epoch != self._session_epoch:
            return True
        if event.task_scoped and event.task_epoch != 0 and event.task_epoch < self._task_epoch:
            return True
        return False


class SpanRecorder:
    """Records microsecond-precision stage timestamps per trace_id."""

    def __init__(self, max_traces: int = 400) -> None:
        self._max_traces = max_traces
        self._order: deque[str] = deque()
        self._traces: dict[str, dict[str, Any]] = {}

    def start_trace(self, trace_id: str, t0: float | None = None) -> None:
        now = time.perf_counter() if t0 is None else t0
        if trace_id not in self._traces:
            self._traces[trace_id] = {"trace_id": trace_id, "t0": now, "stages": {}}
            self._order.append(trace_id)
            while len(self._order) > self._max_traces:
                old_id = self._order.popleft()
                self._traces.pop(old_id, None)

    def mark(self, trace_id: str, stage: str, **meta: Any) -> float:
        now = time.perf_counter()
        rec = self._traces.get(trace_id)
        if rec is None:
            rec = {"trace_id": trace_id, "t0": now, "stages": {}}
            self._traces[trace_id] = rec
            self._order.append(trace_id)
            while len(self._order) > self._max_traces:
                old_id = self._order.popleft()
                self._traces.pop(old_id, None)
        elapsed_ms = round((now - rec["t0"]) * 1000.0, 3)
        rec["stages"][stage] = {"ms_since_start": elapsed_ms, "meta": meta}
        return elapsed_ms

    def get(self, trace_id: str) -> dict[str, Any] | None:
        rec = self._traces.get(trace_id)
        if not rec:
            return None
        return {"trace_id": trace_id, "stages": dict(rec["stages"])}

    def recent(self, limit: int = 20) -> list[dict[str, Any]]:
        ids = list(self._order)[-limit:]
        return [{"trace_id": tid, "stages": dict(self._traces[tid]["stages"])} for tid in ids if tid in self._traces]


HandlerFn = Callable[[RuntimeEvent], Awaitable[None] | None]


class _BoundedPriorityHeap:
    """In-memory bounded min-heap that evicts ONLY the lowest-priority item on overflow."""

    def __init__(self, maxsize: int) -> None:
        self.maxsize = max(1, maxsize)
        self._heap: list[tuple[int, int, RuntimeEvent]] = []

    def __len__(self) -> int:
        return len(self._heap)

    def push(self, ev: RuntimeEvent) -> bool:
        """Push event in O(log N) normal / O(1) BACKGROUND overflow — never blocks event loop!"""
        item = (int(ev.priority), ev.seq, ev)
        if len(self._heap) < self.maxsize:
            heapq.heappush(self._heap, item)
            return True

        # O(1) fast path: an incoming BACKGROUND event NEVER evicts anything when full!
        if ev.priority == EventPriority.BACKGROUND:
            return False

        # Find the lowest-priority (largest priority enum value; if tied, oldest seq) entry.
        worst_idx = 0
        worst_key = (self._heap[0][0], -self._heap[0][1])
        for i in range(1, len(self._heap)):
            k = (self._heap[i][0], -self._heap[i][1])
            if k > worst_key:
                worst_key = k
                worst_idx = i

        worst_prio = self._heap[worst_idx][0]
        # Never drop an existing HIGHER-priority item for an incoming lower-priority item!
        if int(ev.priority) > worst_prio:
            return False
        # If incoming has equal priority and it's BACKGROUND, drop incoming to preserve head
        if int(ev.priority) == worst_prio and ev.priority == EventPriority.BACKGROUND:
            return False

        self._heap[worst_idx] = item
        heapq.heapify(self._heap)
        return True

    def pop(self) -> RuntimeEvent | None:
        if not self._heap:
            return None
        return heapq.heappop(self._heap)[2]


@dataclass
class _Subscription:
    pattern: str
    handler: HandlerFn
    concurrent: bool = True
    lane_queue: _BoundedPriorityHeap | None = None
    lane_event: asyncio.Event | None = None
    lane_task: asyncio.Task[None] | None = None


class PriorityEventBus:
    """Zero-head-of-line-blocking, epoch-aware async Priority Event Bus."""

    def __init__(
        self,
        epochs: EpochController | None = None,
        spans: SpanRecorder | None = None,
        maxsize: int = 1024,
        serial_lane_maxsize: int = 128,
    ) -> None:
        self.epochs = epochs or EpochController()
        self.spans = spans or SpanRecorder()
        self._maxsize = maxsize
        self._serial_lane_maxsize = serial_lane_maxsize
        self._seq = itertools.count(1)
        self._heap = _BoundedPriorityHeap(maxsize)
        self._has_items: asyncio.Event | None = None
        self._subs: list[_Subscription] = []
        self._streams: set[asyncio.Queue[RuntimeEvent]] = set()
        self._history: deque[RuntimeEvent] = deque(maxlen=300)
        self._running = False
        self._runner_task: asyncio.Task[None] | None = None
        self._bg_tasks: set[asyncio.Task[Any]] = set()
        self._loop: asyncio.AbstractEventLoop | None = None
        self.stats: dict[str, int] = {
            "published": 0,
            "dispatched": 0,
            "dropped_stale": 0,
            "dropped_overflow": 0,
            "evicted_low_priority": 0,
            "handler_errors": 0,
        }

    def subscribe(self, pattern: str, handler: HandlerFn, *, concurrent: bool = True) -> Callable[[], None]:
        sub = _Subscription(pattern=pattern, handler=handler, concurrent=concurrent)
        if not concurrent and self._running:
            self._start_serial_lane(sub)
        self._subs.append(sub)

        def unsubscribe() -> None:
            try:
                self._subs.remove(sub)
            except ValueError:
                pass
            if sub.lane_task:
                sub.lane_task.cancel()

        return unsubscribe

    def _start_serial_lane(self, sub: _Subscription) -> None:
        if sub.lane_task is not None:
            return
        sub.lane_queue = _BoundedPriorityHeap(self._serial_lane_maxsize)
        sub.lane_event = asyncio.Event()
        sub.lane_task = asyncio.create_task(
            self._serial_lane_worker(sub),
            name=f"pc_runtime.lane:{sub.pattern}",
        )

    async def _serial_lane_worker(self, sub: _Subscription) -> None:
        assert sub.lane_queue is not None and sub.lane_event is not None
        while self._running:
            ev = sub.lane_queue.pop()
            if ev is None:
                sub.lane_event.clear()
                await sub.lane_event.wait()
                continue
            if self.epochs.is_stale(ev):
                self.stats["dropped_stale"] += 1
                self.spans.mark(ev.trace_id, f"bus.lane_stale_drop:{ev.kind}")
                continue
            await self._invoke(sub.handler, ev)

    def attach_stream(self, maxsize: int = 128) -> asyncio.Queue[RuntimeEvent]:
        q: asyncio.Queue[RuntimeEvent] = asyncio.Queue(maxsize=maxsize)
        self._streams.add(q)
        return q

    def detach_stream(self, q: asyncio.Queue[RuntimeEvent]) -> None:
        self._streams.discard(q)

    @staticmethod
    def _matches(pattern: str, kind: str) -> bool:
        if pattern == "*":
            return True
        if pattern.endswith(".*"):
            return kind.startswith(pattern[:-1])
        return pattern == kind

    async def start(self) -> None:
        if self._running:
            return
        self._loop = asyncio.get_running_loop()
        self._has_items = asyncio.Event()
        self._running = True
        for sub in self._subs:
            if not sub.concurrent:
                self._start_serial_lane(sub)
        self._runner_task = asyncio.create_task(self._dispatch_loop(), name="pc_runtime.event_bus")

    async def stop(self) -> None:
        self._running = False
        if self._has_items:
            self._has_items.set()
        if self._runner_task:
            self._runner_task.cancel()
            try:
                await self._runner_task
            except asyncio.CancelledError:
                pass
            self._runner_task = None
        for sub in list(self._subs):
            if sub.lane_task:
                sub.lane_task.cancel()
                try:
                    await sub.lane_task
                except asyncio.CancelledError:
                    pass
                sub.lane_task = None
        for task in list(self._bg_tasks):
            task.cancel()
        if self._bg_tasks:
            await asyncio.gather(*self._bg_tasks, return_exceptions=True)
        self._bg_tasks.clear()

    def publish(
        self,
        kind: str,
        payload: dict[str, Any] | None = None,
        *,
        priority: EventPriority = EventPriority.ACTION,
        trace_id: str | None = None,
        task_scoped: bool = False,
        session_epoch: int | None = None,
        task_epoch: int | None = None,
    ) -> RuntimeEvent:
        """Thread-safe, non-blocking publish with priority-preserving overflow control."""
        ev = RuntimeEvent(
            kind=kind,
            priority=priority,
            payload=dict(payload or {}),
            session_epoch=self.epochs.session_epoch if session_epoch is None else session_epoch,
            task_epoch=self.epochs.task_epoch if task_epoch is None else task_epoch,
            trace_id=trace_id or uuid.uuid4().hex[:10],
            seq=next(self._seq),
            task_scoped=task_scoped,
        )
        self.stats["published"] += 1
        self.spans.mark(ev.trace_id, f"bus.pub:{kind}")

        if self._loop and self._running:
            try:
                running = asyncio.get_running_loop()
            except RuntimeError:
                running = None
            if running is self._loop:
                self._enqueue_nowait(ev)
            else:
                self._loop.call_soon_threadsafe(self._enqueue_nowait, ev)
        return ev

    def _enqueue_nowait(self, ev: RuntimeEvent) -> None:
        was_full = len(self._heap) >= self._heap.maxsize
        accepted = self._heap.push(ev)
        if not accepted:
            self.stats["dropped_overflow"] += 1
            return
        if was_full:
            self.stats["evicted_low_priority"] += 1
        if self._has_items is not None:
            self._has_items.set()

    async def _dispatch_loop(self) -> None:
        """Strictly non-blocking dispatch loop — NEVER awaits subscriber work inline."""
        assert self._has_items is not None
        while self._running:
            ev = self._heap.pop()
            if ev is None:
                self._has_items.clear()
                await self._has_items.wait()
                continue

            if self.epochs.is_stale(ev):
                self.stats["dropped_stale"] += 1
                self.spans.mark(ev.trace_id, f"bus.stale_drop:{ev.kind}")
                continue

            self.stats["dispatched"] += 1
            self._history.append(ev)
            self.spans.mark(ev.trace_id, f"bus.dispatch:{ev.kind}")

            # Push to external streams (bounded, drop oldest on overflow)
            for stream in list(self._streams):
                if stream.full():
                    try:
                        stream.get_nowait()
                    except asyncio.QueueEmpty:
                        pass
                try:
                    stream.put_nowait(ev)
                except asyncio.QueueFull:
                    pass

            for sub in list(self._subs):
                if not self._matches(sub.pattern, ev.kind):
                    continue
                # Express lane: high-priority events (EMERGENCY, MEDIA_INTERRUPT, TASK_CANCEL, SIDE_QUERY)
                # OR concurrent subscribers ALWAYS launch immediately without waiting on any serial lane!
                if sub.concurrent or ev.priority <= EventPriority.SIDE_QUERY:
                    t = asyncio.create_task(self._invoke(sub.handler, ev))
                    self._bg_tasks.add(t)
                    t.add_done_callback(self._bg_tasks.discard)
                else:
                    # Serial subscriber lane: enqueue on subscriber's own worker, NEVER block _dispatch_loop!
                    if sub.lane_queue is None:
                        self._start_serial_lane(sub)
                    assert sub.lane_queue is not None and sub.lane_event is not None
                    if not sub.lane_queue.push(ev):
                        self.stats["dropped_overflow"] += 1
                    else:
                        sub.lane_event.set()

    async def _invoke(self, handler: HandlerFn, ev: RuntimeEvent) -> None:
        try:
            res = handler(ev)
            if asyncio.iscoroutine(res) or isinstance(res, Awaitable):
                await res
        except asyncio.CancelledError:
            raise
        except Exception:
            self.stats["handler_errors"] += 1

    def recent_events(self, limit: int = 30) -> list[dict[str, Any]]:
        return [e.to_dict() for e in list(self._history)[-limit:]]
