import type {
  ModelSelection,
  OrchestrationV2AppThread,
  ProviderDriverKind,
} from "@t3tools/contracts";
import type { ProviderAdapterV2RuntimePolicy } from "@t3tools/provider-core/server/ProviderAdapter";
import {
  buildNishOperationalContext,
  encodeNishOperationalContext,
} from "@t3tools/provider-core/server/runtimeInstructions";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { ServerEnvironmentIdentity } from "../environment/ServerEnvironment.ts";
import { inspectActiveMcpThread } from "../mcp/McpSessionRegistry.ts";

export const operationalTurnContext = Effect.fn("Nish.operationalTurnContext")(function* (input: {
  readonly appThread: OrchestrationV2AppThread;
  readonly selection: ModelSelection;
  readonly driver: ProviderDriverKind;
  readonly runtime: Pick<ProviderAdapterV2RuntimePolicy, "runtimeMode" | "interactionMode">;
  readonly actualModel?: string | undefined;
  readonly requestedEffort?: string | undefined;
  readonly permissionsConfirmed?: boolean;
  readonly attachmentCount: number;
}) {
  const { appThread, selection, actualModel, requestedEffort } = input;
  const observed = yield* inspectActiveMcpThread(appThread.id, selection.instanceId);
  const server = yield* Effect.serviceOption(ServerEnvironmentIdentity);
  const environmentId =
    observed?.environmentId ??
    (Option.isSome(server) ? yield* server.value.getEnvironmentId : null);
  const snapshot = buildNishOperationalContext({
    environmentId,
    thread: {
      id: appThread.id,
      projectId: appThread.projectId,
      createdAt: DateTime.formatIso(appThread.createdAt),
      linked: appThread.linkOrigin != null || appThread.delegatedFrom != null,
      linkedDelegation: appThread.delegatedFrom != null,
      lineage: appThread.lineage,
    },
    driver: input.driver,
    selection,
    runtime: {
      runtimeMode: input.runtime.runtimeMode,
      interactionMode: input.runtime.interactionMode,
    },
    ...(actualModel === undefined ? {} : { actualModel }),
    ...(requestedEffort === undefined ? {} : { requestedEffort }),
    ...(observed === null
      ? {}
      : {
          mcpCapabilities: observed.capabilities,
        }),
    ...(input.permissionsConfirmed === undefined
      ? {}
      : { permissionsConfirmed: input.permissionsConfirmed }),
    attachmentCount: input.attachmentCount,
  });
  return {
    key: "nish_operational_context_v1",
    text: encodeNishOperationalContext(snapshot),
    origin: "nish-runtime" as const,
  };
});
