import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import { runMigrations } from "../persistence/Migrations.ts";
import { handleVault, mutateVault, searchMemory } from "./Memory.ts";

const memory = NodeSqliteClient.layer({ filename: ":memory:" });
const draft = {
  type: "memory",
  scope: "user",
  op: "save",
  id: "first",
  text: "هوية التصميم",
  version: 0,
  idempotencyKey: "add",
} as const;
it.effect("indexes only authorized current revisions, supports retry, tombstone and undo", () =>
  Effect.gen(function* () {
    yield* runMigrations();
    const run = yield* handleVault("a");
    yield* run(draft);
    yield* run(draft);
    assert.lengthOf(yield* searchMemory("a", "التصميم", ["user"]), 1);
    assert.lengthOf(yield* searchMemory("b", "", ["user"]), 0);
    assert.lengthOf(yield* searchMemory("a", "", ["project:other"]), 0);
    assert.isTrue(Exit.isFailure(yield* Effect.exit(run({ ...draft, text: "different" }))));
    yield* run({ ...draft, op: "remove", idempotencyKey: "rm", version: 1 });
    assert.lengthOf(yield* searchMemory("a", "", ["user"]), 0);
    yield* run({ ...draft, op: "undo", idempotencyKey: "undo", version: 2 });
    assert.lengthOf(yield* searchMemory("a", "هوية", ["user"]), 1);
    assert.lengthOf((yield* run({ type: "query", query: "", history: "first" })).items, 3);
  }).pipe(Effect.provide(memory)),
);

it.effect(
  "protects explicit instructions from automatic edits, tracks review and blocks credential patterns",
  () =>
    Effect.gen(function* () {
      yield* runMigrations();
      const run = yield* handleVault("a");
      yield* run(draft);
      const agent = { provider: "claude", thread: "chat", mode: "auto" } as const;
      const suggestion = yield* mutateVault(
        "a",
        { ...draft, idempotencyKey: "edit", version: 1, text: "Changed" },
        agent,
      );
      assert.equal(suggestion?.text, draft.text);
      assert.equal(suggestion?.proposal?.text, "Changed");
      assert.equal(suggestion?.source, "chat");
      yield* run({ ...draft, op: "accept", idempotencyKey: "accept", version: 2 });
      assert.lengthOf(yield* searchMemory("a", "changed", ["user"]), 1);
      assert.isTrue(
        Exit.isFailure(
          yield* Effect.exit(
            run({ ...draft, idempotencyKey: "secret", version: 3, text: "password=example" }),
          ),
        ),
      );
      const proposal = yield* mutateVault(
        "a",
        { ...draft, id: "another", idempotencyKey: "idea" },
        { ...agent, mode: "suggest" },
      );
      assert.equal(proposal?.text, "");
      assert.lengthOf(yield* searchMemory("a", "", ["user"]), 1);
    }).pipe(Effect.provide(memory)),
);
