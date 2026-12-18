// nish_freedom: how any model in any chat works on the person's own NISH. It reads the state, makes restore points
// and backups, and asks for everything else; the person approves each ask on NISH's screen (Settings, Freedom).
import { NishFreedomAction, OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as S from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import { ServerConfig } from "../config.ts";
import * as Access from "../mcp/McpToolAccess.ts";
import { hiddenFromOutsideClients, McpInvocationContext } from "../mcp/McpInvocationContext.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { freedomGuide } from "./guide.ts";
import { freedom } from "./rpc.ts";

export const FreedomToolkit = Toolkit.make(
  Tool.make("nish_freedom", {
    description:
      "Change NISH itself, in the person's own copy. status first: the copy, the engine, pending asks, and the exact folders and commands to edit, test and build here. checkpoint: a restore point of the copy (message). backup: one file of the whole copy. ask: request enable, apply (built, id), returnToOfficial, restore (point), update (version), sync, setRemote (url, tokenFile) or share (name, commits), with a plain summary; it runs only when the person approves it in NISH. First check nish_capabilities: say so if a feature already exists.",
    parameters: S.Struct({
      action: S.Literals(["status", "checkpoint", "backup", "ask"]),
      message: S.optionalKey(S.String.check(S.isMaxLength(200))),
      request: S.optionalKey(NishFreedomAction),
      summary: S.optionalKey(S.String.check(S.isMaxLength(2000))),
      args: S.optionalKey(S.Record(S.String, S.String)),
    }),
    success: S.String,
    failure: OrchestratorMcpFailure,
    failureMode: "return",
    dependencies: [McpInvocationContext, ThreadManagementService, ServerConfig],
  })
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, hiddenFromOutsideClients),
);

const failure = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });

const run = (
  input: typeof FreedomToolkit.tools.nish_freedom.parametersSchema.Type,
  secretsDir: string,
) =>
  Effect.tryPromise({
    try: async (): Promise<string> => {
      const f = freedom(secretsDir);
      switch (input.action) {
        case "status": {
          const status = await f.status();
          return JSON.stringify({ ...status, next: freedomGuide(status, f.paths) });
        }
        case "checkpoint": {
          const point = await f.checkpoint(input.message ?? "A restore point");
          return point
            ? `Restore point ${point.slice(0, 12)}.`
            : "Nothing changed since the last restore point.";
        }
        case "backup":
          return `Backup saved: ${await f.backup()}`;
        case "ask": {
          if (!input.request || !input.summary) throw new Error("ask needs request and summary.");
          const r = f.ask({
            action: input.request,
            summary: input.summary,
            args: input.args ?? {},
          });
          return `Asked (${r.id}). Nothing has changed yet: the person approves or denies it in NISH, Settings, Freedom. Tell them what you asked for and why.`;
        }
      }
    },
    catch: (error) => failure(error instanceof Error ? error.message : String(error)),
  });

export const layer = Access.toLayer(FreedomToolkit, {
  nish_freedom: Access.writesEnvironment((input, check) =>
    Effect.gen(function* () {
      yield* check;
      const { secretsDir } = yield* ServerConfig;
      return yield* run(input, secretsDir);
    }),
  ),
});
