// nish_freedom: how any model in a full-access chat works on the person's own NISH. Following the owner's rule
// (docs/nish/FULL-ACCESS-STUDY-2026-12-18.md), what can be undone runs at once and is reported with an undo on
// NISH's Freedom screen; what sends the person's work or a key out waits for their approval there.
import { NishFreedomAction, OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as S from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import { ServerConfig } from "../config.ts";
import * as Access from "../mcp/McpToolAccess.ts";
import { hiddenFromOutsideClients, McpInvocationContext } from "../mcp/McpInvocationContext.ts";
import type { Caller } from "../mcp/threadAccess.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import * as EngineSwitch from "./engineSwitch.ts";
import { freedomGuide } from "./guide.ts";
import { freedom } from "./rpc.ts";
import { ThreadExperienceTool, threadExperienceHandler } from "./ThreadExperienceRpc.ts";

export const FreedomToolkit = Toolkit.make(
  ThreadExperienceTool,
  Tool.make("nish_freedom", {
    description:
      "Change NISH itself, in the person's own copy. Only in full access: otherwise say you cannot, and that full access lets you. status first: the copy, the engine, what was done and waits, which model you are, and the exact commands here. checkpoint (message). backup. run (request, summary, args): enable, apply (built, id), returnToOfficial, restore (point), update (version) happen at once with an undo on NISH's Freedom screen; sync, share (name, commits), setRemote (url, tokenFile) send work or a key out, so wait for the person. undo (entry). Check nish_capabilities first: say if a feature exists.",
    parameters: S.Struct({
      action: S.Literals(["status", "checkpoint", "backup", "run", "undo"]),
      message: S.optionalKey(S.String.check(S.isMaxLength(200))),
      request: S.optionalKey(NishFreedomAction),
      summary: S.optionalKey(S.String.check(S.isMaxLength(2000))),
      args: S.optionalKey(S.Record(S.String, S.String)),
      entry: S.optionalKey(S.String.check(S.isMaxLength(64))),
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

/** The model that called, as "model (provider instance)", so the person sees who changed their NISH. */
export const callerModel = (caller: Caller): string | null =>
  caller.caller
    ? `${caller.caller.modelSelection.model} (${caller.caller.modelSelection.instanceId})`
    : null;

const run = (
  input: typeof FreedomToolkit.tools.nish_freedom.parametersSchema.Type,
  secretsDir: string,
  by: string | null,
  restart: () => void,
) =>
  Effect.tryPromise({
    try: async (): Promise<string> => {
      const f = freedom(secretsDir);
      switch (input.action) {
        case "status": {
          const status = await f.status();
          return JSON.stringify({ ...status, you: by, next: freedomGuide(status, f.paths, by) });
        }
        case "checkpoint": {
          const point = await f.checkpoint(input.message ?? "A restore point");
          return point
            ? `Restore point ${point.slice(0, 12)}.`
            : "Nothing changed since the last restore point.";
        }
        case "backup":
          return `Backup saved: ${await f.backup()}`;
        case "run": {
          if (!input.request || !input.summary) throw new Error("run needs request and summary.");
          const r = await f.run({
            action: input.request,
            summary: input.summary,
            args: input.args ?? {},
            by,
            restart,
          });
          return r.kind === "asked"
            ? `Waiting for the person (${r.request.id}): this sends their work or a key out, so they approve or deny it in NISH, Settings, Freedom. Tell them what you asked for and why.`
            : `Done: ${r.entry.result} Tell the person what you did and what you did not${r.entry.undo === "available" ? `, and that Settings, Freedom undoes it (entry ${r.entry.id})` : ""}.`;
        }
        case "undo": {
          if (!input.entry) throw new Error("undo needs entry.");
          return `Undone: ${await f.undo(input.entry, restart)}`;
        }
      }
    },
    catch: (error) => failure(error instanceof Error ? error.message : String(error)),
  });

/** Restarts the engine once the calling chat's turn has ended, so the model's answer reaches the person whole. */
const restartAfterTurn = (caller: Caller) =>
  Effect.gen(function* () {
    const threadId = caller.caller?.id;
    for (let second = 0; threadId && second < 600; second++) {
      yield* Effect.sleep(Duration.seconds(1));
      const shell = yield* caller.threads
        .getThreadShell(threadId)
        .pipe(Effect.orElseSucceed(() => null));
      if (!shell || shell.activeRunId === null) break;
    }
    EngineSwitch.requestRestart(0);
  });

export const layer = Access.toLayer(FreedomToolkit, {
  nish_thread_experience: Access.actsAsCaller(threadExperienceHandler),
  nish_freedom: Access.writesEnvironment((input, check) =>
    Effect.gen(function* () {
      const caller = yield* check;
      const { secretsDir } = yield* ServerConfig;
      let restartWanted = false;
      const result = yield* run(input, secretsDir, callerModel(caller), () => {
        restartWanted = true;
      });
      if (restartWanted) yield* Effect.forkDetach(restartAfterTurn(caller));
      return result;
    }),
  ),
});
