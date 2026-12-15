import { assert, it } from "@effect/vitest";
import { CommandId, RunId, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { activeAgentLimit } from "../serverRuntimeStartup.ts";
import * as EffectOutbox from "./EffectOutbox.ts";

const layer = Layer.fresh(
  EffectOutbox.layer.pipe(Layer.provideMerge(SqlitePersistence.layerMemory)),
);

const run = Effect.fn("test.run")(function* (
  name: string,
  status: "starting" | "running" | "waiting",
  payload: object = {},
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    INSERT INTO orchestration_v2_projection_runs
      (run_id, thread_id, ordinal, provider, status, requested_at, payload_json)
    VALUES (${`run:${name}`}, ${`thread:${name}`}, 1, 'claudeAgent', ${status},
      '2026-01-01T00:00:00.000Z', ${JSON.stringify(payload)})
  `;
});

const enqueueStart = Effect.fn("test.enqueueStart")(function* (name: string) {
  const outbox = yield* EffectOutbox.EffectOutboxV2;
  yield* outbox.enqueue([
    {
      id: `effect:${name}`,
      commandId: CommandId.make(`command:${name}`),
      threadId: ThreadId.make(`thread:${name}`),
      request: { type: "provider-turn.start", runId: RunId.make(`run:${name}`) },
    },
  ]);
});

const claim = (maxActiveTurns: number) =>
  Effect.gen(function* () {
    const outbox = yield* EffectOutbox.EffectOutboxV2;
    const claimed = yield* outbox.claimNext({ workerId: "w", maxActiveTurns });
    return Option.match(claimed, { onNone: () => null, onSome: (effect) => effect.id });
  });

it.effect("keeps a third agent's turn until one of two has ended", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* run("a", "running");
    yield* run("asks-a-person", "waiting");
    yield* run("b", "starting");
    yield* run("c", "starting");
    yield* enqueueStart("b");
    yield* enqueueStart("c");

    // b starts beside a; one that waits for a person works on nothing.
    assert.equal(yield* claim(2), "effect:b");
    // a runs and b is starting: c stays in the durable queue, unharmed.
    assert.equal(yield* claim(2), null);
    yield* sql`UPDATE orchestration_v2_projection_runs SET status = 'completed' WHERE run_id = 'run:a'`;
    assert.equal(yield* claim(2), "effect:c");
  }).pipe(Effect.provide(layer)),
);

it.effect("holds nothing back without a limit", () =>
  Effect.gen(function* () {
    yield* run("a", "running");
    yield* run("b", "running");
    yield* run("c", "starting");
    yield* enqueueStart("c");
    assert.equal(yield* claim(0), "effect:c");
  }).pipe(Effect.provide(layer)),
);

it.effect("lets a child go after two minutes, since its parent may be waiting for it", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* run("parent", "running");
    yield* run("child", "starting", { delegatedTaskId: "task:1" });
    yield* run("other", "starting");
    yield* enqueueStart("child");
    yield* enqueueStart("other");
    const queued = (at: string) =>
      sql`UPDATE orchestration_v2_effect_outbox SET available_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ${at})`;
    yield* sql`UPDATE orchestration_v2_effect_outbox SET available_at = '1969-12-31T00:00:00.000Z'`;
    assert.equal(yield* claim(1), "effect:child");
    yield* sql`DELETE FROM orchestration_v2_effect_outbox WHERE effect_id = 'effect:child'`;
    yield* queued("-10 minutes");
    assert.equal(yield* claim(1), null);
  }).pipe(Effect.provide(layer)),
);

it("is two on a phone unless the user chose, and no limit on a computer", () => {
  assert.deepEqual(
    [activeAgentLimit(0, true), activeAgentLimit(0, false), activeAgentLimit(5, true)],
    [2, 0, 5],
  );
});
