import {
  NishTurnQuotaError,
  type NishTurnQuotaRequest,
  type NishTurnQuotaResult,
  type NishTurnQuotaWindow,
  type ServerProviderUsageLimits,
  type ServerProviderUsageWindow,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import * as OrchestrationEventStore from "../persistence/OrchestrationEventStore.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";

interface StoredRow {
  readonly run_id: string;
  readonly thread_id: string;
  readonly provider_instance_id: string | null;
  readonly before_checked_at: string | null;
  readonly before_windows_json: string | null;
  readonly after_checked_at: string | null;
  readonly after_windows_json: string | null;
}

const RUN_EVENTS = new Set(["run.created", "run.updated"]);
const TERMINAL_STATUSES = new Set(["completed", "failed", "cancelled", "interrupted", "errored"]);
const REFRESH_TIMEOUT = "8 seconds";
const RETRY_SCHEDULE = Schedule.spaced("10 seconds");

function roundPercent(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, roundPercent(value)));
}

function parseWindows(json: string | null): ReadonlyArray<ServerProviderUsageWindow> {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? (parsed as ReadonlyArray<ServerProviderUsageWindow>) : [];
  } catch {
    return [];
  }
}

/** Pure helper that turns before/after window snapshots into honest per-turn deltas. */
export function computeTurnQuotaWindows(
  before: ReadonlyArray<ServerProviderUsageWindow>,
  after: ReadonlyArray<ServerProviderUsageWindow>,
): ReadonlyArray<NishTurnQuotaWindow> {
  const beforeById = new Map(before.map((window) => [window.id, window]));
  const afterById = new Map(after.map((window) => [window.id, window]));
  const orderedIds: string[] = [];
  for (const window of after) {
    if (!orderedIds.includes(window.id)) orderedIds.push(window.id);
  }
  for (const window of before) {
    if (!orderedIds.includes(window.id)) orderedIds.push(window.id);
  }
  return orderedIds.map((id) => {
    const prev = beforeById.get(id);
    const next = afterById.get(id);
    const ref = next ?? prev!;
    const beforeUsedPercent = prev ? clampPercent(prev.usedPercent) : null;
    const afterUsedPercent = next ? clampPercent(next.usedPercent) : null;
    const resetDuringTurn =
      prev?.resetsAt !== undefined &&
      next?.resetsAt !== undefined &&
      prev.resetsAt !== next.resetsAt;
    const consumedPercent =
      beforeUsedPercent !== null &&
      afterUsedPercent !== null &&
      !resetDuringTurn &&
      afterUsedPercent >= beforeUsedPercent
        ? roundPercent(afterUsedPercent - beforeUsedPercent)
        : null;
    const remainingPercent =
      afterUsedPercent !== null ? clampPercent(100 - afterUsedPercent) : null;
    return {
      id: ref.id,
      kind: ref.kind,
      label: ref.label,
      ...(ref.windowDurationMins !== undefined
        ? { windowDurationMins: ref.windowDurationMins }
        : {}),
      beforeUsedPercent,
      afterUsedPercent,
      consumedPercent,
      remainingPercent,
      ...(ref.resetsAt !== undefined ? { resetsAt: ref.resetsAt } : {}),
      resetDuringTurn,
    };
  });
}

function ensureTable(sql: SqlClient.SqlClient) {
  return sql`
    CREATE TABLE IF NOT EXISTS nish_run_quota (
      run_id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      provider_instance_id TEXT,
      before_checked_at TEXT,
      before_windows_json TEXT,
      after_checked_at TEXT,
      after_windows_json TEXT,
      updated_at TEXT NOT NULL
    )
  `.pipe(Effect.asVoid);
}

function readLimitsForInstance(
  providerRegistry: ProviderRegistry.ProviderRegistry["Service"],
  providerInstanceId: string | undefined,
): Effect.Effect<ServerProviderUsageLimits | null> {
  if (!providerInstanceId) return Effect.succeed(null);
  return providerRegistry.getProviders.pipe(
    Effect.map((providers) => {
      const provider = providers.find((candidate) => candidate.instanceId === providerInstanceId);
      const limits = provider?.usageLimits;
      if (!limits || limits.windows.length === 0) return null;
      return limits;
    }),
    Effect.orElseSucceed(() => null),
  );
}

function recordBefore(
  sql: SqlClient.SqlClient,
  runId: string,
  threadId: string,
  providerInstanceId: string | undefined,
  limits: ServerProviderUsageLimits | null,
) {
  const now = new Date().toISOString();
  const checkedAt = limits?.checkedAt ?? null;
  const windowsJson = limits ? JSON.stringify(limits.windows) : null;
  return sql`
    INSERT INTO nish_run_quota (
      run_id, thread_id, provider_instance_id,
      before_checked_at, before_windows_json, updated_at
    ) VALUES (
      ${runId}, ${threadId}, ${providerInstanceId ?? null},
      ${checkedAt}, ${windowsJson}, ${now}
    )
    ON CONFLICT(run_id) DO UPDATE SET
      before_checked_at = COALESCE(nish_run_quota.before_checked_at, excluded.before_checked_at),
      before_windows_json = COALESCE(nish_run_quota.before_windows_json, excluded.before_windows_json),
      provider_instance_id = COALESCE(nish_run_quota.provider_instance_id, excluded.provider_instance_id),
      updated_at = excluded.updated_at
  `.pipe(Effect.asVoid);
}

function recordAfter(
  sql: SqlClient.SqlClient,
  runId: string,
  threadId: string,
  providerInstanceId: string | undefined,
  limits: ServerProviderUsageLimits,
) {
  const now = new Date().toISOString();
  const windowsJson = JSON.stringify(limits.windows);
  return sql`
    INSERT INTO nish_run_quota (
      run_id, thread_id, provider_instance_id,
      after_checked_at, after_windows_json, updated_at
    ) VALUES (
      ${runId}, ${threadId}, ${providerInstanceId ?? null},
      ${limits.checkedAt}, ${windowsJson}, ${now}
    )
    ON CONFLICT(run_id) DO UPDATE SET
      after_checked_at = excluded.after_checked_at,
      after_windows_json = excluded.after_windows_json,
      provider_instance_id = COALESCE(nish_run_quota.provider_instance_id, excluded.provider_instance_id),
      updated_at = excluded.updated_at
  `.pipe(Effect.asVoid);
}

export const makeNishTurnQuotaReader = Effect.fn("NishTurnQuota.makeReader")(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* ensureTable(sql).pipe(Effect.ignore);

  return Effect.fn("NishTurnQuota.read")(function* (
    input: NishTurnQuotaRequest,
  ): Effect.Effect<NishTurnQuotaResult, NishTurnQuotaError> {
    const rows = yield* sql<StoredRow>`
      SELECT run_id, thread_id, provider_instance_id,
             before_checked_at, before_windows_json,
             after_checked_at, after_windows_json
      FROM nish_run_quota
      WHERE run_id = ${input.runId}
      LIMIT 1
    `.pipe(
      Effect.mapError((cause) => new NishTurnQuotaError({ message: String(cause) })),
    );
    const row = rows[0];
    if (!row) {
      return {
        runId: input.runId,
        available: false,
        beforeCheckedAt: null,
        afterCheckedAt: null,
        windows: [],
      };
    }
    const before = parseWindows(row.before_windows_json);
    const after = parseWindows(row.after_windows_json);
    const windows = computeTurnQuotaWindows(before, after);
    return {
      runId: input.runId,
      available: windows.length > 0,
      beforeCheckedAt: row.before_checked_at,
      afterCheckedAt: row.after_checked_at,
      windows,
    };
  });
});

interface RunEventPayload {
  readonly id?: string;
  readonly threadId?: string;
  readonly status?: string;
  readonly providerInstanceId?: string;
}

/** Background listener that captures provider quota snapshots at run start and completion. */
export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const events = yield* OrchestrationEventStore.OrchestrationEventStore;
    const providerRegistry = yield* ProviderRegistry.ProviderRegistry;

    yield* ensureTable(sql).pipe(Effect.ignore);

    const handleRunEvent = (payload: RunEventPayload) =>
      Effect.gen(function* () {
        const runId = payload.id;
        const threadId = payload.threadId;
        const status = payload.status;
        const providerInstanceId = payload.providerInstanceId;
        if (!runId || !threadId || !status) return;

        if (status === "running" || status === "queued" || status === "preparing") {
          const existing = yield* sql<{ readonly before_checked_at: string | null }>`
            SELECT before_checked_at FROM nish_run_quota WHERE run_id = ${runId} LIMIT 1
          `.pipe(Effect.orElseSucceed(() => []));
          if (existing[0]?.before_checked_at) return;
          const limits = yield* readLimitsForInstance(providerRegistry, providerInstanceId);
          yield* recordBefore(sql, runId, threadId, providerInstanceId, limits).pipe(Effect.ignore);
          return;
        }

        if (TERMINAL_STATUSES.has(status)) {
          const existing = yield* sql<{
            readonly before_checked_at: string | null;
            readonly after_checked_at: string | null;
          }>`
            SELECT before_checked_at, after_checked_at
            FROM nish_run_quota WHERE run_id = ${runId} LIMIT 1
          `.pipe(Effect.orElseSucceed(() => []));
          if (existing[0]?.after_checked_at) return;

          const immediate = yield* readLimitsForInstance(providerRegistry, providerInstanceId);
          const beforeCheckedAt = existing[0]?.before_checked_at ?? null;
          if (immediate) {
            yield* recordAfter(sql, runId, threadId, providerInstanceId, immediate).pipe(
              Effect.ignore,
            );
          }

          // If no newer reading arrived during the turn, do one lightweight limitsOnly refresh.
          const needsRefresh =
            providerInstanceId !== undefined &&
            (!immediate || (beforeCheckedAt !== null && immediate.checkedAt === beforeCheckedAt));
          if (needsRefresh) {
            yield* Effect.gen(function* () {
              yield* providerRegistry
                .refreshUsageLimits(
                  providerInstanceId as Parameters<typeof providerRegistry.refreshUsageLimits>[0],
                  { fresh: false },
                )
                .pipe(Effect.timeout(REFRESH_TIMEOUT), Effect.ignore);
              const refreshed = yield* readLimitsForInstance(providerRegistry, providerInstanceId);
              if (refreshed) {
                yield* recordAfter(sql, runId, threadId, providerInstanceId, refreshed).pipe(
                  Effect.ignore,
                );
              }
            }).pipe(Effect.forkDetach);
          }
        }
      });

    yield* Stream.unwrap(
      events.latestApplicationSequence.pipe(
        Effect.map((afterSequence) =>
          events.streamApplicationEvents({ afterSequence }).pipe(
            Stream.filter(
              (stored) => "event" in stored && RUN_EVENTS.has(stored.event.type),
            ),
          ),
        ),
      ),
    ).pipe(
      Stream.runForEach((stored) => {
        if (!("event" in stored)) return Effect.void;
        return handleRunEvent(stored.event.payload as unknown as RunEventPayload).pipe(
          Effect.ignore,
        );
      }),
      Effect.tapCause((cause) =>
        Effect.logWarning("nish turn quota listener failed", { cause }),
      ),
      Effect.retry(RETRY_SCHEDULE),
      Effect.forkScoped,
    );
  }),
);
