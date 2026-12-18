// Who runs a task, so that no two devices ever run it at once. Pure state over a ledger: persistence, renewal
// timers and the wire come later and call these functions.
//
// Rules (docs/nish/PAIRING.md): a device runs a task only under an unexpired lease; every write carries the
// lease's fencing token and an older token is refused; nobody takes a task over before its lease runs out; an
// external effect whose outcome is unknown holds the task for the user, never for an automatic retry; revoking a
// device drops its leases at once; a move never widens the task's scopes.

export type DeviceId = string;

export interface Lease {
  readonly owner: DeviceId;
  readonly token: number;
  readonly expiresAt: number;
}

export interface PendingEffect {
  readonly id: string;
  /** Leaves the device (publish, push, a message, a payment). Unknown outcomes of these are never replayed. */
  readonly external: boolean;
  readonly token: number;
}

export type TaskState = "queued" | "running" | "held" | "done" | "failed";

export interface Task {
  readonly id: string;
  readonly priority: number;
  readonly order: number;
  readonly dependsOn: ReadonlyArray<string>;
  readonly needsTools: ReadonlyArray<string>;
  readonly scopes: ReadonlyArray<string>;
  readonly state: TaskState;
  /** The last token issued for this task. Only grows. */
  readonly fence: number;
  readonly lease: Lease | null;
  readonly pending: PendingEffect | null;
  readonly heldReason: string | null;
}

export type Ledger = ReadonlyMap<string, Task>;

export const newTask = (
  input: Pick<Task, "id"> &
    Partial<Pick<Task, "priority" | "order" | "dependsOn" | "needsTools" | "scopes">>,
): Task => ({
  priority: 0,
  order: 0,
  dependsOn: [],
  needsTools: [],
  scopes: [],
  ...input,
  state: "queued",
  fence: 0,
  lease: null,
  pending: null,
  heldReason: null,
});

const put = (ledger: Ledger, task: Task): Ledger => new Map(ledger).set(task.id, task);
const live = (lease: Lease | null, now: number): lease is Lease =>
  lease !== null && lease.expiresAt > now;

export type Refusal =
  | "unknown_task"
  | "finished"
  | "held"
  | "leased_elsewhere"
  | "waiting_dependency"
  | "stale_token"
  | "lease_expired";

export type Result<T> =
  | { readonly ok: true; readonly ledger: Ledger; readonly value: T }
  | { readonly ok: false; readonly reason: Refusal };

/** Takes a task. A lease that has not run out belongs to its holder, even if that device looks gone. */
export function claim(
  ledger: Ledger,
  taskId: string,
  device: DeviceId,
  now: number,
  ttlMs: number,
): Result<Lease> {
  const task = ledger.get(taskId);
  if (!task) return { ok: false, reason: "unknown_task" };
  if (task.state === "done" || task.state === "failed") return { ok: false, reason: "finished" };
  if (task.state === "held") return { ok: false, reason: "held" };
  if (live(task.lease, now) && task.lease.owner !== device)
    return { ok: false, reason: "leased_elsewhere" };
  if (task.dependsOn.some((d) => ledger.get(d)?.state !== "done"))
    return { ok: false, reason: "waiting_dependency" };
  // The holder died mid-effect: what it did outside is unknown, so a person decides (see sweep).
  if (task.pending?.external) return { ok: false, reason: "held" };
  const lease = { owner: device, token: task.fence + 1, expiresAt: now + ttlMs };
  return {
    ok: true,
    ledger: put(ledger, { ...task, state: "running", fence: lease.token, lease, pending: null }),
    value: lease,
  };
}

/** Marks tasks whose holder's lease ran out in the middle of an external effect as held, for a person. */
export function sweep(ledger: Ledger, now: number): Ledger {
  let next: Map<string, Task> | null = null;
  for (const task of ledger.values()) {
    if (task.state !== "running" || live(task.lease, now) || !task.pending?.external) continue;
    next ??= new Map(ledger);
    next.set(task.id, {
      ...task,
      state: "held",
      lease: null,
      heldReason: `unknown outcome of ${task.pending.id}`,
    });
  }
  return next ?? ledger;
}

/** Every write and every renewal goes through here: the current, unexpired token only. */
export function checkFence(
  ledger: Ledger,
  taskId: string,
  token: number,
  now: number,
): Refusal | null {
  const task = ledger.get(taskId);
  if (!task) return "unknown_task";
  if (!task.lease || task.lease.token !== token) return "stale_token";
  if (task.lease.expiresAt <= now) return "lease_expired";
  return null;
}

export function renew(
  ledger: Ledger,
  taskId: string,
  token: number,
  now: number,
  ttlMs: number,
): Result<Lease> {
  const refusal = checkFence(ledger, taskId, token, now);
  if (refusal) return { ok: false, reason: refusal };
  const task = ledger.get(taskId)!;
  const lease = { ...task.lease!, expiresAt: now + ttlMs };
  return { ok: true, ledger: put(ledger, { ...task, lease }), value: lease };
}

/** Recorded before the effect runs, so a crash in the middle is visible to whoever looks next. */
export function beginEffect(
  ledger: Ledger,
  taskId: string,
  token: number,
  now: number,
  effect: { id: string; external: boolean },
): Result<null> {
  const refusal = checkFence(ledger, taskId, token, now);
  if (refusal) return { ok: false, reason: refusal };
  const task = ledger.get(taskId)!;
  return { ok: true, ledger: put(ledger, { ...task, pending: { ...effect, token } }), value: null };
}

export function endEffect(
  ledger: Ledger,
  taskId: string,
  token: number,
  now: number,
): Result<null> {
  const refusal = checkFence(ledger, taskId, token, now);
  if (refusal) return { ok: false, reason: refusal };
  const task = ledger.get(taskId)!;
  return { ok: true, ledger: put(ledger, { ...task, pending: null }), value: null };
}

export function finish(
  ledger: Ledger,
  taskId: string,
  token: number,
  now: number,
  state: "done" | "failed",
): Result<null> {
  const refusal = checkFence(ledger, taskId, token, now);
  if (refusal) return { ok: false, reason: refusal };
  const task = ledger.get(taskId)!;
  return {
    ok: true,
    ledger: put(ledger, { ...task, state, lease: null, pending: null }),
    value: null,
  };
}

/** The person answered for a held task: the effect happened, or it did not and may run again. */
export function resolveHeld(ledger: Ledger, taskId: string, effectHappened: boolean): Ledger {
  const task = ledger.get(taskId);
  if (!task || task.state !== "held") return ledger;
  return put(ledger, {
    ...task,
    state: effectHappened ? "done" : "queued",
    pending: null,
    heldReason: null,
  });
}

/**
 * A device loses access now. Its leases end and their tokens stop working; its tasks wait for another device,
 * except those caught mid-effect outside, which wait for a person.
 */
export function revokeDevice(ledger: Ledger, device: DeviceId): Ledger {
  const next = new Map(ledger);
  for (const task of ledger.values()) {
    if (task.lease?.owner !== device) continue;
    next.set(
      task.id,
      task.pending?.external
        ? {
            ...task,
            state: "held",
            lease: null,
            heldReason: `device revoked during ${task.pending.id}`,
          }
        : { ...task, state: "queued", lease: null, pending: null },
    );
  }
  return next;
}

export interface DeviceCapacity {
  readonly id: DeviceId;
  readonly slots: number;
  readonly tools: ReadonlySet<string>;
  readonly scopes: ReadonlyArray<string>;
}

export interface Plan {
  readonly start: ReadonlyArray<string>;
  readonly waitingTools: ReadonlyArray<string>;
  readonly queued: ReadonlyArray<string>;
}

/** What this device should start now: free slots, highest priority first, dependencies done, tools present. */
export function plan(ledger: Ledger, device: DeviceCapacity, now: number): Plan {
  const running = [...ledger.values()].filter(
    (t) => t.state === "running" && t.lease?.owner === device.id && live(t.lease, now),
  ).length;
  const ready: Task[] = [];
  const waitingTools: string[] = [];
  const queued: string[] = [];
  for (const task of ledger.values()) {
    const free =
      task.state === "queued" ||
      (task.state === "running" && !live(task.lease, now) && !task.pending?.external);
    if (!free) continue;
    if (task.dependsOn.some((d) => ledger.get(d)?.state !== "done")) {
      queued.push(task.id);
      continue;
    }
    if (task.needsTools.some((tool) => !device.tools.has(tool))) {
      waitingTools.push(task.id);
      continue;
    }
    // A task may run only where the device allows everything it was granted.
    if (task.scopes.some((s) => !device.scopes.includes(s))) {
      waitingTools.push(task.id);
      continue;
    }
    ready.push(task);
  }
  ready.sort((a, b) => b.priority - a.priority || a.order - b.order);
  const slots = Math.max(0, device.slots - running);
  return {
    start: ready.slice(0, slots).map((t) => t.id),
    waitingTools,
    queued: [...queued, ...ready.slice(slots).map((t) => t.id)],
  };
}
