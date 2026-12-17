import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import {
  NishLedgerError,
  NishLedgerRequest,
  NishLedgerResult,
  type OrchestrationV2CheckpointFileSummary,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import { changeOf, type FileMention, joinMentions, linkedFiles, plainText } from "./files.ts";

const FILES_SHOWN = 600;
const ROWS_READ = 1500;
const TURNS_READ = 5000;
const RUNS_NAMED = 400;

const decode = Schema.decodeUnknownEffect(NishLedgerResult);

interface Origin {
  readonly threadId: string;
  readonly projectId: string | null;
  readonly root: string | null;
  readonly runId: string | null;
  readonly at: string;
  readonly provider: string | null;
  readonly model: string | null;
}

const origin = (row: Origin) => ({
  root: row.root,
  threadId: row.threadId,
  projectId: row.projectId,
  runId: row.runId,
  at: row.at,
  providerInstanceId: row.provider,
  model: row.model,
});

const count = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

const sizeOf = (path: string) =>
  Effect.promise(() =>
    NodeFSP.stat(path).then(
      (stat) => (stat.isFile() ? stat.size : undefined),
      () => undefined,
    ),
  );

/** Reads the chats' own record across all of them. Nothing here writes. */
export const makeNishLedger = Effect.fn("NishLedger.make")(function* () {
  const sql = yield* SqlClient.SqlClient;

  const files = Effect.fn("NishLedger.files")(function* (
    input: Extract<NishLedgerRequest, { type: "files" }>,
  ) {
    const project = input.projectId ?? null;
    const thread = input.threadId ?? null;
    // Every read starts from the chats in scope and follows their own index.
    const scope = sql`t.deleted_at IS NULL AND (${project} IS NULL OR t.project_id=${project})
 AND (${thread} IS NULL OR t.thread_id=${thread})`;
    const chat = sql`t.thread_id AS threadId, t.project_id AS projectId,
 coalesce(json_extract(t.payload_json,'$.worktreePath'), p.workspace_root) AS root`;
    const reply = sql`coalesce(r.provider_instance_id, r.provider) AS provider,
 json_extract(r.payload_json,'$.modelSelection.model') AS model`;

    const edits = yield* sql<Origin & { name: string; additions: number | null; deletions: number | null; changes: string | null }>`
SELECT ${chat}, i.run_id AS runId, i.updated_at AS at, ${reply},
 json_extract(i.payload_json,'$.fileName') AS name, json_extract(i.payload_json,'$.additions') AS additions,
 json_extract(i.payload_json,'$.deletions') AS deletions, json_extract(i.payload_json,'$.changes') AS changes
FROM orchestration_v2_projection_threads t
JOIN orchestration_v2_projection_turn_items i ON i.thread_id=t.thread_id AND i.type='file_change' AND i.status='completed'
LEFT JOIN orchestration_v2_projection_runs r ON r.run_id=i.run_id
LEFT JOIN projection_projects p ON p.project_id=t.project_id
WHERE ${scope} ORDER BY i.updated_at DESC LIMIT ${ROWS_READ}`;

    const snapshots = yield* sql<Origin & { files: string }>`
SELECT ${chat}, c.run_id AS runId, c.captured_at AS at, ${reply}, json_extract(c.payload_json,'$.files') AS files
FROM orchestration_v2_projection_threads t
JOIN orchestration_v2_projection_checkpoints c ON c.thread_id=t.thread_id AND c.status<>'stale'
 AND json_array_length(c.payload_json,'$.files')>0
LEFT JOIN orchestration_v2_projection_runs r ON r.run_id=c.run_id
LEFT JOIN projection_projects p ON p.project_id=t.project_id
WHERE ${scope} ORDER BY c.captured_at DESC LIMIT 400`;

    const replies = yield* sql<Origin & { messageId: string; text: string }>`
SELECT ${chat}, m.run_id AS runId, m.created_at AS at, ${reply}, m.message_id AS messageId,
 json_extract(m.payload_json,'$.text') AS text
FROM orchestration_v2_projection_threads t
JOIN orchestration_v2_projection_messages m ON m.thread_id=t.thread_id AND m.role='assistant' AND m.streaming=0
 AND instr(m.payload_json,'](')>0
LEFT JOIN orchestration_v2_projection_runs r ON r.run_id=m.run_id
LEFT JOIN projection_projects p ON p.project_id=t.project_id
WHERE ${scope} ORDER BY m.created_at DESC LIMIT ${ROWS_READ}`;

    const sent = yield* sql<Origin & { messageId: string; attachments: string }>`
SELECT ${chat}, m.run_id AS runId, m.created_at AS at, NULL AS provider, NULL AS model, m.message_id AS messageId,
 json_extract(m.payload_json,'$.attachments') AS attachments
FROM orchestration_v2_projection_threads t
JOIN orchestration_v2_projection_messages m ON m.thread_id=t.thread_id AND m.role='user'
 AND json_array_length(m.payload_json,'$.attachments')>0
LEFT JOIN projection_projects p ON p.project_id=t.project_id
WHERE ${scope} ORDER BY m.created_at DESC LIMIT 400`;

    const base = { messageId: null, quote: null, from: "agent", handedOver: false, additions: 0, deletions: 0 } as const;
    const mentions: FileMention[] = [];
    for (const row of edits) {
      const changes = row.changes
        ? (JSON.parse(row.changes) as ReadonlyArray<{ path: string; operation: string; mimeType?: string }>)
        : [];
      if (changes.length < 2) {
        if (row.name)
          mentions.push({
            ...base,
            ...origin(row),
            rawPath: changes[0]?.path ?? row.name,
            change: changeOf(changes[0]?.operation),
            additions: count(row.additions),
            deletions: count(row.deletions),
            mimeType: changes[0]?.mimeType,
          });
        continue;
      }
      for (const change of changes)
        mentions.push({
          ...base,
          ...origin(row),
          rawPath: change.path,
          change: changeOf(change.operation),
          mimeType: change.mimeType,
        });
    }
    for (const row of snapshots)
      for (const file of JSON.parse(row.files) as ReadonlyArray<OrchestrationV2CheckpointFileSummary>)
        mentions.push({
          ...base,
          ...origin(row),
          rawPath: file.path,
          change: changeOf(file.kind),
          additions: count(file.additions),
          deletions: count(file.deletions),
        });
    for (const row of replies)
      for (const [rawPath, label] of linkedFiles(row.text ?? ""))
        mentions.push({
          ...base,
          ...origin(row),
          rawPath,
          messageId: row.messageId,
          quote: label || null,
          change: "named",
          handedOver: true,
        });
    for (const row of sent)
      for (const file of JSON.parse(row.attachments) as ReadonlyArray<{
        id: string;
        name: string;
        mimeType: string;
        sizeBytes: number;
      }>)
        mentions.push({
          ...base,
          ...origin(row),
          from: "user",
          rawPath: file.name,
          messageId: row.messageId,
          change: "sent",
          attachmentId: file.id,
          mimeType: file.mimeType,
          sizeBytes: count(file.sizeBytes),
        });

    const all = joinMentions(mentions);
    const shown = all.slice(0, FILES_SHOWN);
    const sized = yield* Effect.forEach(
      shown,
      (file) =>
        file.from === "user" || file.change === "deleted"
          ? Effect.succeed(file)
          : sizeOf(file.root ? NodePath.resolve(file.root, file.path) : file.path).pipe(
              Effect.map((sizeBytes) => ({ ...file, sizeBytes })),
            ),
      { concurrency: 16 },
    );
    // A file the reply never named still belongs to a reply: its last words are the way back.
    const silent = [
      ...new Set(sized.flatMap((file) => (file.messageId === null && file.runId ? [file.runId] : []))),
    ].slice(0, RUNS_NAMED);
    const endings = new Map<string, { messageId: string; quote: string | null }>();
    if (silent.length > 0) {
      const rows = yield* sql<{ runId: string; messageId: string; text: string | null }>`
SELECT run_id AS runId, message_id AS messageId, substr(json_extract(payload_json,'$.text'),1,400) AS text
FROM orchestration_v2_projection_messages WHERE run_id IN ${sql.in(silent)} AND role='assistant'
ORDER BY created_at`;
      for (const row of rows) {
        const line = (row.text ?? "").split("\n").map(plainText).find((words) => words.length > 0);
        endings.set(row.runId, { messageId: row.messageId, quote: line?.slice(0, 60).trim() || null });
      }
    }
    return {
      type: "files" as const,
      // A reply can name a file that was never there; what an agent wrote stays listed even once it is gone.
      files: sized
        .filter((file) => file.change !== "named" || file.sizeBytes !== undefined)
        .map((file) => ({ ...file, ...(file.messageId === null && file.runId ? endings.get(file.runId) : {}) })),
      truncated: all.length > shown.length,
    };
  });

  const usage = Effect.fn("NishLedger.usage")(function* (
    input: Extract<NishLedgerRequest, { type: "usage" }>,
  ) {
    const rows = yield* sql<{
      threadId: string;
      projectId: string | null;
      runId: string;
      provider: string | null;
      model: string | null;
      at: string;
      done: string | null;
      status: string;
      usage: string | null;
      commands: number | null;
      edits: number | null;
      searches: number | null;
      tools: number | null;
    }>`
WITH turns AS (
 SELECT pt.thread_id, pt.run_attempt_id, pt.started_at, pt.completed_at, pt.status,
  json_extract(pt.payload_json,'$.turnTokenUsage') AS usage, a.run_id, a.provider_instance_id, a.provider
 FROM orchestration_v2_projection_provider_turns pt
 JOIN orchestration_v2_projection_run_attempts a ON a.attempt_id=pt.run_attempt_id
 WHERE pt.started_at>=${input.since} AND pt.started_at<${input.until}
 ORDER BY pt.started_at DESC LIMIT ${TURNS_READ + 1}
), work AS (
 SELECT i.run_id, sum(i.type='command_execution') AS commands, sum(i.type='file_change') AS edits,
  sum(i.type IN ('web_search','file_search')) AS searches, sum(i.type IN ('dynamic_tool','subagent')) AS tools
 FROM orchestration_v2_projection_turn_items i WHERE i.run_id IN (SELECT run_id FROM turns) GROUP BY i.run_id
)
SELECT turns.thread_id AS threadId, t.project_id AS projectId, turns.run_id AS runId,
 coalesce(turns.provider_instance_id, turns.provider) AS provider,
 coalesce(json_extract(turns.usage,'$.models[0]'), json_extract(r.payload_json,'$.modelSelection.model')) AS model,
 turns.started_at AS at, turns.completed_at AS done, turns.status AS status, turns.usage AS usage,
 work.commands, work.edits, work.searches, work.tools
FROM turns JOIN orchestration_v2_projection_runs r ON r.run_id=turns.run_id
LEFT JOIN orchestration_v2_projection_threads t ON t.thread_id=turns.thread_id
LEFT JOIN work ON work.run_id=turns.run_id
ORDER BY turns.started_at DESC`;
    // A reply that was resumed has several turns; its work is counted once.
    const counted = new Set<string>();
    const turns = rows.slice(0, TURNS_READ).map((row) => {
      const used = (row.usage ? JSON.parse(row.usage) : {}) as Record<string, unknown>;
      const other = (used.otherUsage ?? {}) as Record<string, unknown>;
      const cached = count(used.cachedInputTokens);
      const written = count(used.cacheCreationTokens);
      const first = !counted.has(row.runId);
      counted.add(row.runId);
      const spent = row.done ? Date.parse(row.done) - Date.parse(row.at) : 0;
      return {
        threadId: row.threadId,
        projectId: row.projectId,
        runId: row.runId,
        providerInstanceId: row.provider,
        model: row.model,
        at: row.at,
        durationMs: count(spent),
        status: row.status,
        reported:
          used.localCommand !== true &&
          (used.inputTokens !== undefined || used.outputTokens !== undefined),
        inputTokens: Math.max(0, count(used.inputTokens) - cached - written),
        cachedInputTokens: cached,
        cacheCreationTokens: written,
        outputTokens: count(used.outputTokens),
        reasoningTokens: count(used.reasoningTokens),
        helperTokens: count(other.inputTokens) + count(other.outputTokens),
        commands: first ? count(row.commands) : 0,
        edits: first ? count(row.edits) : 0,
        searches: first ? count(row.searches) : 0,
        tools: first ? count(row.tools) : 0,
      };
    });
    return { type: "usage" as const, turns, truncated: rows.length > TURNS_READ };
  });

  return (input: NishLedgerRequest): Effect.Effect<NishLedgerResult, NishLedgerError> =>
    Effect.gen(function* () {
      const result = input.type === "files" ? yield* files(input) : yield* usage(input);
      return yield* decode(result);
    }).pipe(
      Effect.tapError((error) => Effect.logWarning("nish ledger could not be read", { error: String(error) })),
      Effect.mapError(() => new NishLedgerError({ reason: "storage" })),
    );
});
