import {
  NishThreadExperienceDefinition,
  NishThreadExperienceError,
  OrchestratorMcpFailure,
  type NishThreadExperienceRpcRequest,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { McpSchema, Tool } from "effect/ai";
import { join } from "node:path";

import { ServerConfig } from "../config.ts";
import * as Context from "../mcp/McpInvocationContext.ts";
import { assertLiveCaller, loadCaller } from "../mcp/threadAccess.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { ThreadExperienceStore } from "./ThreadExperienceStore.ts";

const store = (directory: string) =>
  new ThreadExperienceStore(join(directory, "thread-experiences"));

const decodeDefinition = Schema.decodeUnknownSync(
  Schema.fromJsonString(NishThreadExperienceDefinition),
  {
    onExcessProperty: "error",
  },
);
const definitionContract = Schema.toJsonSchemaDocument(NishThreadExperienceDefinition, {
  onExcessProperty: "error",
});

/** Additional local-only policy; tool registration still supplies the live-caller/credential gate. */
export function threadExperiencePolicy(
  thread: Pick<OrchestrationV2ThreadShell, "linkOrigin" | "delegatedFrom" | "interactionMode">,
  linkedTransport: boolean,
) {
  const local =
    !linkedTransport &&
    (thread.linkOrigin === undefined || thread.linkOrigin.adopted === true) &&
    thread.delegatedFrom === undefined;
  return { read: local, revise: local && thread.interactionMode === "default" };
}

export const ThreadExperienceTool = Tool.make("nish_thread_experience", {
  description:
    "Customize this chat only. Read revision/schema, then revise with baseRevision and definitionJson. Preserve block IDs. No sending.",
  parameters: Schema.Struct({
    action: Schema.Literals(["read", "revise"]),
    baseRevision: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
    definitionJson: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(85_000))),
  }),
  success: Schema.String,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [Context.McpInvocationContext, ServerConfig, ThreadManagementService],
}).annotate(McpSchema.EnabledWhen, Context.hiddenFromOutsideClients);

export const threadExperienceHandler = (input: typeof ThreadExperienceTool.parametersSchema.Type) =>
  Effect.gen(function* () {
    const context = yield* Context.McpInvocationContext;
    const { thread } = yield* Context.requireThreadScope(context, "nish_thread_experience");
    const caller = yield* loadCaller();
    yield* assertLiveCaller(caller);
    const shell = caller.caller;
    if (shell === undefined) {
      return yield* new OrchestratorMcpFailure({
        code: "thread_not_found",
        message: "Chat unavailable.",
      });
    }
    const policy = threadExperiencePolicy(shell, context.client?.linked === true);
    if (!policy[input.action]) {
      return yield* new OrchestratorMcpFailure({
        code: "capability_denied",
        message: policy.read
          ? "Plan mode can read the chat layout, not revise it."
          : "Linked agents cannot use chat experiences in this environment.",
      });
    }
    const { baseRevision, definitionJson } = input;
    if (input.action === "revise" && (baseRevision === undefined || definitionJson === undefined)) {
      return yield* new OrchestratorMcpFailure({
        code: "invalid_request",
        message: "Revision requires both baseRevision and definitionJson.",
      });
    }
    const { stateDir } = yield* ServerConfig;
    // Never accept a target thread, environment, project, or app from model arguments.
    return yield* Effect.try({
      try: () => {
        const experience = store(stateDir);
        if (input.action === "read" || baseRevision === undefined || definitionJson === undefined) {
          return JSON.stringify({
            ...experience.layout(thread.threadId),
            definitionSchema: {
              ...definitionContract.schema,
              $defs: definitionContract.definitions,
            },
            commands:
              "A stage_prompt command previews a reusable prompt from explicitly selected inputs. The user inserts a draft and must send it separately. Responses are not returned here.",
          });
        }
        const definition = decodeDefinition(definitionJson);
        return JSON.stringify(experience.revise(thread.threadId, baseRevision, definition));
      },
      catch: (cause) =>
        new OrchestratorMcpFailure({
          code: "invalid_request",
          message:
            cause instanceof Error ? cause.message : "The chat experience could not be loaded.",
        }),
    });
  });

export const handleThreadExperience = (
  input: NishThreadExperienceRpcRequest,
  stateDirectory: string,
  getThread: ThreadManagementService["Service"]["getThreadShell"],
) =>
  Effect.gen(function* () {
    const thread = yield* getThread(input.threadId).pipe(
      Effect.mapError(() => new NishThreadExperienceError({ reason: "Chat unavailable." })),
    );
    if (
      !thread ||
      thread.deletedAt !== null ||
      (input.type !== "read" && thread.archivedAt !== null)
    ) {
      return yield* new NishThreadExperienceError({ reason: "Chat unavailable." });
    }
    return yield* Effect.try({
      try: () => store(stateDirectory).operate(input),
      catch: (cause) =>
        new NishThreadExperienceError({
          reason:
            cause instanceof Error ? cause.message : "The chat experience could not be loaded.",
        }),
    });
  });
