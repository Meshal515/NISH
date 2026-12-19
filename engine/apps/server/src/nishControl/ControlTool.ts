// Native NISH PC Real-Time Control Toolkit: bridges any active NISH model directly to the
// singleton Windows PC Runtime daemon while automatically forwarding the caller's exact model identity.
import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as S from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as Access from "../mcp/McpToolAccess.ts";
import { hiddenFromOutsideClients, McpInvocationContext } from "../mcp/McpInvocationContext.ts";
import { callerModel } from "../nishFreedom/FreedomTool.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { callRuntimeDaemon } from "./ControlClient.ts";

export const ControlToolkit = Toolkit.make(
  Tool.make("nish_pc_control", {
    description:
      "Control the real Windows PC through the singleton full-duplex runtime (auto-forwards your model identity to the quiet NISH floating pill). Routes: call (start/stop/status/next_event/speak (writes on screen, beside x,y when given)/show_activity (text: what you are doing now; kind: thinking, browsing, seeing, searching, editing, running, acting)/interrupt/send_text/show_pill/hide_pill), state (cached WorldState + optional uia/tabs, zero screenshots), plan (verified multi-step OS/CDP/UIA actions), browser (real Chrome/Edge CDP), vision (fallback-only DXGI ROI or user-sent pill screenshot), voice (AEC/metrics/corrections).",
    parameters: S.Struct({
      route: S.Literals(["call", "state", "plan", "browser", "vision", "voice"]),
      body: S.optionalKey(S.Record(S.String, S.Unknown)),
    }),
    success: S.String,
    failure: OrchestratorMcpFailure,
    failureMode: "return",
    dependencies: [McpInvocationContext, ThreadManagementService],
  })
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, hiddenFromOutsideClients),
);

export const layer = Access.toLayer(ControlToolkit, {
  nish_pc_control: Access.writesEnvironment((input, check) =>
    Effect.gen(function* () {
      const caller = yield* check;
      const modelName = callerModel(caller);
      return yield* Effect.tryPromise({
        try: async () => {
          const result = await callRuntimeDaemon({
            method: "POST",
            path: `/${input.route}`,
            body: input.body ?? {},
            callerModel: modelName,
          });
          return JSON.stringify(result);
        },
        catch: (error) =>
          new OrchestratorMcpFailure({
            code: "invalid_request",
            message: error instanceof Error ? error.message : String(error),
          }),
      });
    }),
  ),
});
