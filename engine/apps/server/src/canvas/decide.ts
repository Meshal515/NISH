import type {
  AgentRecord,
  CanvasCommand,
  CanvasMessage,
  CanvasSnapshot,
  ProjectEvent,
  TaskRecord,
} from "@t3tools/contracts";
import { canonicalJsonDigest } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { CanvasConflict, liveLease, normalizeTarget, validate } from "./invariants.ts";

function put<T>(rows: readonly T[], value: T, key: keyof T) {
  const index = rows.findIndex((row) => row[key] === value[key]);
  return index < 0 ? [...rows, value] : rows.with(index, value);
}

function finish(
  state: CanvasSnapshot,
  task: TaskRecord,
  now: number,
  outcome: NonNullable<TaskRecord["attempts"][number]["outcome"]>,
  reason: string | null,
): CanvasSnapshot {
  const attempts = task.attempts.map((a) =>
    a.endedAt === null ? { ...a, endedAt: now, outcome, reason, checkpoint: task.resumeFrom } : a,
  );
  const settled: TaskRecord = {
    ...task,
    state: outcome,
    reason,
    attempts,
    lease: null,
    softFileLocks: [],
  };
  const next: AgentRecord["state"] =
    outcome === "Completed" || outcome === "Cancelled" ? "Ready" : outcome;
  return {
    ...state,
    tasks: put(state.tasks, settled, "taskId"),
    agents: state.agents.map((a) => (a.agentId === task.assigneeId ? { ...a, state: next } : a)),
  };
}

const userProject = [
  "Active:Paused",
  "Waiting:Paused",
  "Paused:Active",
  "Completed:Active",
  "Archived:Paused",
];
const managerProject = [
  "Created:Active",
  "Active:Waiting",
  "Waiting:Active",
  "Active:Completed",
  "Waiting:Completed",
];
const managerAgent = [
  "Created:Ready",
  "Sleeping:Ready",
  "Ready:Sleeping",
  "Waiting:Ready",
  "Failed:Ready",
];
const managerTask = [
  "Created:Ready",
  "Ready:Waiting",
  "Waiting:Ready",
  "Failed:Ready",
  "Created:Cancelled",
  "Ready:Cancelled",
  "Waiting:Cancelled",
  "Failed:Cancelled",
];

function transitions(
  before: CanvasSnapshot | null,
  after: CanvasSnapshot,
  oldMessage: CanvasMessage | null,
  message: CanvasMessage | null,
) {
  type Transition = ProjectEvent["transitions"][number];
  const changes: Transition[] = [];
  function record(entity: Transition["entity"], id: string, from: string | undefined, to: string) {
    if (from !== to) changes.push({ entity, id, from: from ?? null, to });
  }
  record("project", after.project.projectId, before?.project.state, after.project.state);
  // Existing records keep their array position and history, even when archived.
  after.agents.forEach((a, i) => record("agent", a.agentId, before?.agents[i]?.state, a.state));
  after.tasks.forEach((t, i) => record("task", t.taskId, before?.tasks[i]?.state, t.state));
  if (message)
    record("message", message.messageId, oldMessage?.deliveryState, message.deliveryState);
  return changes;
}

export const decide = Effect.fn("Canvas.decide")(function* (
  current: CanvasSnapshot | null,
  command: CanvasCommand,
  now: number,
  existing: CanvasMessage | null,
) {
  const { projectId, actor, change, idempotencyKey } = command;
  const version = command.version + 1;
  const user = actor.type === "user";
  const engine = actor.type === "engine";
  const illegal = new CanvasConflict({ reason: "transition" });
  const denied = new CanvasConflict({ reason: "unauthorized" });
  const lost = new CanvasConflict({ reason: "lease" });
  if (actor.type === "coordinator" && current?.project.coordinatorId !== actor.agentId)
    return yield* denied;
  if (!current && (change.type !== "project" || !user || change.value.state !== "Created"))
    return yield* new CanvasConflict({ reason: "missing" });
  let state: CanvasSnapshot;
  if (current) state = { ...current, version };
  else if (change.type === "project")
    state = {
      schemaVersion: 1,
      version,
      project: change.value,
      agents: [],
      tasks: [],
      nodes: [],
      edges: [],
    };
  else return yield* illegal;
  const { project, agents, tasks, nodes, edges } = state;
  if (project.state === "Archived" && change.type !== "project") return yield* illegal;
  let message: CanvasMessage | null = null;
  let type: ProjectEvent["type"] = change.type;
  const affectedIds: string[] = [];
  switch (change.type) {
    case "project": {
      const p = change.value;
      if (engine || p.projectId !== projectId) return yield* denied;
      if (
        !user &&
        (p.coordinatorId !== project.coordinatorId ||
          canonicalJsonDigest([p.policy, p.repositories, p.environment]) !==
            canonicalJsonDigest([project.policy, project.repositories, project.environment]))
      )
        return yield* denied;
      const transition = project.state + ":" + p.state;
      if (
        project.state !== p.state &&
        !managerProject.includes(transition) &&
        !(user && (p.state === "Archived" || userProject.includes(transition)))
      )
        return yield* illegal;
      state = { ...state, project: p };
      affectedIds.push(projectId);
      break;
    }
    case "agent": {
      const a = change.value;
      const old = agents.find((row) => row.agentId === a.agentId);
      if (!old && (!user || a.state !== "Created")) return yield* illegal;
      if (old && (a.threadId !== old.threadId || a.environmentId !== old.environmentId))
        return yield* denied;
      const bindingChanged =
        !old ||
        old.providerSessionId !== a.providerSessionId ||
        old.driver !== a.driver ||
        old.instanceId !== a.instanceId;
      if (old) {
        if (
          !user &&
          (a.canCoordinate !== old.canCoordinate ||
            a.name !== old.name ||
            a.role !== old.role ||
            (!engine && bindingChanged))
        )
          return yield* denied;
        if (old.state === "Running" && bindingChanged) return yield* illegal;
        const transition = old.state + ":" + a.state;
        if (
          old.state !== a.state &&
          (engine ||
            (!managerAgent.includes(transition) &&
              !(
                user &&
                ((a.state === "Archived" && old.state !== "Running") ||
                  transition === "Archived:Sleeping" ||
                  transition === "Needs Intervention:Ready")
              )))
        )
          return yield* illegal;
      }
      const sessions = old?.sessions ?? [];
      const record: AgentRecord = {
        ...a,
        sessions:
          bindingChanged && a.providerSessionId !== null
            ? [
                ...sessions,
                {
                  driver: a.driver,
                  instanceId: a.instanceId,
                  providerSessionId: a.providerSessionId,
                  boundAt: now,
                },
              ]
            : sessions,
      };
      state = { ...state, agents: put(agents, record, "agentId") };
      affectedIds.push(a.agentId);
      break;
    }
    case "task": {
      const t = change.value;
      const old = tasks.find((row) => row.taskId === t.taskId);
      if (
        engine ||
        (!old && t.state !== "Created") ||
        old?.state === "Running" ||
        old?.state === "Completed" ||
        old?.state === "Cancelled"
      )
        return yield* illegal;
      if (
        old &&
        old.state !== t.state &&
        !managerTask.includes(old.state + ":" + t.state) &&
        !(
          user &&
          old.state === "Needs Intervention" &&
          (t.state === "Ready" || t.state === "Cancelled")
        )
      )
        return yield* illegal;
      if (["Waiting", "Failed", "Needs Intervention"].includes(t.state) && !t.reason)
        return yield* illegal;
      const record: TaskRecord = {
        attempts: [],
        lease: null,
        softFileLocks: [],
        outputRefs: [],
        evidenceRefs: [],
        resumeFrom: null,
        counters: { cycles: 0, messages: 0, repetitions: 0 },
        ...old,
        ...t,
      };
      state = { ...state, tasks: put(tasks, record, "taskId") };
      affectedIds.push(t.taskId);
      break;
    }
    case "node":
    case "edge":
    case "removeNode":
    case "removeEdge": {
      if (engine) return yield* denied;
      if (change.type === "node") {
        state = { ...state, nodes: put(nodes, change.value, "nodeId") };
        affectedIds.push(change.value.nodeId);
      } else if (change.type === "edge") {
        state = { ...state, edges: put(edges, change.value, "edgeId") };
        affectedIds.push(change.value.edgeId);
      } else if (change.type === "removeNode") {
        const id = change.nodeId;
        const incident = edges.filter((e) => e.source === id || e.target === id);
        state = {
          ...state,
          nodes: nodes.filter((n) => n.nodeId !== id),
          edges: edges.filter((e) => !incident.includes(e)),
        };
        affectedIds.push(id, ...incident.map((e) => e.edgeId));
      } else {
        state = { ...state, edges: edges.filter((e) => e.edgeId !== change.edgeId) };
        affectedIds.push(change.edgeId);
      }
      break;
    }
    case "start": {
      if (!engine) return yield* denied;
      const { taskId, ownerId, attemptId, runId, leaseId } = change;
      const task = tasks.find((t) => t.taskId === taskId);
      const owner = agents.find((a) => a.agentId === ownerId);
      if (
        !task ||
        task.state !== "Ready" ||
        task.assigneeId !== ownerId ||
        owner?.state !== "Ready" ||
        project.state !== "Active"
      )
        return yield* illegal;
      if (
        tasks.some((t) =>
          t.attempts.some(
            (a) => a.attemptId === attemptId || a.leaseId === leaseId || a.runId === runId,
          ),
        )
      )
        return yield* lost;
      const ref = { attemptId, runId, leaseId, ownerId };
      const expiresAt = now + change.ttlMs;
      const softFileLocks = [];
      for (const target of change.targets) {
        const path = normalizeTarget(target.path);
        if (!path) return yield* new CanvasConflict({ reason: "lock" });
        softFileLocks.push({ ...target, path, leaseId, expiresAt });
      }
      const started: TaskRecord = {
        ...task,
        state: "Running",
        reason: null,
        lease: { ...ref, expiresAt },
        softFileLocks,
        attempts: [
          ...task.attempts,
          {
            ...ref,
            startedAt: now,
            endedAt: null,
            reason: null,
            outcome: null,
            checkpoint: task.resumeFrom,
          },
        ],
      };
      state = {
        ...state,
        tasks: put(tasks, started, "taskId"),
        agents: put(agents, { ...owner, state: "Running" }, "agentId"),
      };
      affectedIds.push(taskId, ownerId);
      break;
    }
    case "reconcile": {
      if (!engine) return yield* denied;
      for (const task of tasks) {
        if (task.state !== "Running") continue;
        const lease = liveLease(task, now);
        if (
          lease &&
          change.confirmed.some(
            (c) =>
              c.leaseId === lease.leaseId &&
              c.runId === lease.runId &&
              c.attemptId === lease.attemptId &&
              c.ownerId === lease.ownerId,
          )
        )
          continue;
        state = finish(state, task, now, "Waiting", lease ? "runtime-lost" : "lease-expired");
        affectedIds.push(task.taskId, ...(task.assigneeId ? [task.assigneeId] : []));
      }
      break;
    }
    case "progress":
    case "settle":
    case "message": {
      if (!engine) return yield* denied;
      const id = change.type === "message" ? change.value.taskId : change.taskId;
      const task = tasks.find((t) => t.taskId === id);
      const lease = task && liveLease(task, now);
      if (!task || !lease || lease.leaseId !== change.leaseId) return yield* lost;
      affectedIds.push(id, lease.ownerId);
      if (change.type === "settle") {
        if (change.outcome !== "Completed" && !change.reason) return yield* illegal;
        state = finish(
          state,
          {
            ...task,
            outputRefs: [...task.outputRefs, ...change.outputRefs],
            evidenceRefs: [...task.evidenceRefs, ...change.evidenceRefs],
          },
          now,
          change.outcome,
          change.reason,
        );
        break;
      }
      const counters = { ...task.counters };
      if (change.type === "message") {
        if (existing) return yield* new CanvasConflict({ reason: "duplicate" });
        if (
          change.value.senderId !== lease.ownerId ||
          !agents.some((a) => a.agentId === change.value.recipientId && a.state !== "Archived")
        )
          return yield* denied;
        counters.messages++;
      } else {
        counters.cycles++;
        if (change.repeated) counters.repetitions++;
      }
      const limit = project.policy.breaker;
      if (
        counters.messages > limit.messages ||
        counters.cycles > limit.cycles ||
        counters.repetitions > limit.repetitions
      ) {
        state = finish(state, task, now, "Needs Intervention", "circuit-breaker");
        type = "breaker";
        break;
      }
      let updated = { ...task, counters };
      if (change.type === "message") {
        message = { ...change.value, version, idempotencyKey, deliveryState: "Recorded" };
        affectedIds.push(message.messageId, message.recipientId);
      } else {
        const expiresAt = now + change.ttlMs;
        updated = {
          ...updated,
          resumeFrom: change.checkpoint ?? task.resumeFrom,
          lease: { ...lease, expiresAt },
          softFileLocks: task.softFileLocks.map((l) => ({ ...l, expiresAt })),
        };
      }
      state = { ...state, tasks: put(tasks, updated, "taskId") };
      break;
    }
    case "delivery": {
      if (!engine || !existing) return yield* denied;
      const valid = ["Recorded:Delivered", "Recorded:Failed", "Delivered:Read", "Failed:Delivered"];
      if (!valid.includes(existing.deliveryState + ":" + change.state)) return yield* illegal;
      message = { ...existing, version, idempotencyKey, deliveryState: change.state };
      affectedIds.push(message.messageId);
      break;
    }
  }
  const conflict = validate(state, now);
  if (conflict) return yield* conflict;
  const event: ProjectEvent = {
    type,
    actor,
    projectId,
    version,
    sequence: version,
    idempotencyKey,
    occurredAt: now,
    affectedIds,
    transitions: transitions(current, state, existing, message),
  };
  return { state, event, message };
});
