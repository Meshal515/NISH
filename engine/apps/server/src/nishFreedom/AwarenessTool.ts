import * as S from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";
import * as Effect from "effect/Effect";

import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Access from "../mcp/McpToolAccess.ts";
import { hiddenFromOutsideClients } from "../mcp/McpInvocationContext.ts";
import { nishCapabilities } from "./awareness.ts";

export const AwarenessToolkit = Toolkit.make(
  Tool.make("nish_capabilities", {
    description:
      "Optional NISH feature reference. For current role, scope and access, use the live turn context.",
    parameters: S.Struct({
      /** Optional; the map is small enough to return whole. */
      topic: S.optionalKey(S.String.check(S.isMaxLength(80))),
    }),
    success: S.String,
    failure: OrchestratorMcpFailure,
    failureMode: "return",
  })
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, hiddenFromOutsideClients),
);

export const layer = Access.toLayer(AwarenessToolkit, {
  nish_capabilities: Access.reads(() => Effect.succeed(nishCapabilities())),
});
