import { ChatAttachment } from "./chatAttachment.ts";
import * as Schema from "effect/Schema";
import {
  ApprovalRequestId,
  CheckpointRef,
  CommandId,
  type ScheduledTaskId,
  EnvironmentId,
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  ProviderSessionId,
  RunId,
  ThreadId,
  TrimmedNonEmptyString as Id,
} from "./baseSchemas.ts";
import { DeviceId } from "./device.ts";
import { ProviderDriverKind, ProviderInstanceId } from "./providerInstance.ts";

const refs = Schema.Array(Id);
const positive = Schema.Finite.check(Schema.isGreaterThan(0));
const projectId = Id.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_-]*$/));
// Keep check-ins on the native scheduler. The command survives retries and its
// project scope survives a rename or a prompt edit.
export const canvasCheckInCommand = (board: string, nonce: string) =>
  CommandId.make("canvas-check-in:" + board + ":" + nonce);
export const canvasCheckInProject = (taskId: ScheduledTaskId) =>
  /^scheduled-task:canvas-check-in:([A-Za-z0-9_-]+):/u.exec(taskId)?.[1];
const position = { x: Schema.Finite, y: Schema.Finite };
const revision = { version: NonNegativeInt, idempotencyKey: Id };
const repository = Schema.Struct({
  repoId: Id,
  environmentId: EnvironmentId,
  projectId: ProjectId,
  access: Schema.Literals(["Read", "Write"]),
  stableBranch: Schema.NullOr(Id),
});
const limits = { cycles: PositiveInt, messages: PositiveInt, repetitions: PositiveInt };

export const SharedState = Schema.Struct({
  goal: Schema.String,
  constraints: refs,
  decisionRefs: refs,
});
export type SharedState = typeof SharedState.Type;

const pageKind = Schema.Literals(["blueprint", "note", "vault", "folder"]);
const pageInfo = {
  pageKind: Schema.optionalKey(pageKind),
  parentPageId: Schema.optionalKey(projectId),
};
export const CanvasProject = Schema.Struct({
  ...pageInfo,
  projectId,
  title: Id,
  pinned: Schema.optionalKey(Schema.Boolean),
  state: Schema.Literals([
    "Created",
    "Planning",
    "Starting",
    "Active",
    "Waiting",
    "Paused",
    "Recovering",
    "Completed",
    "Archived",
  ]),
  pauseMode: Schema.optionalKey(Schema.Literals(["block-new", "drain", "safe-stop", "cancel"])),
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
    subagents: Schema.Union([
      Schema.Literal("approval-required"),
      Schema.Struct({ type: Schema.Literal("preapproved"), policyRef: Id }),
    ]),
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

const objectHistory = Schema.Struct({
  ownerId: Id,
  createdAt: NonNegativeInt,
  updatedAt: NonNegativeInt,
  permissionRefs: refs,
  archived: Schema.Boolean,
});
export const CanvasNode = Schema.Struct({
  groupId: Schema.optionalKey(Id),
  history: Schema.optionalKey(objectHistory),
  nodeId: Id,
  type: Schema.Literals(["agent", "task", "note", "image", "file", "report", "vault_ref"]),
  ...position,
  width: positive,
  height: positive,
  refId: Id,
  // How a card on a blueprint is drawn. A card without it is a plain card.
  shape: Schema.optionalKey(Schema.Literals(["sticky", "box", "circle", "diamond", "text"])),
  tint: Schema.optionalKey(Schema.Literals(["ivory", "sand", "clay", "sage", "sky", "plum"])),
});
export type CanvasNode = typeof CanvasNode.Type;

const port = Schema.Literals(["left", "right", "top", "bottom"]);
export const CanvasEdge = Schema.Struct({
  sourcePort: Schema.optionalKey(port),
  targetPort: Schema.optionalKey(port),
  history: Schema.optionalKey(objectHistory),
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
  context: Schema.optionalKey(
    Schema.Struct({
      goalRef: Id,
      latestInstructionRef: Id,
      completedRefs: refs,
      remainingRefs: refs,
      constraintRefs: refs,
      worktreeRefs: refs,
      commitRefs: refs,
      changedFileRefs: refs,
      testRefs: refs,
      errorRefs: refs,
      buildCommandRefs: refs,
      attachmentRefs: refs,
      nextStep: Id,
    }),
  ),
  sourceSessionId: ProviderSessionId,
  taskIds: refs,
  decisionRefs: refs,
  evidenceRefs: refs,
  checkpoint: Schema.NullOr(CheckpointRef),
});
export type HandoffPacket = typeof HandoffPacket.Type;

const provider = {
  modelId: Schema.optionalKey(Id),
  accountRef: Schema.optionalKey(Id),
  driver: ProviderDriverKind,
  instanceId: ProviderInstanceId,
};
const activeAgentStates = [
  "Running",
  "Waiting for Tool",
  "Waiting for Agent",
  "Waiting for Approval",
  "Waiting for Resources",
  "Waiting for Dependency",
  "Waiting for Quota",
  "Disconnected",
  "Recovering",
] as const;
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
    "Queued",
    "Starting",
    "Completed",
    "Cancelled",
    "Paused",
    ...activeAgentStates,
    "Waiting",
    "Failed",
    "Needs Intervention",
    "Archived",
  ]),
  handoff: Schema.NullOr(HandoffPacket),
};
const delegatedLineage = Schema.Struct({
  parentAgentId: Id,
  parentThreadId: ThreadId,
  parentRunId: RunId,
  taskId: Id,
});
export const AgentRecord = Schema.Struct({
  ...agent,
  briefAccess: Schema.optionalKey(Schema.Boolean),
  delegation: Schema.optionalKey(delegatedLineage),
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
const recoveryProof = Schema.Struct({
  stoppedRunId: RunId,
  stopRef: Id,
  worktreeCheckRef: Id,
  backgroundSettledRef: Id,
  approvalsSettledRef: Id,
});
export const TaskLease = Schema.Struct({
  ...attemptRef,
  ownerDeviceId: Schema.optionalKey(DeviceId),
  expiresAt: NonNegativeInt,
});
export type TaskLease = typeof TaskLease.Type;
const target = Schema.Struct({ repoId: Id, path: Id });
export const SoftFileLock = Schema.Struct({
  ...target.fields,
  leaseId: Id,
  expiresAt: NonNegativeInt,
});
export type SoftFileLock = typeof SoftFileLock.Type;

const outcome = Schema.Literals([
  "Needs Review",
  "Completed",
  "Failed",
  "Waiting",
  "Cancelled",
  "Needs Intervention",
]);
export const TaskAttempt = Schema.Struct({
  ...attemptRef,
  ownerDeviceId: Schema.optionalKey(DeviceId),
  recoveryProof: Schema.optionalKey(recoveryProof),
  startedAt: NonNegativeInt,
  endedAt: Schema.NullOr(NonNegativeInt),
  outcome: Schema.NullOr(outcome),
  reason: Schema.NullOr(Id),
  checkpoint: Schema.NullOr(CheckpointRef),
});
export type TaskAttempt = typeof TaskAttempt.Type;

export const TaskContract = Schema.Struct({
  objective: Id,
  writeScope: Schema.Array(target),
  permissionRefs: refs,
  constraints: refs,
  acceptanceCriteria: refs,
  expectedOutputs: refs,
  stopConditions: refs,
  interventionConditions: refs,
});
export type TaskContract = typeof TaskContract.Type;

const decision = {
  decisionId: Id,
  summary: Id,
  rationale: Id,
  sourceRefs: Schema.NonEmptyArray(Id),
  rejectedAlternatives: refs,
  constraints: refs,
  supersedes: Schema.NullOr(Id),
};
export const DecisionLog = Schema.Array(
  Schema.Struct({
    ...decision,
    ...revision,
    approvedBy: Id,
    approvedAt: NonNegativeInt,
  }),
);
export type DecisionLog = typeof DecisionLog.Type;

const evidence = {
  evidenceId: Id,
  kind: Schema.Literals(["test", "diff", "checkpoint", "image", "report", "commit"]),
  refId: Id,
  commit: Schema.NullOr(Id),
  environmentId: EnvironmentId,
  result: Schema.Literals(["verified", "failed"]),
  criteria: refs,
};
export const EvidenceRecord = Schema.Struct({
  ...evidence,
  ...revision,
  taskId: Id,
  attemptId: Id,
  agentId: Id,
  recordedAt: NonNegativeInt,
});
export type EvidenceRecord = typeof EvidenceRecord.Type;

export const CanvasVaultRef = Schema.Struct({
  fileRefId: Schema.optionalKey(Id),
  refId: Id,
  providerId: Id,
  sourceId: Id,
  versionHash: Id,
  kind: Schema.Literals(["note", "markdown", "folder", "reference", "blueprint"]),
});
export type CanvasVaultRef = typeof CanvasVaultRef.Type;
export const CanvasNoteWrite = Schema.Struct({
  ...revision,
  projectId,
  ref: CanvasVaultRef,
  content: Schema.String,
  approvalId: ApprovalRequestId,
});
export type CanvasNoteWrite = typeof CanvasNoteWrite.Type;

interface VaultReader {
  readonly resolveRef: (sourceId: string) => Promise<CanvasVaultRef | null>;
  readonly readContent: (ref: CanvasVaultRef) => Promise<string>;
  readonly getVersionHash: (ref: CanvasVaultRef) => Promise<string>;
  readonly searchRefs: (query: string) => Promise<readonly CanvasVaultRef[]>;
}
export type VaultProvider = VaultReader &
  (
    | { readonly mode?: "read"; readonly saveNote?: never }
    | {
        readonly mode: "approval-required";
        readonly saveNote: (input: CanvasNoteWrite) => Promise<CanvasVaultRef>;
      }
  );

const task = {
  contract: Schema.optionalKey(TaskContract),
  taskId: Id,
  title: Id,
  assigneeId: Schema.NullOr(Id),
  dependencies: refs,
  state: Schema.Literals([
    "Created",
    "Ready",
    "Draft",
    "Assigned",
    "Queued",
    "Waiting for Dependency",
    "Deferred",
    "Needs Review",
    "Needs Fix",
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
  pendingRecovery: Schema.optionalKey(Schema.Boolean),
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

const delivery = [
  "Sent",
  "Delivered",
  "Read",
  "ContextAvailable",
  "Processed",
  "NeedsReply",
  "Failed",
] as const;
const message = {
  messageId: Id,
  taskId: Id,
  senderId: Id,
  recipientId: Id,
  type: Schema.Literals([
    "help",
    "question",
    "delegation",
    "issue",
    "decision",
    "mention",
    "report",
    "image",
    "file",
    "note",
    "warning",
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
  deliveryState: Schema.Literals(["Recorded", ...delivery]),
});
export type CanvasMessage = typeof CanvasMessage.Type;

const caption = Schema.Struct({
  title: Schema.optionalKey(Id),
  refId: Id,
  content: Schema.String.check(Schema.isMaxLength(100000)),
});
export const CanvasDrawing = Schema.Struct({
  type: Schema.Literal("drawing"),
  nodes: Schema.Array(CanvasNode),
  edges: Schema.Array(CanvasEdge),
  texts: Schema.Array(caption),
});
export type CanvasDrawing = typeof CanvasDrawing.Type;

const asset = Schema.Struct({ refId: Id, attachment: ChatAttachment, digest: Id, receipt: Id });
const upload = Schema.Struct({
  type: Schema.Literal("upload"),
  refId: Id,
  attachment: ChatAttachment,
});
export const CanvasSnapshot = Schema.Struct({
  document: Schema.optionalKey(Schema.String),
  schemaVersion: Schema.Literal(2),
  files: Schema.optionalKey(Schema.Array(asset)),
  texts: Schema.optionalKey(Schema.Array(caption)),
  decisions: DecisionLog,
  evidence: Schema.Array(EvidenceRecord),
  vaultRefs: Schema.Array(CanvasVaultRef),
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
  Schema.Struct({ type: Schema.Literal("engine"), deviceId: Schema.optionalKey(DeviceId) }),
  // A member moving its own task. `decide` accepts nothing else from it.
  Schema.Struct({ type: Schema.Literal("agent"), agentId: Id }),
]);
const owned = { taskId: Id, leaseId: Id };
const metadata = Schema.Struct({
  type: Schema.Literal("metadata"),
  goal: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(600))),
  title: Id,
  pinned: Schema.Boolean,
});
const register = Schema.Struct({
  type: Schema.Literal("register"),
  lead: Schema.optionalKey(Schema.Boolean),
  agentId: Id,
  name: Id,
  role: Id,
  threadId: ThreadId,
  environmentId: EnvironmentId,
  ...provider,
});
const briefAccess = Schema.Struct({
  type: Schema.Literal("briefAccess"),
  agentId: Id,
  enabled: Schema.Boolean,
});
const appoint = Schema.Struct({ type: Schema.Literal("appoint"), agentId: Id });
const rename = Schema.Struct({ type: Schema.Literal("rename"), agentId: Id, name: Id });
const vault = Schema.Struct({ type: Schema.Literal("vaultRef"), value: CanvasVaultRef });
const repositories = Schema.Struct({
  type: Schema.Literal("repositories"),
  value: Schema.Array(repository),
});
const documentEdit = Schema.Struct({
  type: Schema.Literal("document"),
  text: Schema.String.check(Schema.isMaxLength(500000)),
});
/** Names a new board carries until someone names it. A lead may name only such a board. */
export const UNNAMED_BOARDS: ReadonlyArray<string> = ["كانفاس بلا عنوان", "Untitled canvas"];

/** One step of a task that an agent does in its own chat, and the user's or lead's answer to it. */
export const CanvasWork = Schema.Struct({
  taskId: Id,
  step: Schema.Literals(["start", "note", "block", "finish", "approve", "fix", "reset"]),
  note: Schema.optionalKey(Id.check(Schema.isMaxLength(600))),
  files: Schema.optionalKey(
    Schema.Array(Id.check(Schema.isMaxLength(300))).check(Schema.isMaxLength(24)),
  ),
});
export type CanvasWork = typeof CanvasWork.Type;
const work = Schema.Struct({ type: Schema.Literal("work"), ...CanvasWork.fields });

export const CanvasPlan = Schema.Struct({
  // Without a version the edits apply to the board as it is when they arrive.
  version: Schema.optionalKey(NonNegativeInt),
  idempotencyKey: Id,
  edits: Schema.Array(
    Schema.Union([
      Schema.Struct({ op: Schema.Literal("move"), nodeId: Id, ...position }),
      Schema.Struct({
        op: Schema.Literal("board"),
        title: Schema.optionalKey(Id.check(Schema.isMaxLength(120))),
        goal: Schema.optionalKey(Id.check(Schema.isMaxLength(600))),
      }),
      Schema.Struct({
        op: Schema.Literals(["task", "note"]),
        nodeId: Id,
        x: Schema.optionalKey(Schema.Finite),
        y: Schema.optionalKey(Schema.Finite),
        owner: Schema.optionalKey(Id),
        text: Id.check(Schema.isMaxLength(12000)),
      }),
      Schema.Struct({
        op: Schema.Literal("connect"),
        source: Id,
        target: Id,
        relation: Schema.Literals([
          "ownership",
          "dependency",
          "communication",
          "delegation",
          "knowledge_ref",
        ]),
      }),
    ]),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(64)),
});
export type CanvasPlan = typeof CanvasPlan.Type;
const change = Schema.Union([
  Schema.Struct({ type: Schema.Literal("plan"), edits: CanvasPlan.fields.edits }),
  work,
  Schema.Struct({
    type: Schema.Literal("passage"),
    before: Id.check(Schema.isMaxLength(3200)),
    after: Schema.String.check(Schema.isMaxLength(3200)),
  }),
  documentEdit,
  repositories,
  Schema.Struct({ type: Schema.Literal("asset"), value: asset }),
  register,
  Schema.Struct({
    type: Schema.Literal("delegateAgent"),
    binding: register.mapFields(({ type: _type, lead: _lead, ...fields }) => fields),
    delegation: delegatedLineage,
  }),
  appoint,
  briefAccess,
  rename,
  metadata,
  CanvasDrawing,
  Schema.Struct({
    type: Schema.Literal("activity"),
    ...owned,
    state: Schema.Literals(activeAgentStates),
  }),
  Schema.Struct({ type: Schema.Literal("approveReview"), taskId: Id }),
  Schema.Struct({
    type: Schema.Literal("confirmStopped"),
    taskId: Id,
    attemptId: Id,
    proof: recoveryProof,
  }),
  Schema.Struct({ type: Schema.Literal("decision"), value: Schema.Struct(decision) }),
  Schema.Struct({ type: Schema.Literal("evidence"), ...owned, value: Schema.Struct(evidence) }),
  vault,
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
    confirmed: Schema.Array(Schema.Struct({ ...attemptRef, ownerDeviceId: DeviceId })),
  }),
  Schema.Struct({ type: Schema.Literal("message"), leaseId: Id, value: Schema.Struct(message) }),
  Schema.Struct({
    type: Schema.Literal("delivery"),
    messageId: Id,
    state: Schema.Literals(delivery),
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

// Expose only user actions. Engine commands and the identity of the writer stay server-side.
const location = { projectId, deviceId: Id };
export const CanvasActivity = Schema.Literals([
  "reading",
  "searching",
  "thinking",
  "writing",
  "editing",
  "testing",
  "running",
  "delegating",
  "waiting",
  "planning",
  "summarizing",
  "handoff",
]);
export type CanvasActivity = typeof CanvasActivity.Type;
export const CanvasSignal = Schema.Struct({
  messageId: Id,
  senderId: Id,
  recipientId: Id,
  body: Schema.String,
  source: Schema.Literals(["thread", "canvas"]),
});
export type CanvasSignal = typeof CanvasSignal.Type;
export const CanvasRequest = Schema.Union([
  Schema.Struct({ ...location, type: Schema.Literal("live") }),
  Schema.Struct({ type: Schema.Literal("list"), library: Schema.optionalKey(Schema.Boolean) }),
  // The map of the vault: what refers to what.
  Schema.Struct({ type: Schema.Literal("links") }),
  Schema.Struct({ ...location, type: Schema.Literal("open") }),
  Schema.Struct({
    ...location,
    ...revision,
    type: Schema.Literal("create"),
    title: Id,
    ...pageInfo,
  }),
  Schema.Struct({
    ...location,
    ...revision,
    type: Schema.Literal("edit"),
    change: Schema.Union([
      metadata,
      CanvasDrawing,
      register,
      appoint,
      briefAccess,
      rename,
      vault,
      upload,
      repositories,
      documentEdit,
      work,
      // The whole board leaves the list, or comes back from the deleted ones.
      Schema.Struct({ type: Schema.Literal("shelve"), deleted: Schema.Boolean }),
    ]),
  }),
  Schema.Struct({
    ...location,
    ...revision,
    type: Schema.Literal("view"),
    camera: CanvasViewState.fields.camera,
    selectedNodeIds: refs,
  }),
]);
export type CanvasRequest = typeof CanvasRequest.Type;
export const CanvasSummary = Schema.Struct({
  attachments: Schema.optionalKey(Schema.Array(Schema.Struct({ refId: Id, name: Schema.String }))),
  pageKind: Schema.NullOr(pageKind),
  parentPageId: Schema.NullOr(projectId),
  projectId,
  title: Id,
  pinned: Schema.Boolean,
  state: CanvasProject.fields.state,
  version: NonNegativeInt,
  count: NonNegativeInt,
  updated: NonNegativeInt,
});
export type CanvasSummary = typeof CanvasSummary.Type;
export const CanvasResult = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("live"),
    version: Schema.optionalKey(NonNegativeInt),
    activity: Schema.Array(Schema.Struct({ agentId: Id, runId: Id, kind: CanvasActivity })),
    signals: Schema.Array(CanvasSignal),
    // The start of each member's latest reply, so the board shows what they say.
    said: Schema.optionalKey(
      Schema.Array(
        Schema.Struct({
          agentId: Id,
          messageId: Id,
          text: Schema.String,
          asks: Schema.optionalKey(Schema.Boolean),
        }),
      ),
    ),
    delegated: Schema.optionalKey(
      Schema.Array(
        Schema.Struct({
          agentId: Id,
          status: Schema.Literals([
            "idle",
            "pending",
            "running",
            "waiting",
            "completed",
            "failed",
            "cancelled",
            "interrupted",
          ]),
          result: Schema.NullOr(Schema.String),
        }),
      ),
    ),
  }),
  Schema.Struct({ type: Schema.Literal("list"), projects: Schema.Array(CanvasSummary) }),
  Schema.Struct({
    type: Schema.Literal("links"),
    marks: Schema.Array(
      Schema.Struct({
        id: Id,
        kind: Schema.Literals(["note", "blueprint", "board", "memory"]),
        title: Schema.String,
      }),
    ),
    links: Schema.Array(Schema.Struct({ from: Id, to: Id })),
  }),
  Schema.Struct({
    type: Schema.Literal("open"),
    workspace: CanvasRestore,
    view: Schema.NullOr(CanvasViewState),
  }),
  Schema.Struct({ type: Schema.Literal("view"), version: NonNegativeInt }),
]);
export type CanvasResult = typeof CanvasResult.Type;
export class CanvasRequestError extends Schema.TaggedError<CanvasRequestError>()(
  "CanvasRequestError",
  { reason: Id },
) {}

// Collapse multiple cards pointing at one record before combining both sources of dependencies.
export function hasExecutionCycle(
  state: Pick<CanvasSnapshot, "tasks" | "nodes" | "edges">,
): boolean {
  const vertices = new Map(state.nodes.map((n) => [n.nodeId, JSON.stringify([n.type, n.refId])]));
  const graph = new Map<string, string[]>();
  function add(source: string, target: string) {
    const outgoing = graph.get(source) ?? [];
    outgoing.push(target);
    graph.set(source, outgoing);
  }
  for (const t of state.tasks) {
    for (const id of t.dependencies)
      add(JSON.stringify(["task", t.taskId]), JSON.stringify(["task", id]));
  }
  for (const edge of state.edges) {
    if (edge.type !== "dependency" && edge.type !== "delegation") continue;
    const from = vertices.get(edge.source),
      to = vertices.get(edge.target);
    if (from && to) add(from, to);
  }
  const visiting = new Set<string>(),
    done = new Set<string>();
  function visit(id: string): boolean {
    if (visiting.has(id)) return true;
    if (done.has(id)) return false;
    visiting.add(id);
    if (graph.get(id)?.some(visit)) return true;
    visiting.delete(id);
    done.add(id);
    return false;
  }
  return [...graph.keys()].some(visit);
}
