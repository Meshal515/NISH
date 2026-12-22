import * as NodeServices from "@effect/platform-node/NodeServices";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as Digest from "effect/crypto/Digest";
import * as Hex from "effect/encoding/Hex";
import * as S from "effect/Schema";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import { createAttachmentId } from "../attachmentStore.ts";
import * as Config from "../config.ts";
import { imageBytes, readCard } from "../mcp/VaultTools.ts";
import * as Store from "../canvas/CanvasStore.ts";
import { EnvironmentId } from "@t3tools/contracts";
import { ServerEnvironmentIdentity } from "../environment/ServerEnvironment.ts";
import { makeWorkspace } from "../canvas/Workspace.ts";
import { accessVault, scopedAutomaticRecall } from "./Access.ts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import { runMigrationsWithNish } from "../persistence/NishMigrations.ts";
import { chatMemoryHint, handleVault, mutateVault, searchMemory } from "./Memory.ts";

const encodeCard = S.encodeEffect(S.fromJsonString(S.Unknown));
const decodeImage = S.decodeEffect(S.Uint8ArrayFromBase64);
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
    yield* runMigrationsWithNish();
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
      yield* runMigrationsWithNish();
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
      yield* runMigrationsWithNish();
      const run = yield* handleVault("owner");
      const codex = { ...origin, thread: "b", project: "q", provider: "codex" };
      const search = { kind: "memory", query: "التصميم" } as const;
      assert.isTrue(Exit.isFailure(yield* Effect.exit(accessVault(codex, search))));
      assert.equal(yield* chatMemoryHint(codex), "");
      for (const provider of ["claude", "codex"])
        yield* run({ ...policy, provider, idempotencyKey: provider });
      yield* accessVault(origin, { ...draft, kind: "memory" });
      yield* run({ ...draft, scope: "project:p", id: "private", idempotencyKey: "private" });
      const hint = yield* chatMemoryHint(codex);
      assert.include(hint, "t3_vault_write");
      assert.notInclude(hint, draft.text);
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
      assert.equal(yield* chatMemoryHint(codex), "");
      assert.notInclude(yield* accessVault(codex, search), "التصميم");
      yield* accessVault(codex, { ...draft, id: "new", kind: "memory", idempotencyKey: "blind" });
      assert.lengthOf(yield* searchMemory("owner", "", ["user"]), 2);
      yield* run({ ...block, version: 1, idempotencyKey: "stop", write: "manual", read: true });
      assert.include(yield* chatMemoryHint(codex), "t3_vault_read");
      assert.notInclude(yield* chatMemoryHint(codex), "t3_vault_write");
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
    yield* runMigrationsWithNish();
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
    yield* accessVault(origin, update);
    assert.isTrue(Exit.isFailure(yield* Effect.exit(accessVault(origin, {
      ...update, idempotencyKey: "sensitive", version: 3, link: "ink", text: "password: synthetic-value",
    }))));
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

it.effect(
  "reads only active, granted image bytes and updates Blueprint captions without replacing the graph",
  () =>
    Effect.gen(function* () {
      yield* runMigrationsWithNish();
      const owner = "owner";
      const run = yield* handleVault(owner);
      const call = yield* makeWorkspace(owner);
      const store = yield* Store.CanvasStore.pipe(Effect.provide(Store.layer));
      const projectId = "poster";
      const deviceId = "phone";
      yield* call({
        type: "create",
        pageKind: "blueprint",
        title: "Poster",
        projectId,
        deviceId,
        idempotencyKey: "open",
        version: 0,
      });
      const refId = "cover";
      const fs = yield* FileSystem.FileSystem;
      const { attachmentsDir } = yield* Config.ServerConfig;
      const bytes = yield* decodeImage(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      );
      const id = createAttachmentId("poster")!;
      yield* fs.makeDirectory(attachmentsDir, { recursive: true });
      const path = attachmentsDir + "/" + id + ".png";
      yield* fs.writeFile(path, bytes);
      const digest = Hex.encode(yield* (yield* Digest.Digest).digest(Digest.sha256, bytes));
      yield* store.commit({
        actor: { type: "user", userId: owner },
        projectId,
        version: 1,
        idempotencyKey: "add",
        change: {
          type: "asset",
          value: {
            refId,
            digest,
            receipt: "test",
            attachment: {
              id,
              type: "image",
              name: "drawing.png",
              sizeBytes: bytes.length,
              mimeType: "image/png",
            },
          },
        },
      });
      const request = { kind: "image", id: projectId, refId } as const;
      const grant = {
        ...policy,
        provider: origin.provider,
        scope: "doc:poster",
        idempotencyKey: "grant",
      };
      yield* run(grant);
      const node = {
        type: "image",
        refId,
        nodeId: "photo",
        width: 200,
        height: 180,
        x: 1,
        y: 3,
      } as const;
      yield* call({
        type: "edit",
        projectId,
        deviceId,
        version: 2,
        idempotencyKey: "layout",
        change: {
          type: "drawing",
          nodes: [node],
          edges: [],
          texts: [{ refId, content: "soft light" }],
        },
      });
      assert.isTrue(Exit.isFailure(yield* Effect.exit(accessVault(origin, request))));
      yield* run({ ...grant, images: true, version: 1, idempotencyKey: "allow" });
      const descriptor = yield* accessVault(origin, request);
      assert.deepEqual((yield* imageBytes(descriptor)).data, bytes);
      yield* fs.writeFileString(path, "changed");
      assert.isTrue(Exit.isFailure(yield* Effect.exit(imageBytes(descriptor))));
      const edit = {
        ...draft,
        kind: "knowledge",
        id: projectId,
        link: "soft",
        text: "warm",
        version: 3,
      } as const;
      yield* accessVault(origin, edit);
      yield* accessVault(origin, edit);
      const result = yield* store.restore(projectId);
      assert.equal(result?.texts?.[0]?.content, "warm light");
      assert.equal(result?.nodes[0]?.nodeId, "photo");
      assert.equal(result?.version, 4);
      yield* call({
        type: "edit",
        projectId,
        deviceId,
        version: 4,
        idempotencyKey: "clear",
        change: { type: "drawing", nodes: [], edges: [], texts: [] },
      });
      assert.isTrue(Exit.isFailure(yield* Effect.exit(accessVault(origin, request))));
    }).pipe(
      Effect.provideService(ServerEnvironmentIdentity, {
        getEnvironmentId: Effect.succeed(origin.environmentId),
      }),
      Effect.provide(
        Layer.merge(memory, Config.layerTest(process.cwd(), { prefix: "vault-test-" })).pipe(
          Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
        ),
      ),
    ),
);

it.effect(
  "detects duplicates and conflicting key-value facts within the permitted scope before writing",
  () =>
    Effect.gen(function* () {
      yield* runMigrationsWithNish();
      const run = yield* handleVault("owner");
      yield* run({ ...policy, provider: origin.provider, idempotencyKey: "rules" });
      yield* run({ ...draft, text: "اللون: أزرق" });
      const other = { ...draft, kind: "memory", id: "other", idempotencyKey: "second" } as const;
      assert.include(yield* accessVault(origin, { ...other, text: "اللون:  أزرق" }), "duplicate");
      assert.include(
        yield* accessVault(origin, { ...other, text: "اللون: أخضر" }),
        "possible conflict",
      );
      const result = yield* accessVault(origin, {
        ...draft,
        kind: "memory",
        version: 1,
        op: "conflict",
        link: "design",
        text: "اللون: أخضر",
      });
      assert.include(result, '"review":true');
      const items = yield* searchMemory("owner", "", ["user"]);
      assert.equal(items.length, 1);
      assert.equal(items[0]?.text, "اللون: أزرق");
      assert.equal(items[0]?.proposal?.op, "conflict");
      yield* run({ ...draft, op: "reject", version: 2, idempotencyKey: "dismiss" });
      assert.equal((yield* searchMemory("owner", "", ["user"]))[0]?.proposal, undefined);
    }).pipe(Effect.provide(memory)),
);

it.effect("pages a linked HTML file as data and refuses changed bytes", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const { attachmentsDir } = yield* Config.ServerConfig;
    const id = createAttachmentId("canvas-ref", "html")!;
    const path = attachmentsDir + "/" + id + ".html";
    const body = "<html>" + "x".repeat(3994) + "نهاية</html>";
    yield* fs.makeDirectory(attachmentsDir, { recursive: true });
    yield* fs.writeFileString(path, body);
    const digest = Hex.encode(
      yield* (yield* Digest.Digest).digest(Digest.sha256, new TextEncoder().encode(body)),
    );
    const descriptor = yield* encodeCard({
      digest,
      attachmentId: id,
    });
    const page = yield* readCard(descriptor, 0);
    assert.include(page, '"nextOffset":4000');
    assert.notInclude(page, "نهاية");
    assert.include(yield* readCard(descriptor, 4000), "نهاية</html>");
    yield* fs.writeFileString(path, "edited");
    assert.isTrue(Exit.isFailure(yield* Effect.exit(readCard(descriptor, 0))));
  }).pipe(
    Effect.provide(
      Config.layerTest(process.cwd(), { prefix: "canvas-ref-" }).pipe(
        Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
      ),
    ),
  ),
);

it.effect("reopens disk memory and reads only a relevant opted-in chat fact until consent is revoked", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "nish-recall-reopen-" });
    const filename = folder + "/state.sqlite";
    const open = () => NodeSqliteClient.layer({ filename });
    const origin = {
      environmentId: EnvironmentId.make("local"),
      project: "p",
      thread: "recall-chat",
      provider: "account-a",
    };
    const target = {
      ...draft,
      id: "specific",
      idempotencyKey: "specific",
      scope: "thread:" + origin.thread,
      text: "لوحة النيش تستخدم البنفسجي",
    };
    const policy = {
      type: "policy", provider: origin.provider, scope: target.scope, read: true, write: "manual",
      idempotencyKey: "manual-lookup", version: 0,
    } as const;
    const request = "وش اللون البنفسجي المستخدم في لوحة النيش؟";
    yield* Effect.gen(function* () {
      yield* runMigrationsWithNish();
      const write = yield* handleVault("owner");
      yield* write(target);
      yield* write({ ...target, id: "other-chat", scope: "thread:other", idempotencyKey: "other", text: "لوحة النيش تستخدم البنفسجي، لا ينتمي لهذه المحادثة" });
      yield* write({ ...target, id: "owner-2", scope: "user", idempotencyKey: "global", text: "لوحة النيش تستخدم البنفسجي، لكن هذه ذاكرة عامة" });
      yield* write(policy);
      assert.equal(yield* scopedAutomaticRecall(origin, request), "");
      yield* write({ ...policy, recall: true, version: 1, idempotencyKey: "opt-in" });
    }).pipe(Effect.provide(open()));
    yield* Effect.gen(function* () {
      const loaded = yield* scopedAutomaticRecall(origin, request);
      const facts = JSON.parse(loaded) as ReadonlyArray<{ text: string }>;
      assert.deepEqual(facts.map((item) => item.text), [target.text]);
      assert.equal(yield* scopedAutomaticRecall(origin, "سؤال عن حساب التفاضل"), "");
      assert.equal(yield* scopedAutomaticRecall({ ...origin, provider: "account-b" }, request), "");
      // The combined Canvas policy remains more restrictive than a previously opted-in chat.
      assert.equal(
        yield* scopedAutomaticRecall({ ...origin, canvasDelegatedReadOnly: true }, request),
        "",
      );
      const write = yield* handleVault("owner");
      yield* write({ ...policy, read: false, recall: true, version: 2, idempotencyKey: "revoked" });
      assert.equal(yield* scopedAutomaticRecall(origin, request), "");
    }).pipe(Effect.provide(open()));
  }).pipe(Effect.provide(NodeServices.layer)),
);
