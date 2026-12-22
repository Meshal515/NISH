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
import * as SqlClient from "effect/sql/SqlClient";

import { resolveCanvasAgentScope } from "../canvas/Delegation.ts";

import { ServerEnvironmentIdentity } from "../environment/ServerEnvironment.ts";
import { inspectActiveMcpThread } from "../mcp/McpSessionRegistry.ts";
import {
  NISH_THREAD_EXPERIENCE_TOOL,
  threadExperiencePolicy,
} from "../nishFreedom/threadExperiencePolicy.ts";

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
  const localPolicy = threadExperiencePolicy(
    {
      ...appThread,
      interactionMode: input.runtime.interactionMode,
    },
    false,
  );
  const db = yield* Effect.serviceOption(SqlClient.SqlClient);
  const scope =
    !localPolicy.read || environmentId === null || Option.isNone(db)
      ? null
      : yield* db.value
          .withTransaction(
            resolveCanvasAgentScope({
              threadId: appThread.id,
              environmentId,
              providerInstanceId: selection.instanceId,
            }).pipe(Effect.provideService(SqlClient.SqlClient, db.value)),
          )
          .pipe(Effect.orElseSucceed(() => null));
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
    ...(scope === null
      ? {}
      : {
          canvas: {
            canvasProjectId: scope.canvasProjectId,
            canvasAgentId: scope.canvasAgentId,
            canvasCardId: scope.canvasCardId,
            parentAgentId: scope.parentAgentId,
            // The previous resolver includes a free-text user role. Do not copy user content into authority.
            role: "agent" as const,
          },
        }),
    threadExperience: {
      tool: NISH_THREAD_EXPERIENCE_TOOL,
      read: !localPolicy.read ? "denied" : observed === null ? "unknown" : "eligible",
      revise: !localPolicy.revise
        ? "denied"
        : observed === null || input.permissionsConfirmed === false
          ? "unknown"
          : "eligible",
    },
  });
  return {
    key: "nish_operational_context_v1",
    text: encodeNishOperationalContext(snapshot),
    origin: "nish-runtime" as const,
  };
});
