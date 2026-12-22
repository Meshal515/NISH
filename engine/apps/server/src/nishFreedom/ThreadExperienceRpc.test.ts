import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { EnvironmentId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { McpSchema, McpServer } from "effect/ai";
import * as ServerConfig from "../config.ts";
import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import * as Context from "../mcp/McpInvocationContext.ts";
import { liveThreadShell } from "../mcp/McpToolAccess.testkit.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { FreedomToolkit, layer } from "./FreedomTool.ts";
import { handleThreadExperience } from "./ThreadExperienceRpc.ts";

const env = EnvironmentId.make("freedom-fixture");
const thread = ThreadId.make("study");
const other = ThreadId.make("other-chat");
const plan = ThreadId.make("plan");
const linked = ThreadId.make("linked");
// Deployed records may use null for optional origin metadata.
const legacyMissingOrigin = null as unknown as undefined;
const client = McpSchema.McpServerClient.of({
  clientId: 1,
  clientCapabilities: {},
  clientInfo: { name: "nish-test", version: "1.0.0" },
  protocolVersion: "2025-06-18",
  initializePayload: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "nish-test", version: "1.0.0" },
  },
  getClient: Effect.die("unused"),
});
const runtime = McpHttpServer.toolkitRegistration(FreedomToolkit, layer).pipe(
  Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
  Layer.provideMerge(
    Layer.mock(ThreadManagementService)({
      getThreadShell: (id) =>
        Effect.succeed({
          ...liveThreadShell(id, id === plan ? { interactionMode: "plan" } : {}),
          ...(id === thread
            ? { linkOrigin: legacyMissingOrigin, delegatedFrom: legacyMissingOrigin }
            : {}),
          ...(id === linked
            ? {
                linkOrigin: {
                  sessionId: "fixture-link",
                  label: "Fixture link",
                  access: "full-access" as const,
                },
              }
            : {}),
        }),
    }),
  ),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "nish-thread-experience-" })),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

it.effect("runs the real registered MCP tool and UI RPC in the authenticated thread scope", () =>
  Effect.gen(function* () {
    const server = yield* McpServer.McpServer;
    const { stateDir } = yield* ServerConfig.ServerConfig;
    const call = (args: Record<string, unknown>, caller: ThreadId | null = thread) =>
      server.callTool({ name: "nish_thread_experience", arguments: args }).pipe(
        Effect.provideService(Context.McpInvocationContext, {
          environmentId: env,
          requestNamespace: "local-fixture",
          issuedAt: 1,
          client: undefined,
          capabilities: new Set<never>(),
          thread:
            caller === null
              ? undefined
              : {
                  threadId: caller,
                  providerSessionId: "local-fixture",
                  providerInstanceId: ProviderInstanceId.make("codex"),
                },
        }),
        Effect.provideService(McpSchema.McpServerClient, client),
      );
    const definition = {
      version: 1,
      title: "مراجعة التحليل",
      commands: [
        {
          id: "review",
          label: "راجع إجابتي",
          kind: "stage_prompt",
          prompt: "راجع الخطوات.",
          inputs: ["answer"],
        },
      ],
      blocks: [{ id: "answer", kind: "input", label: "إجابتك" }],
    };
    const guide = yield* call({ action: "read" });
    expect(JSON.stringify(guide)).toContain("definitionSchema");
    const extra = yield* call({
      action: "revise",
      baseRevision: 0,
      definitionJson: JSON.stringify({ ...definition, projectId: "wrong" }),
    });
    expect(extra.isError).toBe(true);
    expect((yield* call({ action: "read" }, plan)).isError).toBe(false);
    const writePlan = yield* call(
      { action: "revise", baseRevision: 0, definitionJson: JSON.stringify(definition) },
      plan,
    );
    expect(writePlan.isError).toBe(true);
    expect(JSON.stringify(writePlan)).toContain("Plan mode");
    const linkedRead = yield* call({ action: "read" }, linked);
    expect(linkedRead.isError).toBe(true);
    expect(JSON.stringify(linkedRead)).toContain("Linked agents");
    const publish = yield* call({
      action: "revise",
      baseRevision: 0,
      definitionJson: JSON.stringify(definition),
    });
    expect(publish.isError).toBe(false);
    const getThread = (id: ThreadId) => Effect.succeed(liveThreadShell(id));
    const read = (threadId: ThreadId) =>
      handleThreadExperience({ type: "read", threadId }, stateDir, getThread);
    expect((yield* read(thread)).current.definition).toEqual(definition);
    expect((yield* read(other)).current.definition).toBeNull();
    yield* handleThreadExperience(
      {
        type: "respond",
        threadId: thread,
        baseRevision: 1,
        blockId: "answer",
        previous: null,
        value: "إجابتي خاصة",
      },
      stateDir,
      getThread,
    );
    const modelRead = yield* call({ action: "read" });
    expect(JSON.stringify(modelRead)).not.toContain("إجابتي خاصة");
    const external = yield* Effect.result(call({ action: "read" }, null));
    if (external._tag === "Success") expect(external.success.isError).toBe(true);
    expect(
      (yield* call({
        action: "revise",
        baseRevision: 1,
        definitionJson: JSON.stringify({ ...definition, title: "دراسة الأخطاء" }),
      })).isError,
    ).toBe(false);
    const restored = yield* handleThreadExperience(
      { type: "restore", threadId: thread, baseRevision: 2, targetRevision: 1 },
      stateDir,
      getThread,
    );
    expect(restored.current.definition?.title).toBe(definition.title);
    expect(restored.responses.answer).toBe("إجابتي خاصة");
  }).pipe(Effect.provide(runtime)),
);
