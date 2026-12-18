// The ownership core (ownership.ts) kept in the environment's database, one transaction per decision, with a log
// of every claim, handover, held effect and revocation. A device's claim is decided where the task lives, so two
// devices can never both win it.
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as SqlError from "effect/sql/SqlError";
import * as SqlClient from "effect/sql/SqlClient";

import * as Own from "./ownership.ts";

interface Row {
  readonly id: string;
  readonly priority: number;
  readonly ord: number;
  readonly depends_on: string;
  readonly needs_tools: string;
  readonly scopes: string;
  readonly state: Own.TaskState;
  readonly fence: number;
  readonly lease_owner: string | null;
  readonly lease_token: number | null;
  readonly lease_expires_at: number | null;
  readonly pending_id: string | null;
  readonly pending_external: number | null;
  readonly pending_token: number | null;
  readonly held_reason: string | null;
}

const fromRow = (r: Row): Own.Task => ({
  id: r.id,
  priority: Number(r.priority),
  order: Number(r.ord),
  dependsOn: JSON.parse(r.depends_on),
  needsTools: JSON.parse(r.needs_tools),
  scopes: JSON.parse(r.scopes),
  state: r.state,
  fence: Number(r.fence),
  lease:
    r.lease_owner === null
      ? null
      : {
          owner: r.lease_owner,
          token: Number(r.lease_token),
          expiresAt: Number(r.lease_expires_at),
        },
  pending:
    r.pending_id === null
      ? null
      : { id: r.pending_id, external: r.pending_external === 1, token: Number(r.pending_token) },
  heldReason: r.held_reason,
});

export interface LogEntry {
  readonly at: number;
  readonly taskId: string | null;
  readonly device: string | null;
  readonly action: string;
  readonly detail: string | null;
}

type Outcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: Own.Refusal };

export class NishExecution extends Context.Service<
  NishExecution,
  {
    readonly enqueue: (
      task: Parameters<typeof Own.newTask>[0],
    ) => Effect.Effect<boolean, SqlError.SqlError>;
    readonly claim: (
      taskId: string,
      device: Own.DeviceId,
      ttlMs: number,
    ) => Effect.Effect<Outcome<Own.Lease>, SqlError.SqlError>;
    readonly renew: (
      taskId: string,
      token: number,
      ttlMs: number,
    ) => Effect.Effect<Outcome<Own.Lease>, SqlError.SqlError>;
    readonly beginEffect: (
      taskId: string,
      token: number,
      effect: { readonly id: string; readonly external: boolean },
    ) => Effect.Effect<Outcome<null>, SqlError.SqlError>;
    readonly endEffect: (
      taskId: string,
      token: number,
    ) => Effect.Effect<Outcome<null>, SqlError.SqlError>;
    readonly finish: (
      taskId: string,
      token: number,
      state: "done" | "failed",
    ) => Effect.Effect<Outcome<null>, SqlError.SqlError>;
    readonly resolveHeld: (
      taskId: string,
      effectHappened: boolean,
    ) => Effect.Effect<void, SqlError.SqlError>;
    readonly revokeDevice: (
      device: Own.DeviceId,
    ) => Effect.Effect<ReadonlyArray<string>, SqlError.SqlError>;
    readonly plan: (device: Own.DeviceCapacity) => Effect.Effect<Own.Plan, SqlError.SqlError>;
    readonly tasks: Effect.Effect<ReadonlyArray<Own.Task>, SqlError.SqlError>;
    readonly log: (limit: number) => Effect.Effect<ReadonlyArray<LogEntry>, SqlError.SqlError>;
  }
>()("nish/NishExecution") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const load = sql<Row>`SELECT * FROM nish_exec_tasks`.pipe(
    Effect.map((rows) => new Map(rows.map((r) => [r.id, fromRow(r)])) as Own.Ledger),
  );

  const write = (t: Own.Task) => sql`
    INSERT INTO nish_exec_tasks (id, priority, ord, depends_on, needs_tools, scopes, state, fence,
      lease_owner, lease_token, lease_expires_at, pending_id, pending_external, pending_token, held_reason)
    VALUES (${t.id}, ${t.priority}, ${t.order}, ${JSON.stringify(t.dependsOn)}, ${JSON.stringify(t.needsTools)},
      ${JSON.stringify(t.scopes)}, ${t.state}, ${t.fence}, ${t.lease?.owner ?? null}, ${t.lease?.token ?? null},
      ${t.lease?.expiresAt ?? null}, ${t.pending?.id ?? null}, ${t.pending === null ? null : t.pending.external ? 1 : 0},
      ${t.pending?.token ?? null}, ${t.heldReason})
    ON CONFLICT(id) DO UPDATE SET priority = excluded.priority, ord = excluded.ord, depends_on = excluded.depends_on,
      needs_tools = excluded.needs_tools, scopes = excluded.scopes, state = excluded.state, fence = excluded.fence,
      lease_owner = excluded.lease_owner, lease_token = excluded.lease_token,
      lease_expires_at = excluded.lease_expires_at, pending_id = excluded.pending_id,
      pending_external = excluded.pending_external, pending_token = excluded.pending_token,
      held_reason = excluded.held_reason`;

  const record = (
    now: number,
    taskId: string | null,
    device: string | null,
    action: string,
    detail: string | null,
  ) =>
    sql`INSERT INTO nish_exec_log (at, task_id, device, action, detail)
      VALUES (${now}, ${taskId}, ${device}, ${action}, ${detail})`;

  /** Reads, decides with the pure core, writes only what changed, and logs, all in one transaction. */
  const decide = <T>(
    decideWith: (
      ledger: Own.Ledger,
      now: number,
    ) => { readonly ledger: Own.Ledger; readonly value: T },
    log: (
      before: Own.Ledger,
      after: Own.Ledger,
      value: T,
      now: number,
    ) => Effect.Effect<unknown, SqlError.SqlError>,
  ) =>
    sql.withTransaction(
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        // Held effects are marked before any decision reads them.
        const before = Own.sweep(yield* load, now);
        const { ledger: after, value } = decideWith(before, now);
        const original = yield* load;
        for (const task of after.values())
          if (original.get(task.id) !== undefined ? changed(original.get(task.id)!, task) : true)
            yield* write(task);
        for (const task of before.values())
          if (task.state === "held" && original.get(task.id)?.state !== "held")
            yield* record(
              now,
              task.id,
              original.get(task.id)?.lease?.owner ?? null,
              "held",
              task.heldReason,
            );
        yield* log(before, after, value, now);
        return value;
      }),
    );

  const changed = (a: Own.Task, b: Own.Task) => JSON.stringify(a) !== JSON.stringify(b);

  const outcome = <T>(
    action: string,
    taskId: string,
    device: (r: Own.Result<T>, before: Own.Ledger) => string | null,
    run: (ledger: Own.Ledger, now: number) => Own.Result<T>,
  ) =>
    decide(
      (ledger, now) => {
        const r = run(ledger, now);
        return { ledger: r.ok ? r.ledger : ledger, value: r };
      },
      (before, _after, r, now) =>
        record(
          now,
          taskId,
          device(r, before),
          r.ok ? action : `${action}_refused`,
          r.ok ? null : r.reason,
        ),
    ).pipe(
      Effect.map((r): Outcome<T> =>
        r.ok ? { ok: true, value: r.value } : { ok: false, reason: r.reason },
      ),
    );

  const holder = (_r: unknown, before: Own.Ledger, taskId: string) =>
    before.get(taskId)?.lease?.owner ?? null;

  return NishExecution.of({
    enqueue: (input) =>
      decide(
        (ledger) =>
          ledger.has(input.id)
            ? { ledger, value: false }
            : { ledger: new Map(ledger).set(input.id, Own.newTask(input)), value: true },
        (_b, _a, added, now) =>
          added ? record(now, input.id, null, "enqueued", null) : Effect.void,
      ),
    claim: (taskId, device, ttlMs) =>
      outcome(
        "claimed",
        taskId,
        () => device,
        (l, now) => Own.claim(l, taskId, device, now, ttlMs),
      ),
    renew: (taskId, token, ttlMs) =>
      outcome(
        "renewed",
        taskId,
        (r, b) => holder(r, b, taskId),
        (l, now) => Own.renew(l, taskId, token, now, ttlMs),
      ),
    beginEffect: (taskId, token, effect) =>
      outcome(
        `effect_begin:${effect.id}`,
        taskId,
        (r, b) => holder(r, b, taskId),
        (l, now) => Own.beginEffect(l, taskId, token, now, effect),
      ),
    endEffect: (taskId, token) =>
      outcome(
        "effect_end",
        taskId,
        (r, b) => holder(r, b, taskId),
        (l, now) => Own.endEffect(l, taskId, token, now),
      ),
    finish: (taskId, token, state) =>
      outcome(
        state,
        taskId,
        (r, b) => holder(r, b, taskId),
        (l, now) => Own.finish(l, taskId, token, now, state),
      ),
    resolveHeld: (taskId, effectHappened) =>
      decide(
        (ledger) => ({ ledger: Own.resolveHeld(ledger, taskId, effectHappened), value: null }),
        (_b, _a, _v, now) =>
          record(
            now,
            taskId,
            null,
            "resolved",
            effectHappened ? "effect happened" : "effect did not happen",
          ),
      ),
    revokeDevice: (device) =>
      decide(
        (ledger) => {
          const after = Own.revokeDevice(ledger, device);
          const lost = [...ledger.values()]
            .filter((t) => t.lease?.owner === device)
            .map((t) => t.id);
          return { ledger: after, value: lost };
        },
        (_b, _a, lost, now) => record(now, null, device, "revoked", JSON.stringify(lost)),
      ),
    plan: (device) =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        return Own.plan(Own.sweep(yield* load, now), device, now);
      }),
    tasks: load.pipe(Effect.map((l) => [...l.values()])),
    log: (limit) =>
      sql<{
        at: number;
        task_id: string | null;
        device: string | null;
        action: string;
        detail: string | null;
      }>`
        SELECT at, task_id, device, action, detail FROM nish_exec_log ORDER BY seq DESC LIMIT ${limit}`.pipe(
        Effect.map((rows) =>
          rows.map((r) => ({
            at: Number(r.at),
            taskId: r.task_id,
            device: r.device,
            action: r.action,
            detail: r.detail,
          })),
        ),
      ),
  });
});

export const layer = Layer.effect(NishExecution, make);
