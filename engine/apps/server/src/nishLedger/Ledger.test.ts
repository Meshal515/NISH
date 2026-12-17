import { assert, describe, it } from "@effect/vitest";
import { ProjectId, ThreadId } from "@t3tools/contracts";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../persistence/Migrations.ts";
import { joinMentions, linkedFiles, placeFile } from "./files.ts";
import { makeNishLedger } from "./Ledger.ts";

describe("linkedFiles", () => {
  it("keeps the files a reply hands over and nothing else", () => {
    assert.deepStrictEqual(
      [...linkedFiles(
        "جاهز: [التقرير](/work/out/report.pdf) و[الكود](src/a.ts#L10) و[موقع](https://example.com/a.html) " +
          "[قسم](#top) [مجلد](/work/out/) [بمسافة](</work/my file.html>) ![صورة](out/%D8%B5.png) [سطر](src/b.ts:12)",
      ).keys()],
      ["/work/out/report.pdf", "src/a.ts", "/work/my file.html", "out/ص.png", "src/b.ts"],
    );
  });
});

describe("placeFile", () => {
  it("names a file from its chat's folder, and fully outside it", () => {
    assert.strictEqual(placeFile("/work/src/a.ts", "/work").path, "src/a.ts");
    assert.strictEqual(placeFile("src/a.ts", "/work").absolute, "/work/src/a.ts");
    assert.deepStrictEqual(placeFile("/sdcard/x.pdf", "/work"), {
      absolute: "/sdcard/x.pdf",
      path: "/sdcard/x.pdf",
      root: null,
    });
  });
});

describe("joinMentions", () => {
  const mention = {
    root: "/work",
    threadId: "t",
    projectId: null,
    runId: "r",
    messageId: null,
    quote: null,
    at: "2026-01-01T10:00:00.000Z",
    from: "agent",
    change: "modified",
    handedOver: false,
    additions: 4,
    deletions: 1,
    providerInstanceId: "claude",
    model: null,
  } as const;
  it("lists a file once for a reply that edited, snapshotted and linked it", () => {
    const files = joinMentions([
      { ...mention, rawPath: "/work/out/a.html" },
      { ...mention, rawPath: "out/a.html", change: "added", additions: 6 },
      { ...mention, rawPath: "/work/out/a.html", change: "named", handedOver: true, messageId: "m", additions: 0 },
      { ...mention, rawPath: "out/a.html", runId: "later", at: "2026-01-01T12:00:00.000Z" },
    ]);
    assert.strictEqual(files.length, 2);
    assert.strictEqual(files[0]?.runId, "later");
    assert.deepInclude(files[1], {
      path: "out/a.html",
      change: "added",
      handedOver: true,
      messageId: "m",
      additions: 6,
      deletions: 1,
    });
  });
});

const seed = Effect.gen(function* () {
  yield* runMigrations();
  const sql = yield* SqlClient.SqlClient;
  const at = "2026-01-01T10:00:00.000Z";
  const json = (value: unknown) => JSON.stringify(value);
  for (const [id, project, deleted] of [
    ["a", "p", null],
    ["b", "other", null],
    ["gone", "p", at],
  ] as const) {
    yield* sql`INSERT INTO orchestration_v2_projection_threads ${sql.insert({
      thread_id: id,
      project_id: project,
      title: id,
      default_provider: "claudeAgent",
      runtime_mode: "full-access",
      interaction_mode: "default",
      created_at: at,
      updated_at: at,
      deleted_at: deleted,
      payload_json: json({ worktreePath: "/nowhere" }),
      provider_instance_id: "claude-two",
    })}`;
    yield* sql`INSERT INTO orchestration_v2_projection_runs ${sql.insert({
      run_id: `run-${id}`,
      thread_id: id,
      ordinal: 1,
      provider: "claudeAgent",
      status: "completed",
      requested_at: at,
      completed_at: at,
      payload_json: json({ modelSelection: { model: "opus" } }),
      provider_instance_id: "claude-two",
    })}`;
    yield* sql`INSERT INTO orchestration_v2_projection_turn_items ${sql.insert({
      turn_item_id: `item-${id}`,
      thread_id: id,
      run_id: `run-${id}`,
      ordinal: 1,
      type: "file_change",
      status: "completed",
      updated_at: at,
      payload_json: json({ fileName: "/nowhere/src/a.ts", additions: 3, deletions: 1 }),
    })}`;
    yield* sql`INSERT INTO orchestration_v2_projection_run_attempts ${sql.insert({
      attempt_id: `attempt-${id}`,
      thread_id: id,
      run_id: `run-${id}`,
      attempt_ordinal: 1,
      root_node_id: `node-${id}`,
      provider: "claudeAgent",
      provider_thread_id: `native-${id}`,
      status: "completed",
      payload_json: "{}",
      provider_instance_id: "claude-two",
    })}`;
    yield* sql`INSERT INTO orchestration_v2_projection_provider_turns ${sql.insert({
      provider_turn_id: `turn-${id}`,
      thread_id: id,
      provider_thread_id: `native-${id}`,
      node_id: `node-${id}`,
      run_attempt_id: `attempt-${id}`,
      ordinal: 1,
      status: "completed",
      started_at: at,
      completed_at: "2026-01-01T10:01:30.000Z",
      payload_json: json({
        turnTokenUsage: {
          usageStatus: "complete",
          inputTokens: 100,
          cachedInputTokens: 70,
          cacheCreationTokens: 10,
          outputTokens: 30,
          reasoningTokens: 5,
        },
      }),
    })}`;
  }
});

it.effect("reads the files of one project and leaves deleted chats out", () =>
  Effect.gen(function* () {
    yield* seed;
    const read = yield* makeNishLedger();
    const all = yield* read({ type: "files" });
    const one = yield* read({ type: "files", projectId: ProjectId.make("p") });
    const chat = yield* read({ type: "files", threadId: ThreadId.make("b") });
    assert.lengthOf(all.type === "files" ? all.files : [], 2);
    assert.lengthOf(chat.type === "files" ? chat.files : [], 1);
    assert.deepInclude(one.type === "files" ? one.files[0] : undefined, {
      path: "src/a.ts",
      threadId: ThreadId.make("a"),
      additions: 3,
      model: "opus",
      change: "modified",
    });
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);

it.effect("splits each reply's tokens without counting the cache twice", () =>
  Effect.gen(function* () {
    yield* seed;
    const read = yield* makeNishLedger();
    const range = { type: "usage", since: "2026-01-01T00:00:00.000Z", until: "2026-01-02T00:00:00.000Z" } as const;
    const day = yield* read(range);
    const later = yield* read({ ...range, since: "2026-01-01T11:00:00.000Z" });
    assert.lengthOf(day.type === "usage" ? day.turns : [], 3);
    assert.lengthOf(later.type === "usage" ? later.turns : [], 0);
    assert.deepInclude(day.type === "usage" ? day.turns[0] : undefined, {
      inputTokens: 20,
      cachedInputTokens: 70,
      cacheCreationTokens: 10,
      outputTokens: 30,
      durationMs: 90_000,
      edits: 1,
      reported: true,
    });
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
