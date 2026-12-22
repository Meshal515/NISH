import {
  CanvasSnapshot,
  type AgentRecord,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2Subagent,
  type ThreadId,
  type EnvironmentId,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import { ServerEnvironmentIdentity } from "../environment/ServerEnvironment.ts";
import * as CanvasStore from "./CanvasStore.ts";
import { delegatedEdgeId } from "./invariants.ts";

const snapshot = Schema.decodeEffect(Schema.fromJsonString(CanvasSnapshot));
const active = (w: typeof CanvasSnapshot.Type) =>
  w.project.pageKind === undefined && ["Created", "Active", "Waiting"].includes(w.project.state);

export const matchesDelegatedLineage = Effect.fn("Nish.Canvas.matchesDelegatedLineage")(function* (
  agent: AgentRecord,
  sql: SqlClient.SqlClient,
) {
  const link = agent.delegation;
  if (!link) return false;
  const [row] = yield* sql`SELECT 1
    FROM orchestration_v2_projection_subagents s
    JOIN orchestration_v2_projection_threads c ON c.thread_id=s.child_thread_id
    JOIN orchestration_v2_projection_threads p ON p.thread_id=s.thread_id
    WHERE s.subagent_id=${link.taskId} AND s.thread_id=${link.parentThreadId}
      AND s.run_id=${link.parentRunId} AND s.child_thread_id=${agent.threadId}
      AND s.provider=${agent.instanceId} AND s.origin='app_owned'
      AND p.deleted_at IS NULL AND p.archived_at IS NULL
      AND c.deleted_at IS NULL AND c.archived_at IS NULL AND c.project_id=p.project_id
      AND json_extract(c.payload_json,'$.forkedFrom.nodeId')=s.subagent_id
      AND json_extract(c.payload_json,'$.lineage.parentThreadId')=s.thread_id
      AND json_extract(c.payload_json,'$.lineage.relationshipToParent')='subagent'`;
  return row !== undefined;
});

export const validateDelegatedAncestry = Effect.fn("Nish.Canvas.validateDelegatedAncestry")(
  function* (w: typeof CanvasSnapshot.Type, agent: AgentRecord, sql: SqlClient.SqlClient) {
    let current = agent;
    const seen = new Set<string>();
    while (current.delegation) {
      if (
        seen.has(current.agentId) ||
        seen.size >= 32 ||
        !(yield* matchesDelegatedLineage(current, sql))
      )
        return false;
      seen.add(current.agentId);
      const link = current.delegation;
      const parent = w.agents.find(
        (a) =>
          a.agentId === link.parentAgentId &&
          a.threadId === link.parentThreadId &&
          a.environmentId === current.environmentId &&
          a.state !== "Archived" &&
          a.briefAccess !== false,
      );
      if (!parent || !w.nodes.some((n) => n.type === "agent" && n.refId === parent.agentId))
        return false;
      const parentCards = new Set(
        w.nodes
          .filter((n) => n.type === "agent" && n.refId === parent.agentId)
          .map((n) => n.nodeId),
      );
      const childCards = new Set(
        w.nodes
          .filter((n) => n.type === "agent" && n.refId === current.agentId)
          .map((n) => n.nodeId),
      );
      if (
        !w.edges.some(
          (edge) =>
            edge.type === "delegation" &&
            parentCards.has(edge.source) &&
            childCards.has(edge.target) &&
            edge.edgeId ===
              delegatedEdgeId(w.project.projectId, edge.source, edge.target, link.taskId),
        )
      )
        return false;
      current = parent;
    }
    return true;
  },
);

const applicationChild = (
  parentThreadId: ThreadId,
  events: ReadonlyArray<OrchestrationV2DomainEvent>,
): OrchestrationV2Subagent | undefined =>
  events.find(
    (event): event is Extract<OrchestrationV2DomainEvent, { type: "subagent.updated" }> =>
      event.type === "subagent.updated" &&
      event.threadId === parentThreadId &&
      event.payload.origin === "app_owned" &&
      event.payload.childThreadId !== null,
  )?.payload;

/** Run inside the same transaction as the thread projection and provider outbox.
 * This neither launches a second thread nor turns any previously shared item into a child grant.
 */
export const attachCanvasDelegation = Effect.fn("Nish.Canvas.attachDelegation")(function* (
  parentThread: ThreadId,
  events: ReadonlyArray<OrchestrationV2DomainEvent>,
) {
  const child = applicationChild(parentThread, events);
  if (!child?.childThreadId || !child.runId) return;
  const created = events.find(
    (e) => e.type === "thread.created" && e.threadId === child.childThreadId,
  );
  if (created?.type !== "thread.created") return;
  const sql = yield* SqlClient.SqlClient;
  // Upstream standalone and old test harnesses can run without NISH migrations.
  const [table] =
    yield* sql`SELECT 1 FROM sqlite_master WHERE name='canvas_projects' AND type='table'`;
  if (!table) return;
  const candidates = yield* sql<{ snapshot: string }>`
    SELECT p.snapshot FROM canvas_projects p
    WHERE json_extract(p.snapshot,'$.project.pageKind') IS NULL
      AND json_extract(p.snapshot,'$.project.state') IN ('Created','Active','Waiting')
      AND EXISTS (SELECT 1 FROM json_each(p.snapshot,'$.agents') a
        WHERE json_extract(a.value,'$.threadId')=${parentThread}
          AND json_extract(a.value,'$.state')<>'Archived') LIMIT 2`;
  if (candidates.length !== 1) return;
  const board = yield* snapshot(candidates[0]!.snapshot);
  if (!active(board)) return;
  const parents = board.agents.filter((a) => a.threadId === parentThread && a.state !== "Archived");
  if (parents.length !== 1) return;
  const parent = parents[0]!;
  if (
    parent.briefAccess === false ||
    !board.nodes.some((n) => n.type === "agent" && n.refId === parent.agentId)
  )
    return;
  const [run] = yield* sql`SELECT 1 FROM orchestration_v2_projection_runs r
    JOIN orchestration_v2_projection_threads t ON t.thread_id=r.thread_id
    WHERE r.run_id=${child.runId} AND r.thread_id=${parentThread} AND r.provider=${parent.instanceId}
      AND t.archived_at IS NULL AND t.deleted_at IS NULL`;
  if (!run || (parent.delegation && !(yield* validateDelegatedAncestry(board, parent, sql))))
    return;
  const store = yield* CanvasStore.CanvasStore.pipe(
    Effect.provide(CanvasStore.layer),
    Effect.provideService(ServerEnvironmentIdentity, {
      getEnvironmentId: Effect.succeed(parent.environmentId),
    }),
  );
  const agentId = "child-" + child.childThreadId;
  yield* store.commit({
    actor: { type: "engine", deviceId: "app-delegation" },
    projectId: board.project.projectId,
    version: board.version,
    idempotencyKey: "delegation:" + child.id,
    change: {
      type: "delegateAgent",
      binding: {
        agentId,
        threadId: child.childThreadId,
        environmentId: parent.environmentId,
        name: created.payload.title,
        role: "Delegated agent",
        driver: child.driver,
        instanceId: child.providerInstanceId,
        ...(child.model ? { modelId: child.model } : {}),
      },
      delegation: {
        parentAgentId: parent.agentId,
        parentThreadId: parentThread,
        parentRunId: child.runId,
        taskId: child.id,
      },
    },
  });
});

/** Scalars only; callers re-authorize their operation rather than trusting an old snapshot. */
export const resolveCanvasAgentScope = Effect.fn("Nish.Canvas.resolveAgentScope")(
  function* (origin: {
    threadId: ThreadId;
    environmentId: EnvironmentId;
    providerInstanceId: ProviderInstanceId;
  }) {
    const sql = yield* SqlClient.SqlClient;
    const candidates = yield* sql<{ snapshot: string }>`
    SELECT p.snapshot FROM canvas_projects p WHERE EXISTS (
      SELECT 1 FROM json_each(p.snapshot,'$.agents') a
      WHERE json_extract(a.value,'$.threadId')=${origin.threadId}
        AND json_extract(a.value,'$.environmentId')=${origin.environmentId}
        AND json_extract(a.value,'$.state')<>'Archived'
    ) LIMIT 2`;
    if (candidates.length !== 1) return null;
    const board = yield* snapshot(candidates[0]!.snapshot);
    if (!active(board)) return null;
    const agents = board.agents.filter(
      (a) =>
        a.threadId === origin.threadId &&
        a.environmentId === origin.environmentId &&
        a.state !== "Archived",
    );
    const agent = agents.length === 1 ? agents[0] : undefined;
    if (
      !agent ||
      agent.briefAccess === false ||
      agent.instanceId !== origin.providerInstanceId ||
      (agent.delegation && !(yield* validateDelegatedAncestry(board, agent, sql)))
    )
      return null;
    const [live] = yield* sql`SELECT 1 FROM orchestration_v2_projection_threads
    WHERE thread_id=${origin.threadId} AND deleted_at IS NULL AND archived_at IS NULL`;
    const card = board.nodes.find((n) => n.type === "agent" && n.refId === agent.agentId);
    if (!live || !card) return null;
    return {
      canvasProjectId: board.project.projectId,
      canvasAgentId: agent.agentId,
      canvasCardId: card.nodeId,
      role: agent.role,
      parentAgentId: agent.delegation?.parentAgentId ?? null,
    };
  },
);
