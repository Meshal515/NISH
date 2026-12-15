import type { CanvasSnapshot, CanvasProject, TaskRecord, SoftFileLock } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

export class CanvasConflict extends Schema.TaggedError<CanvasConflict>()("CanvasConflict", {
  reason: Schema.Literals([
    "version",
    "key",
    "missing",
    "unauthorized",
    "transition",
    "reference",
    "cycle",
    "lease",
    "lock",
    "duplicate",
    "policy",
  ]),
}) {}

export function newCanvasProject(projectId: string, title: string): CanvasProject {
  return {
    projectId,
    title,
    state: "Created",
    repositories: [],
    coordinatorId: null,
    shared: { goal: "", constraints: [], decisionRefs: [] },
    environment: { status: "Unknown", fingerprint: null, buildCommands: [], validatedAt: null },
    policy: {
      mobileConcurrency: 2,
      desktopConcurrency: "adaptive",
      handoff: "on-approval",
      subagents: "approval-required",
      breaker: { cycles: 64, messages: 32, repetitions: 3 },
    },
  };
}

export function integrationBranch(project: CanvasProject, repoId: string) {
  if (!project.repositories.some((r) => r.repoId === repoId && r.access === "Write")) return null;
  return { repoId, branch: "canvas/" + project.projectId + "/integration" };
}

// Collapse multiple cards pointing at one record before combining both sources of dependencies.
export function hasExecutionCycle(state: CanvasSnapshot): boolean {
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

export function liveLease(task: TaskRecord, now: number) {
  return task.state === "Running" && task.lease && task.lease.expiresAt > now ? task.lease : null;
}

export function normalizeTarget(path: string) {
  const parts = path.replaceAll("\\", "/").split("/");
  if (!parts[0] || /^[A-Za-z]:/.test(path) || parts.includes("..") || path.includes("\0"))
    return null;
  return parts.filter((p) => p && p !== ".").join("/") || ".";
}

export function overlaps(a: SoftFileLock, b: SoftFileLock) {
  return (
    a.repoId === b.repoId &&
    (a.path === "." ||
      b.path === "." ||
      a.path === b.path ||
      a.path.startsWith(b.path + "/") ||
      b.path.startsWith(a.path + "/"))
  );
}

export function validate(state: CanvasSnapshot, now: number) {
  const { project, agents, tasks, nodes, edges } = state;
  const agentIds = new Set(agents.map((a) => a.agentId));
  const taskIds = new Set(tasks.map((t) => t.taskId));
  const nodeIds = new Set(nodes.map((n) => n.nodeId));
  if (
    new Set(project.repositories.map((r) => r.repoId)).size !== project.repositories.length ||
    new Set(project.repositories.map((r) => JSON.stringify([r.environmentId, r.projectId])))
      .size !== project.repositories.length ||
    new Set(agents.map((a) => JSON.stringify([a.environmentId, a.threadId]))).size !== agents.length
  )
    return new CanvasConflict({ reason: "duplicate" });
  if (
    project.coordinatorId !== null &&
    !agents.some(
      (a) => a.agentId === project.coordinatorId && a.canCoordinate && a.state !== "Archived",
    )
  )
    return new CanvasConflict({ reason: "unauthorized" });
  if (
    project.environment.status === "Ready" &&
    (!project.environment.fingerprint || project.environment.validatedAt === null)
  )
    return new CanvasConflict({ reason: "policy" });
  if (
    nodes.some(
      (n) =>
        (n.type === "agent" && !agentIds.has(n.refId)) ||
        (n.type === "task" && !taskIds.has(n.refId)),
    ) ||
    edges.some((e) => !nodeIds.has(e.source) || !nodeIds.has(e.target)) ||
    tasks.some(
      (t) =>
        (t.assigneeId !== null && !agentIds.has(t.assigneeId)) ||
        t.dependencies.some((d) => !taskIds.has(d)),
    )
  )
    return new CanvasConflict({ reason: "reference" });
  if (hasExecutionCycle(state)) return new CanvasConflict({ reason: "cycle" });
  const taskByNode = new Map(
    nodes.filter((n) => n.type === "task").map((n) => [n.nodeId, n.refId]),
  );
  const completed = new Set(tasks.filter((t) => t.state === "Completed").map((t) => t.taskId));
  const running = new Set(tasks.filter((t) => t.state === "Running").map((t) => t.taskId));
  for (const edge of edges) {
    if (edge.type !== "dependency") continue;
    const from = taskByNode.get(edge.source);
    const required = taskByNode.get(edge.target);
    if (from && required && running.has(from) && !completed.has(required))
      return new CanvasConflict({ reason: "transition" });
  }
  const active: SoftFileLock[] = [];
  for (const task of tasks) {
    if (
      task.state === "Running" &&
      (project.state !== "Active" || task.dependencies.some((id) => !completed.has(id)))
    )
      return new CanvasConflict({ reason: "transition" });
    if (task.worktree && !integrationBranch(project, task.worktree.repoId))
      return new CanvasConflict({ reason: "policy" });
    const lease = liveLease(task, now);
    if (!lease) continue;
    for (const lock of task.softFileLocks) {
      if (
        lock.leaseId !== lease.leaseId ||
        lock.expiresAt !== lease.expiresAt ||
        !integrationBranch(project, lock.repoId) ||
        active.some((other) => overlaps(lock, other))
      )
        return new CanvasConflict({ reason: "lock" });
    }
    active.push(...task.softFileLocks);
  }
  return undefined;
}
