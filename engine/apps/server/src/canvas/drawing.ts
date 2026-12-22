import type { CanvasDrawing, CanvasSnapshot, TaskRecord } from "@t3tools/contracts";
import { CanvasConflict } from "./invariants.ts";
import { closed } from "./work.ts";

const invalid = new CanvasConflict({ reason: "reference" });
const blocked = new CanvasConflict({ reason: "transition" });
const duplicate = new CanvasConflict({ reason: "duplicate" });
function draft(taskId: string, title: string, objective: string): TaskRecord {
  return {
    taskId,
    title,
    assigneeId: null,
    state: "Draft",
    reason: null,
    dependencies: [],
    worktree: null,
    acceptanceCriteria: [],
    lease: null,
    attempts: [],
    resumeFrom: null,
    outputRefs: [],
    evidenceRefs: [],
    softFileLocks: [],
    counters: { cycles: 0, messages: 0, repetitions: 0 },
    contract: {
      objective,
      writeScope: [],
      permissionRefs: [],
      constraints: [],
      acceptanceCriteria: [],
      expectedOutputs: [],
      stopConditions: [],
      interventionConditions: [],
    },
  };
}

// One gesture is one revision. Ignore client-supplied audit fields and keep execution data server-owned.
export function applyDrawing(
  state: CanvasSnapshot,
  input: CanvasDrawing,
  ownerId: string,
  now: number,
  changed: string[],
): CanvasSnapshot | CanvasConflict {
  const originals = new Map(state.nodes.map((n) => [n.nodeId, n]));
  const byId = new Map(input.nodes.map((n) => [n.nodeId, n]));
  const refs = new Set(input.nodes.map((n) => n.refId));
  const contents = new Map(input.texts.map((t) => [t.refId, t.content]));
  const previous = new Map(state.texts?.map((t) => [t.refId, t.content]));
  if (
    byId.size !== input.nodes.length ||
    contents.size !== input.texts.length ||
    refs.size !== byId.size
  )
    return duplicate;
  if (input.texts.some((t) => !refs.has(t.refId))) return invalid;
  const stamp = { ownerId, createdAt: now, updatedAt: now, permissionRefs: [], archived: false };
  const nodes = [];
  const tasks = new Map(state.tasks.map((t) => [t.taskId, t]));
  for (const old of state.nodes) {
    if (byId.has(old.nodeId)) continue;
    if (old.type === "task") {
      const t = tasks.get(old.refId);
      // Finished work leaves the board when the user clears it. Its lines go with the card.
      const settled = t !== undefined && closed(t) && !t.attempts.length && !t.lease;
      if (
        !settled &&
        (t?.state !== "Draft" ||
          t.attempts.length ||
          t.pendingRecovery ||
          t.lease ||
          t.assigneeId ||
          t.dependencies.length)
      )
        return blocked;
      tasks.delete(old.refId);
      for (const [id, other] of tasks)
        if (other.dependencies.includes(old.refId))
          tasks.set(id, {
            ...other,
            dependencies: other.dependencies.filter((d) => d !== old.refId),
          });
    }
    if (state.tasks.some((t) => (t.lease || t.pendingRecovery) && t.assigneeId === old.refId))
      return blocked;
    changed.push(old.nodeId);
  }
  for (const n of input.nodes) {
    const old = originals.get(n.nodeId);
    if (old && (old.type !== n.type || old.refId !== n.refId)) return invalid;
    if (n.type === "image" || n.type === "file") {
      if (!state.files?.some((f) => f.refId === n.refId && f.attachment.type === n.type))
        return invalid;
    } else if (!old && !["note", "task", "agent", "vault_ref"].includes(n.type)) return invalid;
    if (n.type === "vault_ref" && !state.vaultRefs.some((r) => r.refId === n.refId)) return invalid;
    const content = contents.get(n.refId);
    const edited =
      previous.get(n.refId) !== content ||
      state.texts?.find((t) => t.refId === n.refId)?.title !==
        input.texts.find((t) => t.refId === n.refId)?.title;
    if (n.type === "task" && (!tasks.has(n.refId) || edited)) {
      const task = tasks.get(n.refId);
      if (task && (task.state !== "Draft" || task.lease || task.pendingRecovery)) return blocked;
      const title = content?.trim().split(/\r?\n/)[0]?.slice(0, 90) || task?.title || "…";
      const base = task ?? draft(n.refId, title, content ?? "");
      tasks.set(n.refId, {
        ...base,
        title,
        ...(base.contract ? { contract: { ...base.contract, objective: content || title } } : {}),
      });
    }
    const modified =
      !old ||
      edited ||
      old.groupId !== n.groupId ||
      old.shape !== n.shape ||
      old.tint !== n.tint ||
      old.x !== n.x ||
      old.y !== n.y ||
      old.width !== n.width ||
      old.height !== n.height;
    if (modified) changed.push(n.nodeId);
    nodes.push(modified ? { ...n, history: { ...(old?.history ?? stamp), updatedAt: now } } : old);
  }
  const relations = new Set<string>();
  const ids = new Set<string>();
  const edges = [];
  const locked = (id: string) => {
    const node = originals.get(id) ?? byId.get(id);
    return state.tasks.some(
      (t) =>
        (t.lease || t.pendingRecovery) &&
        (t.taskId === node?.refId || t.assigneeId === node?.refId),
    );
  };
  for (const edge of input.edges) {
    const { edgeId, source, target, type } = edge;
    if (source === target || !byId.has(source) || !byId.has(target)) return invalid;
    const key = JSON.stringify([source, target, type]);
    if (ids.has(edgeId) || relations.has(key)) return duplicate;
    ids.add(edgeId);
    relations.add(key);
    const prior = state.edges.find((e) => e.edgeId === edgeId);
    if (
      prior &&
      prior.source === source &&
      prior.target === target &&
      prior.type === type &&
      prior.sourcePort === edge.sourcePort &&
      prior.targetPort === edge.targetPort
    ) {
      edges.push(prior);
      continue;
    }
    if (
      locked(source) ||
      locked(target) ||
      (prior && (locked(prior.source) || locked(prior.target)))
    )
      return blocked;
    changed.push(edgeId);
    edges.push({ ...edge, history: { ...(prior?.history ?? stamp), updatedAt: now } });
  }
  for (const e of state.edges)
    if (!ids.has(e.edgeId)) {
      if (locked(e.source) || locked(e.target)) return blocked;
      changed.push(e.edgeId);
    }
  // Ownership drawn from a draft to an agent is an assignment only. Never start a turn.
  for (const n of nodes) {
    if (n.type !== "task") continue;
    const task = tasks.get(n.refId);
    if (!task) return invalid;
    const owners = edges.filter(
      (e) =>
        e.type === "ownership" && e.source === n.nodeId && byId.get(e.target)?.type === "agent",
    );
    if (owners.length > 1) return duplicate;
    const oldOwner = state.edges.find(
      (e) =>
        e.type === "ownership" &&
        e.source === n.nodeId &&
        originals.get(e.target)?.type === "agent",
    );
    const next = owners[0] ? byId.get(owners[0].target)?.refId : null;
    if (!oldOwner && !next) continue;
    if (task.assigneeId === (next ?? null)) continue;
    if (
      task.state !== "Draft" ||
      task.lease ||
      task.pendingRecovery ||
      (!oldOwner && task.assigneeId)
    )
      return blocked;
    tasks.set(n.refId, { ...task, assigneeId: next ?? null });
    changed.push(n.refId);
  }
  return { ...state, nodes, edges, texts: input.texts, tasks: Array.from(tasks.values()) };
}
