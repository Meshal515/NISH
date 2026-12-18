import { assert, describe, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import { runMigrationsWithNish } from "../persistence/NishMigrations.ts";
import * as NishExecution from "./NishExecution.ts";

const database = NodeSqliteClient.layer({ filename: ":memory:" });
const service = NishExecution.layer.pipe(Layer.provideMerge(database));
const setup = Effect.gen(function* () {
  yield* runMigrationsWithNish();
  return yield* NishExecution.NishExecution;
});
const TTL = 30_000;

describe("NishExecution (kept in the database)", () => {
  it.effect("two devices racing for one task: exactly one wins, and the log says who", () =>
    Effect.gen(function* () {
      const exec = yield* setup;
      yield* exec.enqueue({ id: "t" });
      const [pc, phone] = yield* Effect.all(
        [exec.claim("t", "pc", TTL), exec.claim("t", "phone", TTL)],
        {
          concurrency: 2,
        },
      );
      assert.strictEqual([pc, phone].filter((r) => r.ok).length, 1);
      const log = yield* exec.log(10);
      assert.include(
        log.map((e) => e.action),
        "claimed",
      );
      assert.include(
        log.map((e) => e.action),
        "claimed_refused",
      );
    }).pipe(Effect.provide(service)),
  );

  it.effect("the old holder is refused after a handover, across a restart of the service", () =>
    Effect.gen(function* () {
      const exec = yield* setup;
      yield* exec.enqueue({ id: "t" });
      const pc = yield* exec.claim("t", "pc", TTL);
      assert.isTrue(pc.ok);
      yield* TestClock.adjust(TTL);
      const phone = yield* exec.claim("t", "phone", TTL);
      assert.isTrue(phone.ok);
      // A fresh service over the same database, as after the engine restarts.
      const again = yield* NishExecution.NishExecution.pipe(Effect.provide(NishExecution.layer));
      const late = yield* again.finish("t", pc.ok ? pc.value.token : -1, "done");
      assert.deepStrictEqual(late, { ok: false, reason: "stale_token" });
      assert.strictEqual((yield* again.tasks)[0]?.lease?.owner, "phone");
    }).pipe(Effect.provide(service)),
  );

  it.effect(
    "a lease lost mid-publish leaves the task held for a person, logged, and not planned anywhere",
    () =>
      Effect.gen(function* () {
        const exec = yield* setup;
        yield* exec.enqueue({ id: "t" });
        const pc = yield* exec.claim("t", "pc", TTL);
        if (!pc.ok) return assert.fail("claim refused");
        yield* exec.beginEffect("t", pc.value.token, { id: "publish", external: true });
        yield* TestClock.adjust(TTL + 1);
        assert.deepStrictEqual(yield* exec.claim("t", "phone", TTL), { ok: false, reason: "held" });
        const plan = yield* exec.plan({ id: "phone", slots: 2, tools: new Set(), scopes: [] });
        assert.deepStrictEqual(plan.start, []);
        assert.strictEqual((yield* exec.tasks)[0]?.state, "held");
        assert.include(
          (yield* exec.log(10)).map((e) => e.action),
          "held",
        );
        yield* exec.resolveHeld("t", false);
        assert.isTrue((yield* exec.claim("t", "phone", TTL)).ok);
      }).pipe(Effect.provide(service)),
  );

  it.effect("revoking a device ends its leases at once and is logged", () =>
    Effect.gen(function* () {
      const exec = yield* setup;
      yield* exec.enqueue({ id: "a" });
      const pc = yield* exec.claim("a", "pc", TTL);
      if (!pc.ok) return assert.fail("claim refused");
      assert.deepStrictEqual(yield* exec.revokeDevice("pc"), ["a"]);
      assert.deepStrictEqual(yield* exec.renew("a", pc.value.token, TTL), {
        ok: false,
        reason: "stale_token",
      });
      assert.isTrue((yield* exec.claim("a", "phone", TTL)).ok);
      assert.include(
        (yield* exec.log(10)).map((e) => e.action),
        "revoked",
      );
    }).pipe(Effect.provide(service)),
  );

  it.effect("the database itself refuses a fence that goes backwards", () =>
    Effect.gen(function* () {
      const exec = yield* setup;
      yield* exec.enqueue({ id: "t" });
      yield* exec.claim("t", "pc", TTL);
      const sql = yield* SqlClient.SqlClient;
      const result = yield* sql`UPDATE nish_exec_tasks SET fence = 0 WHERE id = 't'`.pipe(
        Effect.result,
      );
      assert.strictEqual(result._tag, "Failure");
    }).pipe(Effect.provide(service)),
  );

  it.effect("enqueueing the same task twice keeps the first", () =>
    Effect.gen(function* () {
      const exec = yield* setup;
      assert.isTrue(yield* exec.enqueue({ id: "t", priority: 1 }));
      assert.isFalse(yield* exec.enqueue({ id: "t", priority: 9 }));
      assert.strictEqual((yield* exec.tasks)[0]?.priority, 1);
    }).pipe(Effect.provide(service)),
  );
});
