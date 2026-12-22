import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerConfig from "../config.ts";
import {
  ThreadManagementService,
  type ThreadManagementSendInput,
} from "../orchestration-v2/ThreadManagementService.ts";
import { ProviderRegistry } from "../provider/ProviderRegistry.ts";
import { runMigrationsWithNish } from "../persistence/NishMigrations.ts";
import * as Orb from "./Orb.ts";

const accounts = [
  {
    instanceId: "claude",
    driver: "claudeAgent",
    displayName: "Claude",
    enabled: true,
    installed: true,
    auth: { status: "authenticated" },
    models: [{ slug: "sonnet", name: "Sonnet", isCustom: false, capabilities: null }],
  },
];

const database = NodeSqliteClient.layer({ filename: ":memory:" });

const seed = Effect.gen(function* () {
  yield* runMigrationsWithNish();
  const sql = yield* SqlClient.SqlClient;
  const thread = Effect.fn("test.thread")(function* (id: string, relation: string | null) {
    const data = JSON.stringify({
      projectId: "repo",
      title: "Chat " + id,
      modelSelection: { instanceId: "claude", model: "opus" },
      lineage: { relationshipToParent: relation },
    });
    yield* sql`INSERT INTO orchestration_v2_projection_threads (
      thread_id, project_id, title, default_provider, runtime_mode, interaction_mode,created_at,updated_at,payload_json
    ) VALUES (${id}, 'repo', 'x', 'claude', 'full-access', 'default', '0', '0', ${data})`;
  });
  const message = Effect.fn("test.message")(function* (
    id: string,
    threadId: string,
    role: "user" | "assistant",
    at: string,
    more: { text: string; createdBy?: string; runId?: string; streaming?: boolean },
  ) {
    const data = JSON.stringify({ createdBy: "user", ...more });
    yield* sql`INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
      VALUES(${id},${threadId},${role},${more.streaming ? 1 : 0},${at},'0',${data})`;
  });
  yield* thread("old", null);
  yield* thread("now", null);
  yield* thread("child", "subagent");
  yield* message("m1", "old", "user", "2026-01-01", { text: "first" });
  yield* message("m2", "now", "user", "2026-01-02", { text: "then" });
  yield* message("m3", "old", "user", "2026-01-03", { text: "by an agent", createdBy: "agent" });
  yield* message("m4", "child", "user", "2026-01-04", { text: "task" });
  yield* message("m5", "now", "assistant", "2026-01-02T1", { text: "  " });
  yield* message("m6", "now", "assistant", "2026-01-02T0", {
    text: "أسمعك",
    runId: "r1",
    streaming: true,
  });
  yield* sql`INSERT INTO orchestration_v2_projection_runs(run_id,thread_id,ordinal,provider,status,requested_at,payload_json)
    VALUES('r1','now',1,'claudeAgent','running','0','{}')`;
  return sql;
});

it.effect(
  "follows the chat the person wrote in last, with its work and its words as they come",
  () =>
    Effect.gen(function* () {
      const sql = yield* seed;
      const thinking = yield* Orb.readOrb(null);
      assert.deepEqual(thinking, {
        chat: {
          id: "now",
          title: "Chat now",
          driver: "claudeAgent",
          model: "opus",
          account: "claude",
        },
        work: "thinking",
        failed: false,
        words: { id: "m6", text: "أسمعك", writing: true, now: true },
      });
      yield* sql`INSERT INTO orchestration_v2_projection_turn_items(turn_item_id,thread_id,run_id,ordinal,type,status,updated_at,payload_json)
      VALUES('i','now','r1',1,'command_execution','running','0','{"input":"cat secret.md"}')`;
      assert.strictEqual((yield* Orb.readOrb(null)).work, "reading");
      yield* sql`UPDATE orchestration_v2_projection_runs SET status='failed'`;
      const failed = yield* Orb.readOrb(null);
      assert.deepEqual([failed.work, "failed" in failed && failed.failed], [null, true]);
      assert.strictEqual((yield* Orb.readOrb("old")).chat?.id, "old");
      assert.isNull((yield* Orb.readOrb("child")).chat);
    }).pipe(Effect.provide(database)),
);

it.effect("answers only the app that started the engine, and passes on what the person said", () =>
  Effect.gen(function* () {
    const sent: ThreadManagementSendInput[] = [];
    const stopped: string[] = [];
    const { handler, dispose } = HttpRouter.toWebHandler(
      Orb.layer.pipe(
        Layer.provideMerge(
          Layer.succeed(ThreadManagementService, {
            sendToThread: (input: ThreadManagementSendInput) =>
              Effect.sync(() => {
                sent.push(input);
                return { delivery: "steered" };
              }),
            interruptThread: (input: { threadId: string }) =>
              Effect.sync(() => {
                stopped.push(input.threadId);
                return { type: "interrupt_requested" };
              }),
          } as never),
        ),
        Layer.provideMerge(
          Layer.succeed(ProviderRegistry, { getProviders: Effect.succeed(accounts) } as never),
        ),
        Layer.provideMerge(Layer.effectDiscard(seed).pipe(Layer.provideMerge(database))),
        Layer.provideMerge(
          Layer.effect(
            ServerConfig.ServerConfig,
            Effect.map(ServerConfig.ServerConfig, (config) => ({
              ...config,
              desktopReadinessSecret: "app-key",
            })),
          ).pipe(
            Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "nish-orb-test-" })),
          ),
        ),
        Layer.provideMerge(NodeServices.layer),
      ),
      { disableLogger: true },
    );
    yield* Effect.addFinalizer(() => Effect.promise(() => dispose()));
    const call = (key: string | null, body?: unknown, path = "") =>
      Effect.promise(() =>
        handler(
          new Request("http://127.0.0.1:3773" + Orb.ORB_PATH + path, {
            method: body === undefined ? "GET" : "POST",
            headers: {
              "content-type": "application/json",
              ...(key === null ? {} : { [Orb.orbKeyHeader]: key }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          }),
        ),
      );
    assert.strictEqual((yield* call(null)).status, 404);
    assert.strictEqual((yield* call("guess", { text: "hi", id: "1" })).status, 404);
    assert.lengthOf(sent, 0);
    const seen = yield* call("app-key");
    assert.strictEqual(seen.status, 200);
    assert.strictEqual((yield* call("app-key", { text: "  ", id: "1" })).status, 400);
    const said = yield* call("app-key", { text: "كبّر خطك", id: "one" });
    assert.strictEqual(said.status, 200);
    assert.deepEqual(yield* Effect.promise(() => said.json()), {
      threadId: "now",
      delivery: "steered",
    });
    assert.deepEqual(
      sent.map((s) => [s.threadId, s.projectId, s.text, s.mode, s.createdBy, s.messageId]),
      [["now", "repo", "كبّر خطك", "auto", "user", "nish-orb:one"]],
    );
    // The picker beside the logo: the person's own accounts, and the message goes where they chose.
    assert.strictEqual((yield* call(null, undefined, "/choices")).status, 404);
    const offered = yield* call("app-key", undefined, "/choices");
    assert.deepEqual(
      (
        (yield* Effect.promise(() => offered.json())) as { accounts: { id: string }[] }
      ).accounts.map((account) => account.id),
      ["claude"],
    );
    const picked = { account: "claude", model: "sonnet" };
    yield* call("app-key", { text: "أكمل", id: "two", choice: picked });
    assert.deepEqual(sent[1]?.modelSelection as unknown, { instanceId: "claude", model: "sonnet" });
    const gone = yield* call("app-key", {
      text: "x",
      id: "3",
      choice: { ...picked, model: "gone" },
    });
    assert.strictEqual(gone.status, 410);
    assert.lengthOf(sent, 2);
    const image = { type: "image", name: "a.png", mimeType: "image/png", sizeBytes: 3 };
    const dataUrl = "data:image/png;base64,AQID";
    yield* call("app-key", { text: "انظر", id: "4", images: [{ ...image, dataUrl }] });
    const [stored] = sent[2]?.attachments ?? [];
    assert.deepEqual({ ...stored }, { ...image, id: stored?.id } as never);
    assert.isTrue((stored?.id.length ?? 0) > 0);
    // A picture that is not what it says is refused, and nothing is sent.
    const wrong = { ...image, sizeBytes: 9, dataUrl };
    assert.strictEqual(
      (yield* call("app-key", { text: "x", id: "5", images: [wrong] })).status,
      503,
    );
    assert.lengthOf(sent, 3);
    // "Stop" ends the turn of the chat the person is in, and of no other when it is named.
    assert.strictEqual((yield* call("guess", {}, "/stop")).status, 404);
    assert.strictEqual((yield* call("app-key", {}, "/stop")).status, 200);
    yield* call("app-key", { threadId: "old" }, "/stop");
    assert.deepEqual(stopped, ["now", "old"]);
  }).pipe(Effect.scoped),
);
