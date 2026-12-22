// A task moving on the board while an agent works in its own chat: taken, noted, blocked, handed over,
// approved. This is what the member says about its work, not an engine-run attempt, so it holds no lease.
import {
  canonicalJsonDigest,
  type AgentRecord,
  type CanvasSnapshot,
  type CanvasWork,
  type TaskRecord,
} from "@t3tools/contracts";
import { normalizeTarget, overlaps } from "./invariants.ts";

/** Long enough for one big turn without a note, short enough that a member that vanished frees its files. */
const FILES_HELD_MS = 2 * 60 * 60 * 1000;
const WORKSPACE = "workspace";
const startable: ReadonlyArray<TaskRecord["state"]> = [
  "Draft",
  "Created",
  "Ready",
  "Assigned",
  "Queued",
  "Waiting",
  "Waiting for Dependency",
  "Deferred",
  "Needs Fix",
  "Failed",
  "Needs Intervention",
  "Running",
];
export type Worker = { readonly user: true } | { readonly user: false; readonly agentId: string };

export const closed = (task: Pick<TaskRecord, "state">) =>
  task.state === "Completed" || task.state === "Cancelled";

const quote = (text: string) => JSON.stringify(text.slice(0, 90));

/** Titles of what this task still waits for, from both the task record and the lines drawn on the board. */
export function waitingFor(state: CanvasSnapshot, task: TaskRecord): ReadonlyArray<TaskRecord> {
  const ids = new Set(task.dependencies);
  const refs = new Map(state.nodes.filter((n) => n.type === "task").map((n) => [n.nodeId, n.refId]));
  for (const e of state.edges) {
    if (e.type !== "dependency" || refs.get(e.source) !== task.taskId) continue;
    const needed = refs.get(e.target);
    if (needed) ids.add(needed);
  }
  return state.tasks.filter((t) => ids.has(t.taskId) && t.state !== "Completed");
}

function paths(files: ReadonlyArray<string> | undefined) {
  const found = new Set<string>();
  for (const file of files ?? []) {
    const path = normalizeTarget(file.trim());
    if (path) found.add(path);
  }
  return [...found];
}

/** Who already said they are changing one of these files. */
function holder(state: CanvasSnapshot, task: TaskRecord, files: ReadonlyArray<string>, now: number) {
  for (const other of state.tasks) {
    if (other.taskId === task.taskId || other.state !== "Running") continue;
    for (const lock of other.softFileLocks) {
      if (lock.expiresAt <= now) continue;
      const path = files.find((file) =>
        overlaps(lock, { ...lock, repoId: WORKSPACE, path: file }),
      );
      if (path) return { path, task: other };
    }
  }
  return undefined;
}

export const reviewer = (state: CanvasSnapshot, task: TaskRecord): AgentRecord | undefined =>
  state.agents.find(
    (a) =>
      a.agentId === state.project.coordinatorId &&
      a.agentId !== task.assigneeId &&
      a.state !== "Archived",
  );

/** A plain reason the step cannot happen now, written for the one who asked. Null when it can. */
export function refuseWork(
  state: CanvasSnapshot,
  work: CanvasWork,
  who: Worker,
  now: number,
): string | null {
  const task = state.tasks.find((t) => t.taskId === work.taskId);
  if (!task) return "There is no task with this taskId on this board. Use a taskId from the brief.";
  if (task.lease || task.pendingRecovery) return "This task is held by another run.";
  if (state.project.pageKind || !["Created", "Active", "Waiting"].includes(state.project.state))
    return "This board is paused or closed. Only the user can reopen it.";
  const lead = !who.user && state.project.coordinatorId === who.agentId;
  const mine = !who.user && task.assigneeId === who.agentId;
  const owner = state.agents.find((a) => a.agentId === task.assigneeId);
  switch (work.step) {
    case "start": {
      if (who.user) return "Only a member of the board starts a task.";
      if (!mine && task.assigneeId !== null)
        return "This task belongs to " + quote(owner?.name ?? "someone else") + ".";
      if (task.state === "Needs Review") return "This task is already handed over for review.";
      if (closed(task) || !startable.includes(task.state)) return "This task is closed.";
      const waiting = waitingFor(state, task);
      if (waiting.length)
        return "It waits for " + waiting.map((t) => quote(t.title)).join(", ") + ".";
      const held = holder(state, task, paths(work.files), now);
      if (held) {
        const by = state.agents.find((a) => a.agentId === held.task.assigneeId);
        return (
          held.path +
          " is being changed by " +
          quote(by?.name ?? "a teammate") +
          " in " +
          quote(held.task.title) +
          ". Take other files, or agree with them first."
        );
      }
      return null;
    }
    case "note":
    case "block":
    case "finish": {
      if (!mine) return "Only the owner of this task reports on it.";
      if (!["Running", "Waiting", "Needs Fix"].includes(task.state))
        return "Start this task first. It is now: " + task.state + ".";
      if (!work.note)
        return work.step === "finish"
          ? "Say in note what you did and how you checked it."
          : "Write the note.";
      if (work.step === "note") {
        const held = holder(state, task, paths(work.files), now);
        if (held) return held.path + " is being changed in " + quote(held.task.title) + ".";
      }
      return null;
    }
    case "approve":
    case "fix": {
      if (!who.user && (!lead || mine)) return "Only the user or the lead reviews a task.";
      if (task.state !== "Needs Review" && !(who.user && work.step === "fix" && closed(task)))
        return "This task is not waiting for review. It is now: " + task.state + ".";
      if (work.step === "fix" && !work.note) return "Say in note what must be fixed.";
      return null;
    }
    case "reset":
      if (!who.user && !lead) return "Only the user or the lead returns a task to draft.";
      return !who.user && closed(task) ? "This task is closed. Only the user reopens it." : null;
  }
}

/** Applies a step that `refuseWork` accepted. */
export function applyWork(
  state: CanvasSnapshot,
  work: CanvasWork,
  who: Worker,
  now: number,
  changed: string[],
): CanvasSnapshot {
  const task = state.tasks.find((t) => t.taskId === work.taskId)!;
  const note = work.note ?? null;
  const files = paths(work.files);
  const expiresAt = now + FILES_HELD_MS;
  const held = files.length ? files : task.softFileLocks.map((lock) => lock.path);
  const softFileLocks = held.map((path) => ({
    repoId: WORKSPACE,
    path,
    leaseId: "work:" + task.taskId,
    expiresAt,
  }));
  const open = { ...task, softFileLocks: [] };
  changed.push(task.taskId);
  let next: TaskRecord;
  let edges = state.edges;
  let project = state.project;
  switch (work.step) {
    case "start": {
      const agentId = who.user ? task.assigneeId : who.agentId;
      next = { ...task, assigneeId: agentId, state: "Running", reason: note, softFileLocks };
      if (project.state !== "Active") project = { ...project, state: "Active" };
      const card = state.nodes.find((n) => n.type === "task" && n.refId === task.taskId);
      const mine = state.nodes.find((n) => n.type === "agent" && n.refId === agentId);
      // The line on the board and the owner on the record are one fact.
      if (
        card &&
        mine &&
        !edges.some((e) => e.type === "ownership" && e.source === card.nodeId)
      ) {
        const edgeId = canonicalJsonDigest([
          project.projectId,
          card.nodeId,
          mine.nodeId,
          "ownership",
        ]);
        const stamp = { createdAt: now, updatedAt: now, permissionRefs: [], archived: false };
        edges = [
          ...edges,
          {
            edgeId,
            source: card.nodeId,
            target: mine.nodeId,
            type: "ownership",
            history: { ...stamp, ownerId: "agent:" + agentId },
          },
        ];
        changed.push(edgeId);
      }
      break;
    }
    case "note":
      next = { ...task, state: "Running", reason: note, softFileLocks };
      break;
    case "block":
      next = { ...open, state: "Waiting", reason: note };
      break;
    case "finish":
      next = { ...open, state: reviewer(state, task) ? "Needs Review" : "Completed", reason: note };
      break;
    case "approve":
      next = { ...open, state: "Completed", reason: note ?? task.reason };
      break;
    case "fix":
      next = { ...open, state: "Needs Fix", reason: note };
      break;
    case "reset":
      next = { ...open, state: "Draft", reason: null };
      break;
  }
  return {
    ...state,
    project,
    edges,
    tasks: state.tasks.map((t) => (t.taskId === task.taskId ? next : t)),
  };
}
