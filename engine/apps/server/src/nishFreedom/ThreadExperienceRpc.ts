import {
  NishThreadExperienceDefinition,
  NishThreadExperienceError,
  OrchestratorMcpFailure,
  type NishThreadExperienceRpcRequest,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { McpSchema, Tool } from "effect/ai";
import { join } from "node:path";

import { ServerConfig } from "../config.ts";
import * as Context from "../mcp/McpInvocationContext.ts";
import type { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { ThreadExperienceStore } from "./ThreadExperienceStore.ts";

const store = (directory: string) =>
  new ThreadExperienceStore(join(directory, "thread-experiences"));

export const ThreadExperienceTool = Tool.make("nish_thread_experience", {
  description:
    "Build or update a persistent interactive surface in this chat only when the user asks. Read the current revision, then revise with baseRevision and a v1 definition. Compose headings, text, note inputs, toggles and choices for any purpose. Keep stable block/choice IDs for unchanged meanings so answers persist. Add stage_prompt commands when the user needs reusable behavior: reference declared inputs, and the user previews and chooses what to insert before they manually send. Does not change other chats, projects, the app or old rendered HTML. This tool returns the layout, not user responses.",
  parameters: Schema.Struct({
    action: Schema.Literals(["read", "revise"]),
    baseRevision: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
    definition: Schema.optionalKey(NishThreadExperienceDefinition),
  }),
  success: Schema.String,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [Context.McpInvocationContext, ServerConfig],
}).annotate(McpSchema.EnabledWhen, Context.hiddenFromOutsideClients);

export const threadExperienceHandler = (input: typeof ThreadExperienceTool.parametersSchema.Type) =>
  Effect.gen(function* () {
    const context = yield* Context.McpInvocationContext;
    const { thread } = yield* Context.requireThreadScope(context, "nish_thread_experience");
    if (context.client?.linked === true) {
      return yield* new OrchestratorMcpFailure({
        code: "invalid_request",
        message: "Linked agent callers cannot change or read chat experiences yet.",
      });
    }
    const { baseRevision, definition } = input;
    if (input.action === "revise" && (baseRevision === undefined || definition === undefined)) {
      return yield* new OrchestratorMcpFailure({
        code: "invalid_request",
        message: "Revision requires both baseRevision and definition.",
      });
    }
    const { stateDir } = yield* ServerConfig;
    // Never accept a target thread, environment, project, or app from model arguments.
    return yield* Effect.try({
      try: () =>
        JSON.stringify(
          input.action === "revise" && baseRevision !== undefined && definition !== undefined
            ? store(stateDir).revise(thread.threadId, baseRevision, definition)
            : store(stateDir).layout(thread.threadId),
        ),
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
