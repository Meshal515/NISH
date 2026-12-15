import * as Schema from "effect/Schema";
import {
  CheckpointRef,
  EnvironmentId,
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  ProviderSessionId,
  RunId,
  ThreadId,
  TrimmedNonEmptyString as Id,
} from "./baseSchemas.ts";
import { ProviderDriverKind, ProviderInstanceId } from "./providerInstance.ts";

const refs = Schema.Array(Id);
const positive = Schema.Finite.check(Schema.isGreaterThan(0));
const projectId = Id.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_-]*$/));
const position = { x: Schema.Finite, y: Schema.Finite };
const revision = { version: NonNegativeInt, idempotencyKey: Id };
const repository = Schema.Struct({
  repoId: Id,
  environmentId: EnvironmentId,
  projectId: ProjectId,
  access: Schema.Literals(["Read", "Write"]),
  stableBranch: Id,
});
const limits = { cycles: PositiveInt, messages: PositiveInt, repetitions: PositiveInt };

export const SharedState = Schema.Struct({
  goal: Schema.String,
  constraints: refs,
  decisionRefs: refs,
});
export type SharedState = typeof SharedState.Type;

export const CanvasProject = Schema.Struct({
  projectId,
  title: Id,
  state: Schema.Literals(["Created", "Active", "Waiting", "Paused", "Completed", "Archived"]),
  repositories: Schema.Array(repository),
  shared: SharedState,
  environment: Schema.Struct({
    status: Schema.Literals(["Unknown", "Validating", "Ready", "Stale", "Failed"]),
    fingerprint: Schema.NullOr(Id),
    buildCommands: refs,
    validatedAt: Schema.NullOr(NonNegativeInt),
  }),
  coordinatorId: Schema.NullOr(Id),
  policy: Schema.Struct({
    mobileConcurrency: PositiveInt,
    desktopConcurrency: Schema.Union([Schema.Literal("adaptive"), PositiveInt]),
    handoff: Schema.Literals(["manual", "on-approval", "automatic"]),
    subagents: Schema.Literal("approval-required"),
    breaker: Schema.Struct(limits),
  }),
});
export type CanvasProject = typeof CanvasProject.Type;

export const CanvasViewState = Schema.Struct({
  ...revision,
  projectId,
  userId: Id,
  deviceId: Id,
  camera: Schema.Struct({ ...position, zoom: positive }),
  selectedNodeIds: refs,
});
export type CanvasViewState = typeof CanvasViewState.Type;

export const CanvasNode = Schema.Struct({
  nodeId: Id,
  type: Schema.Literals(["agent", "task", "note", "image", "file", "report", "vault_ref"]),
  ...position,
  width: positive,
  height: positive,
  refId: Id,
});
export type CanvasNode = typeof CanvasNode.Type;

export const CanvasEdge = Schema.Struct({
  edgeId: Id,
  source: Id,
  target: Id,
  type: Schema.Literals([
    "delegation",
    "dependency",
    "knowledge_ref",
    "shared_resource",
    "review",
    "result",
    "communication",
    "ownership",
  ]),
});
export type CanvasEdge = typeof CanvasEdge.Type;

export const HandoffPacket = Schema.Struct({
  sourceThreadId: ThreadId,
  sourceSessionId: ProviderSessionId,
  taskIds: refs,
  decisionRefs: refs,
  evidenceRefs: refs,
  checkpoint: Schema.NullOr(CheckpointRef),
});
export type HandoffPacket = typeof HandoffPacket.Type;

const provider = { driver: ProviderDriverKind, instanceId: ProviderInstanceId };
const agent = {
  agentId: Id,
  threadId: ThreadId,
  environmentId: EnvironmentId,
  name: Id,
  role: Id,
  canCoordinate: Schema.Boolean,
  ...provider,
  providerSessionId: Schema.NullOr(ProviderSessionId),
  visual: Schema.Struct({ logoKey: Id, colorToken: Id }),
  state: Schema.Literals([
    "Created",
    "Ready",
    "Sleeping",
    "Running",
    "Waiting",
    "Failed",
    "Needs Intervention",
    "Archived",
  ]),
  handoff: Schema.NullOr(HandoffPacket),
};
export const AgentRecord = Schema.Struct({
  ...agent,
  sessions: Schema.Array(
    Schema.Struct({
      ...provider,
      providerSessionId: ProviderSessionId,
      boundAt: NonNegativeInt,
    }),
  ),
});
export type AgentRecord = typeof AgentRecord.Type;

const attemptRef = { attemptId: Id, runId: RunId, ownerId: Id, leaseId: Id };
export const TaskLease = Schema.Struct({ ...attemptRef, expiresAt: NonNegativeInt });
export type TaskLease = typeof TaskLease.Type;
const target = Schema.Struct({ repoId: Id, path: Id });
export const SoftFileLock = Schema.Struct({
  ...target.fields,
  leaseId: Id,
  expiresAt: NonNegativeInt,
});
export type SoftFileLock = typeof SoftFileLock.Type;

const outcome = Schema.Literals([
  "Completed",
  "Failed",
  "Waiting",
  "Cancelled",
  "Needs Intervention",
]);
export const TaskAttempt = Schema.Struct({
  ...attemptRef,
  startedAt: NonNegativeInt,
  endedAt: Schema.NullOr(NonNegativeInt),
  outcome: Schema.NullOr(outcome),
  reason: Schema.NullOr(Id),
  checkpoint: Schema.NullOr(CheckpointRef),
});
export type TaskAttempt = typeof TaskAttempt.Type;

const task = {
  taskId: Id,
  title: Id,
  assigneeId: Schema.NullOr(Id),
  dependencies: refs,
  state: Schema.Literals([
    "Created",
    "Ready",
    "Running",
    "Waiting",
    "Failed",
    "Completed",
    "Cancelled",
    "Needs Intervention",
  ]),
  worktree: Schema.NullOr(Schema.Struct({ repoId: Id, path: Id, branch: Id, baseCommit: Id })),
  acceptanceCriteria: refs,
  reason: Schema.NullOr(Id),
};
export const TaskRecord = Schema.Struct({
  ...task,
  lease: Schema.NullOr(TaskLease),
  attempts: Schema.Array(TaskAttempt),
  softFileLocks: Schema.Array(SoftFileLock),
  resumeFrom: Schema.NullOr(CheckpointRef),
  outputRefs: refs,
  evidenceRefs: refs,
  counters: Schema.Struct({
    cycles: NonNegativeInt,
    messages: NonNegativeInt,
    repetitions: NonNegativeInt,
  }),
});
export type TaskRecord = typeof TaskRecord.Type;

const message = {
  messageId: Id,
  taskId: Id,
  senderId: Id,
  recipientId: Id,
  type: Schema.Literals([
    "help",
    "review",
    "handoff",
    "conflict",
    "attachment",
    "result",
    "message",
  ]),
  body: Schema.String,
  attachments: refs,
};
export const CanvasMessage = Schema.Struct({
  ...revision,
  ...message,
  deliveryState: Schema.Literals(["Recorded", "Delivered", "Read", "Failed"]),
});
export type CanvasMessage = typeof CanvasMessage.Type;

export const CanvasSnapshot = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  version: NonNegativeInt,
  project: CanvasProject,
  agents: Schema.Array(AgentRecord),
  tasks: Schema.Array(TaskRecord),
  nodes: Schema.Array(CanvasNode),
  edges: Schema.Array(CanvasEdge),
});
export type CanvasSnapshot = typeof CanvasSnapshot.Type;

export const CanvasRestore = Schema.Struct({ ...CanvasSnapshot.fields, unverifiedAgentIds: refs });
export type CanvasRestore = typeof CanvasRestore.Type;

const actor = Schema.Union([
  Schema.Struct({ type: Schema.Literal("user"), userId: Id }),
  Schema.Struct({ type: Schema.Literal("coordinator"), agentId: Id }),
  Schema.Struct({ type: Schema.Literal("engine") }),
]);
const owned = { taskId: Id, leaseId: Id };
const change = Schema.Union([
  Schema.Struct({ type: Schema.Literal("project"), value: CanvasProject }),
  Schema.Struct({ type: Schema.Literal("agent"), value: Schema.Struct(agent) }),
  Schema.Struct({ type: Schema.Literal("task"), value: Schema.Struct(task) }),
  Schema.Struct({ type: Schema.Literal("node"), value: CanvasNode }),
  Schema.Struct({ type: Schema.Literal("edge"), value: CanvasEdge }),
  Schema.Struct({ type: Schema.Literal("removeNode"), nodeId: Id }),
  Schema.Struct({ type: Schema.Literal("removeEdge"), edgeId: Id }),
  Schema.Struct({
    type: Schema.Literal("start"),
    taskId: Id,
    ...attemptRef,
    ttlMs: PositiveInt,
    targets: Schema.Array(target),
  }),
  Schema.Struct({
    type: Schema.Literal("progress"),
    ...owned,
    checkpoint: Schema.NullOr(CheckpointRef),
    ttlMs: PositiveInt,
    repeated: Schema.Boolean,
  }),
  Schema.Struct({
    type: Schema.Literal("settle"),
    ...owned,
    outcome,
    reason: Schema.NullOr(Id),
    outputRefs: refs,
    evidenceRefs: refs,
  }),
  Schema.Struct({
    type: Schema.Literal("reconcile"),
    confirmed: Schema.Array(Schema.Struct(attemptRef)),
  }),
  Schema.Struct({ type: Schema.Literal("message"), leaseId: Id, value: Schema.Struct(message) }),
  Schema.Struct({
    type: Schema.Literal("delivery"),
    messageId: Id,
    state: Schema.Literals(["Delivered", "Read", "Failed"]),
  }),
]);
export const CanvasCommand = Schema.Struct({ ...revision, projectId, actor, change });
export type CanvasCommand = typeof CanvasCommand.Type;

export const ProjectEvent = Schema.Struct({
  ...revision,
  projectId,
  sequence: PositiveInt,
  occurredAt: NonNegativeInt,
  actor,
  type: Schema.Literals([...change.members.map((member) => member.fields.type.literal), "breaker"]),
  affectedIds: refs,
  transitions: Schema.Array(
    Schema.Struct({
      entity: Schema.Literals(["project", "agent", "task", "message"]),
      id: Id,
      from: Schema.NullOr(Id),
      to: Id,
    }),
  ),
});
export type ProjectEvent = typeof ProjectEvent.Type;
