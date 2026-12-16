import { EnvironmentId } from "@t3tools/contracts";
import { ServerEnvironmentIdentity } from "../environment/ServerEnvironment.ts";
import { makeWorkspace } from "../canvas/Workspace.ts";
import { accessVault } from "./Access.ts";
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
const origin = {
  thread: "a",
  project: "p",
  provider: "claude",
  environmentId: EnvironmentId.make("env"),
};
const policy = { type: "policy", scope: "user", read: true, write: "auto", version: 0 } as const;
it.effect(
  "shares opted-in user memory across two chats and providers, isolates projects and applies immediate denial",
  () =>
    Effect.gen(function* () {
      yield* runMigrations();
      const run = yield* handleVault("owner");
      const codex = { ...origin, thread: "b", project: "q", provider: "codex" };
      const search = { kind: "memory", query: "التصميم" } as const;
      assert.isTrue(Exit.isFailure(yield* Effect.exit(accessVault(codex, search))));
      for (const provider of ["claude", "codex"])
        yield* run({ ...policy, provider, idempotencyKey: provider });
      yield* accessVault(origin, { ...draft, kind: "memory" });
      yield* run({ ...draft, scope: "project:p", id: "private", idempotencyKey: "private" });
      const result = yield* accessVault(codex, search);
      assert.include(result, "هوية التصميم");
      assert.notInclude(result, "private");
      const block = {
        ...policy,
        provider: "codex",
        scope: "thread:b",
        read: false,
        idempotencyKey: "block",
      };
      yield* run(block);
      assert.notInclude(yield* accessVault(codex, search), "التصميم");
      yield* accessVault(codex, { ...draft, id: "new", kind: "memory", idempotencyKey: "blind" });
      assert.lengthOf(yield* searchMemory("owner", "", ["user"]), 2);
      yield* run({ ...block, version: 1, idempotencyKey: "stop", write: "manual", read: true });
      assert.isTrue(
        Exit.isFailure(
          yield* Effect.exit(
            accessVault(codex, { ...draft, id: "third", kind: "memory", idempotencyKey: "fail" }),
          ),
        ),
      );
    }).pipe(Effect.provide(memory)),
);

it.effect("edits the exact original note with a document grant and rejects stale revisions", () =>
  Effect.gen(function* () {
    yield* runMigrations();
    const run = yield* handleVault("owner");
    const call = yield* makeWorkspace("owner");
    const location = { projectId: "spec", deviceId: "local" };
    yield* call({
      ...location,
      type: "create",
      pageKind: "note",
      title: "Design",
      version: 0,
      idempotencyKey: "create",
    });
    yield* call({
      ...location,
      type: "edit",
      version: 1,
      idempotencyKey: "text",
      change: { type: "document", text: "# UX\nUse blue" },
    });
    const read = { kind: "knowledge", id: "spec" } as const;
    assert.isTrue(Exit.isFailure(yield* Effect.exit(accessVault(origin, read))));
    yield* run({ ...policy, scope: "doc:spec", provider: "claude", idempotencyKey: "grant" });
    assert.include(yield* accessVault(origin, read), "Use blue");
    const update = { ...draft, ...read, link: "blue", text: "ink", version: 2 };
    yield* accessVault(origin, update);
    const actual = yield* call({ ...location, type: "open" });
    assert.isTrue(actual.type === "open" && actual.workspace.document === "# UX\nUse ink");
    assert.isTrue(
      Exit.isFailure(
        yield* Effect.exit(
          accessVault(origin, { ...update, idempotencyKey: "late", link: "ink", text: "red" }),
        ),
      ),
    );
  }).pipe(
    Effect.provideService(ServerEnvironmentIdentity, {
      getEnvironmentId: Effect.succeed(origin.environmentId),
    }),
    Effect.provide(memory),
  ),
);
