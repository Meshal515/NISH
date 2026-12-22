import type {
  AgentRecord,
  CanvasCommand,
  CanvasMessage,
  CanvasNode,
  CanvasSnapshot,
  ProjectEvent,
  TaskRecord,
} from "@t3tools/contracts";
import { canonicalJsonDigest, UNNAMED_BOARDS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { applyDrawing } from "./drawing.ts";
import { applyWork, refuseWork } from "./work.ts";
import {
  CanvasConflict,
  delegatedEdgeId,
  liveLease,
  normalizeTarget,
  validate,
} from "./invariants.ts";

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
  const next: AgentRecord["state"] = outcome === "Needs Review" ? "Ready" : outcome;
  return {
    ...state,
    tasks: put(state.tasks, settled, "taskId"),
    agents: state.agents.map((a) => (a.agentId === task.assigneeId ? { ...a, state: next } : a)),
  };
}

/** An agent's card, by the name a model has at hand: its card, its id, its chat or its exact name. */
function agentCard(cards: readonly CanvasNode[], agents: readonly AgentRecord[], ref: string) {
  const live = agents.filter((a) => a.state !== "Archived");
  const named = live.filter((a) => a.name === ref);
  const agent =
    live.find((a) => a.agentId === ref || a.threadId === ref) ??
    (named.length === 1 ? named[0] : undefined);
  return cards.find((c) => c.type === "agent" && (c.nodeId === ref || c.refId === agent?.agentId));
}

/** The first free place under the owner's card, or under everything when there is no owner. */
function freeSpot(cards: readonly CanvasNode[], owner?: CanvasNode) {
  const gap = 40;
  const x = owner?.x ?? Math.min(0, ...cards.map((c) => c.x));
  let y = owner ? owner.y + owner.height + gap : cards.length ? -Infinity : 0;
  if (!owner) for (const c of cards) y = Math.max(y, c.y + c.height + gap);
  for (const c of cards.toSorted((a, b) => a.y - b.y))
    if (
      c.x < x + 244 + gap &&
      x < c.x + c.width + gap &&
      c.y < y + 156 + gap &&
      y < c.y + c.height + gap
    )
      y = c.y + c.height + gap;
  return { x, y };
}

const userProject = [
  "Planning:Paused",
  "Starting:Paused",
  "Recovering:Paused",
  "Paused:Recovering",
  "Recovering:Active",
  "Active:Recovering",
  "Active:Paused",
  "Waiting:Paused",
  "Paused:Active",
  "Completed:Active",
  "Archived:Paused",
  "Archived:Active",
];
const managerProject = [
  "Created:Planning",
  "Planning:Starting",
  "Planning:Active",
  "Created:Starting",
  "Starting:Active",
  "Starting:Waiting",
  "Created:Active",
  "Active:Waiting",
  "Waiting:Active",
  "Active:Completed",
  "Waiting:Completed",
];
const managerAgent = [
  "Ready:Queued",
  "Queued:Ready",
  "Queued:Starting",
  "Starting:Ready",
  "Starting:Failed",
  "Completed:Ready",
  "Cancelled:Ready",
  "Created:Ready",
  "Sleeping:Ready",
  "Ready:Sleeping",
  "Waiting:Ready",
  "Failed:Ready",
];
const managerTask = [
  "Draft:Ready",
  "Draft:Cancelled",
  "Ready:Assigned",
  "Assigned:Ready",
  "Assigned:Queued",
  "Ready:Queued",
  "Queued:Ready",
  "Ready:Waiting for Dependency",
  "Waiting for Dependency:Ready",
  "Waiting for Dependency:Cancelled",
  "Ready:Deferred",
  "Deferred:Ready",
  "Deferred:Cancelled",
  "Assigned:Cancelled",
  "Queued:Cancelled",
  "Needs Review:Needs Fix",
  "Needs Review:Cancelled",
  "Needs Fix:Ready",
  "Needs Fix:Cancelled",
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
  if (engine && !actor.deviceId) return yield* denied;
  // A member moves its own work and nothing else.
  if (
    actor.type === "agent" &&
    (change.type !== "work" ||
      !current?.agents.some((a) => a.agentId === actor.agentId && a.state !== "Archived"))
  )
    return yield* denied;
  if (actor.type === "coordinator" && current?.project.coordinatorId !== actor.agentId)
    return yield* denied;
  if (!current && (change.type !== "project" || !user || change.value.state !== "Created"))
    return yield* new CanvasConflict({ reason: "missing" });
  let state: CanvasSnapshot;
  if (current) state = { ...current, version };
  else if (change.type === "project")
    state = {
      schemaVersion: 2,
      decisions: [],
      evidence: [],
      vaultRefs: [],
      version,
      project: change.value,
      agents: [],
      tasks: [],
      nodes: [],
      edges: [],
    };
  else return yield* illegal;
  const { project, agents, tasks, nodes, edges } = state;
  if ((project.state === "Archived" || project.state === "Completed") && change.type !== "project")
    return yield* illegal;
  if (
    project.pageKind &&
    (!user ||
      ![
        "project",
        "metadata",
        "asset",
        ...(project.pageKind === "note"
          ? ["document", "passage"]
          : project.pageKind === "blueprint"
            ? ["drawing", "vaultRef", "passage"]
            : []),
      ].includes(change.type) ||
      (project.pageKind === "vault" && project.parentPageId !== undefined) ||
      (change.type === "drawing" &&
        (change.nodes.some((n) => !["note", "image", "file", "vault_ref"].includes(n.type)) ||
          change.edges.some(
            (e) => !["knowledge_ref", "shared_resource", "result"].includes(e.type),
          ))))
  )
    return yield* illegal;
  let message: CanvasMessage | null = null;
  let type: ProjectEvent["type"] = change.type;
  const affectedIds: string[] = [];
  switch (change.type) {
    case "passage": {
      if (!user || !project.pageKind) return yield* denied;
      const { before, after } = change;
      const replace = (text: string) => text.replace(before, () => after);
      if (project.pageKind === "note") {
        const text = state.document ?? "";
        if (!text.includes(before) || text.indexOf(before) !== text.lastIndexOf(before))
          return yield* denied;
        const next = replace(text);
        // A text grant cannot introduce references to previously removed files.
        const refs = (source: string) => source.match(/\]\(nish-attachment:[^)]+\)/g) ?? [];
        if (
          next.length > 500000 ||
          canonicalJsonDigest(refs(text)) !== canonicalJsonDigest(refs(next))
        )
          return yield* denied;
        state = { ...state, document: next };
        affectedIds.push(projectId);
      } else {
        const texts = state.texts ?? [];
        const matches = texts.filter((t) => t.content.includes(before));
        const t = matches[0];
        if (
          !t ||
          matches.length !== 1 ||
          t.content.indexOf(before) !== t.content.lastIndexOf(before)
        )
          return yield* denied;
        const content = replace(t.content);
        if (content.length > 100000) return yield* denied;
        const update = applyDrawing(
          state,
          {
            type: "drawing",
            nodes: state.nodes,
            edges: state.edges,
            texts: texts.map((row) => (row === t ? { ...row, content } : row)),
          },
          actor.userId,
          now,
          affectedIds,
        );
        if ("_tag" in update) return yield* update;
        state = update;
      }
      break;
    }
    case "document": {
      if (!user || project.pageKind !== "note") return yield* denied;
      state = { ...state, document: change.text };
      affectedIds.push(projectId);
      break;
    }
    case "work": {
      if (!user && actor.type !== "agent") return yield* denied;
      const who = user
        ? ({ user: true } as const)
        : ({ user: false, agentId: actor.agentId } as const);
      if (refuseWork(state, change, who, now) !== null) return yield* illegal;
      state = applyWork(state, change, who, now, affectedIds);
      break;
    }
    case "plan": {
      if (actor.type !== "coordinator" || !["Created", "Active", "Waiting"].includes(project.state))
        return yield* denied;
      const owner = "agent:" + actor.agentId;
      const cards = new Map(nodes.map((n) => [n.nodeId, n]));
      const wires = [...edges],
        texts = [...(state.texts ?? [])];
      const fresh = new Set<string>();
      let named = project;
      for (const edit of change.edits) {
        if (edit.op === "connect") continue;
        if (edit.op === "board") {
          // A name the user chose stays theirs.
          if (edit.title !== undefined && edit.title !== named.title) {
            if (!UNNAMED_BOARDS.includes(project.title)) return yield* denied;
            named = { ...named, title: edit.title };
          }
          if (edit.goal !== undefined)
            named = { ...named, shared: { ...named.shared, goal: edit.goal } };
          continue;
        }
        const { nodeId } = edit;
        const owner =
          edit.op === "task" && edit.owner !== undefined
            ? agentCard([...cards.values()], agents, edit.owner)
            : undefined;
        if (edit.op !== "move" && edit.owner !== undefined && !owner) return yield* illegal;
        const { x, y } =
          edit.x !== undefined && edit.y !== undefined
            ? { x: edit.x, y: edit.y }
            : freeSpot([...cards.values()], owner);
        if (Math.abs(x) > 1e6 || Math.abs(y) > 1e6) return yield* illegal;
        const prior = cards.get(nodeId);
        if (edit.op === "move") {
          if (!prior) return yield* illegal;
          cards.set(nodeId, { ...prior, x, y });
        } else {
          if (prior || nodeId.length > 120) return yield* illegal;
          const refId = canonicalJsonDigest([projectId, idempotencyKey, nodeId]);
          cards.set(nodeId, { nodeId, refId, x, y, type: edit.op, width: 244, height: 156 });
          texts.push({ refId, content: edit.text });
          fresh.add(nodeId);
          if (owner)
            wires.push({
              edgeId: canonicalJsonDigest([projectId, nodeId, owner.nodeId, "ownership"]),
              source: nodeId,
              target: owner.nodeId,
              type: "ownership",
            });
        }
      }
      for (const edit of change.edits) {
        if (edit.op !== "connect") continue;
        const { source, target, relation: type } = edit;
        const a = cards.get(source),
          b = cards.get(target);
        if (!a || !b) return yield* illegal;
        // Only the user can wire context into an app-owned child; a model plan is not a grant.
        if (
          (type === "delegation" || type === "knowledge_ref") &&
          agents.some((agent) => agent.agentId === b.refId && agent.delegation)
        )
          return yield* denied;
        // Only the person placing an existing private reference can share it.
        if (
          type === "knowledge_ref"
            ? a.type !== "note" ||
              (!fresh.has(source) && a.history?.ownerId !== owner) ||
              b.type !== "agent"
            : type === "ownership"
              ? a.type !== "task" || b.type !== "agent"
              : type === "dependency"
                ? a.type !== "task" || b.type !== "task"
                : a.type !== "agent" || b.type !== "agent"
        )
          return yield* denied;
        wires.push({
          edgeId: canonicalJsonDigest([projectId, source, target, type]),
          source,
          target,
          type,
        });
      }
      const update = applyDrawing(
        state,
        { type: "drawing", nodes: [...cards.values()], edges: wires, texts },
        owner,
        now,
        affectedIds,
      );
      if ("_tag" in update) return yield* update;
      state = { ...update, project: named };
      if (named !== project) affectedIds.push(projectId);
      break;
    }
    case "drawing": {
      if (!user) return yield* denied;
      const update = applyDrawing(state, change, actor.userId, now, affectedIds);
      if ("_tag" in update) return yield* update;
      state = update;
      break;
    }
    case "repositories": {
      if (!user) return yield* denied;
      if (tasks.some((t) => t.lease || t.pendingRecovery)) return yield* illegal;
      for (const link of change.value) {
        const prior = project.repositories.find((r) => r.repoId === link.repoId);
        if (
          prior &&
          (prior.environmentId !== link.environmentId || prior.projectId !== link.projectId)
        )
          return yield* denied;
        if (link.stableBranch === "canvas/" + projectId + "/integration") return yield* illegal;
      }
      state = {
        ...state,
        project: {
          ...project,
          repositories: change.value,
          environment: { status: "Stale", fingerprint: null, validatedAt: null, buildCommands: [] },
        },
      };
      affectedIds.push(projectId, ...change.value.map((r) => r.repoId));
      break;
    }
    case "metadata":
      if (!user) return yield* denied;
      if (change.goal !== undefined && project.pageKind) return yield* denied;
      state = {
        ...state,
        project: {
          ...project,
          title: change.title,
          pinned: change.pinned,
          shared:
            change.goal === undefined ? project.shared : { ...project.shared, goal: change.goal },
        },
      };
      affectedIds.push(projectId);
      break;
    case "decision": {
      if (actor.type !== "user") return yield* denied;
      const d = change.value;
      if (state.decisions.some((row) => row.decisionId === d.decisionId))
        return yield* new CanvasConflict({ reason: "duplicate" });
      const active = project.shared.decisionRefs;
      if (d.supersedes !== null && !active.includes(d.supersedes))
        return yield* new CanvasConflict({ reason: "reference" });
      const shared = {
        ...project.shared,
        decisionRefs: [...active.filter((id) => id !== d.supersedes), d.decisionId],
      };
      state = {
        ...state,
        project: { ...project, shared },
        decisions: [
          ...state.decisions,
          { ...d, version, idempotencyKey, approvedBy: actor.userId, approvedAt: now },
        ],
      };
      affectedIds.push(d.decisionId, ...(d.supersedes ? [d.supersedes] : []));
      break;
    }
    case "vaultRef": {
      if (!user) return yield* denied;
      const ref = change.value;
      const prior = state.vaultRefs.find((r) => r.refId === ref.refId);
      if (
        prior &&
        (prior.providerId !== ref.providerId ||
          prior.sourceId !== ref.sourceId ||
          prior.fileRefId !== ref.fileRefId ||
          prior.kind !== ref.kind)
      )
        return yield* denied;
      state = { ...state, vaultRefs: put(state.vaultRefs, ref, "refId") };
      affectedIds.push(ref.refId);
      break;
    }
    case "project": {
      const p = change.value;
      if (
        engine ||
        p.projectId !== projectId ||
        p.pageKind !== project.pageKind ||
        p.parentPageId !== project.parentPageId ||
        canonicalJsonDigest(p.shared.decisionRefs) !==
          canonicalJsonDigest(current?.project.shared.decisionRefs ?? [])
      )
        return yield* denied;
      if (
        !user &&
        (p.pauseMode !== project.pauseMode ||
          p.coordinatorId !== project.coordinatorId ||
          canonicalJsonDigest([p.policy, p.repositories, p.environment]) !==
            canonicalJsonDigest([project.policy, project.repositories, project.environment]))
      )
        return yield* denied;
      if (
        p.state === "Completed" &&
        tasks.some((t) => t.state !== "Completed" && t.state !== "Cancelled")
      )
        return yield* illegal;
      if (project.state === "Archived" && !user) return yield* denied;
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
    case "asset": {
      const files = state.files ?? [];
      if (!user || files.some((f) => f.refId === change.value.refId)) return yield* denied;
      state = { ...state, files: [...files, change.value] };
      affectedIds.push(change.value.refId);
      break;
    }
    case "delegateAgent": {
      if (!engine) return yield* denied;
      const { binding, delegation } = change;
      const parent = agents.find(
        (a) =>
          a.agentId === delegation.parentAgentId &&
          a.threadId === delegation.parentThreadId &&
          a.environmentId === binding.environmentId &&
          a.state !== "Archived" &&
          a.briefAccess !== false,
      );
      const parentCard =
        parent && nodes.find((n) => n.type === "agent" && n.refId === parent.agentId);
      if (!parent || !parentCard || !["Created", "Active", "Waiting"].includes(project.state))
        return yield* denied;
      if (agents.some((a) => a.agentId === binding.agentId || a.threadId === binding.threadId))
        return yield* illegal;
      const width = 254,
        height = 178,
        gap = 36;
      const x = Math.min(990000, parentCard.x + parentCard.width + gap);
      let y = parentCard.y;
      for (const node of nodes.toSorted((a, b) => a.y - b.y)) {
        if (
          node.x < x + width + gap &&
          x < node.x + node.width + gap &&
          node.y < y + height + gap &&
          y < node.y + node.height + gap
        ) {
          y = node.y + node.height + gap;
        }
      }
      const nodeId = binding.agentId;
      const child: AgentRecord = {
        ...binding,
        delegation,
        canCoordinate: false,
        providerSessionId: null,
        state: "Created",
        visual: { logoKey: binding.driver, colorToken: binding.driver },
        handoff: null,
        sessions: [],
      };
      state = {
        ...state,
        agents: [...agents, child],
        nodes: [...nodes, { nodeId, refId: child.agentId, type: "agent", x, y, width, height }],
        edges: [
          ...edges,
          {
            edgeId: delegatedEdgeId(projectId, parentCard.nodeId, nodeId, delegation.taskId),
            source: parentCard.nodeId,
            target: nodeId,
            type: "delegation",
            sourcePort: "right",
            targetPort: "left",
          },
        ],
      };
      affectedIds.push(child.agentId, parent.agentId);
      break;
    }
    case "register": {
      if (!user || agents.some((a) => a.agentId === change.agentId)) return yield* denied;
      const { type: _, lead = false, ...binding } = change;
      if (lead && (agents.length || project.coordinatorId !== null)) return yield* illegal;
      const agent: AgentRecord = {
        ...binding,
        canCoordinate: lead,
        providerSessionId: null,
        state: "Created",
        visual: { logoKey: change.driver, colorToken: change.driver },
        handoff: null,
        sessions: [],
      };
      state = {
        ...state,
        project: lead ? { ...project, coordinatorId: agent.agentId } : project,
        agents: [...agents, agent],
      };
      affectedIds.push(agent.agentId);
      break;
    }
    case "briefAccess": {
      if (!user || !agents.some((a) => a.agentId === change.agentId && a.state !== "Archived"))
        return yield* denied;
      state = {
        ...state,
        agents: agents.map((a) =>
          a.agentId === change.agentId ? { ...a, briefAccess: change.enabled } : a,
        ),
      };
      affectedIds.push(change.agentId);
      break;
    }
    case "appoint": {
      if (
        !user ||
        !agents.some((a) => a.agentId === change.agentId && !a.delegation && a.state !== "Archived")
      )
        return yield* denied;
      if (project.coordinatorId) affectedIds.push(project.coordinatorId);
      state = {
        ...state,
        project: { ...project, coordinatorId: change.agentId },
        agents: agents.map((a) =>
          a.agentId === change.agentId ? { ...a, canCoordinate: true } : a,
        ),
      };
      affectedIds.push(change.agentId);
      break;
    }
    case "rename": {
      if (!user || !agents.some((a) => a.agentId === change.agentId)) return yield* denied;
      state = {
        ...state,
        agents: agents.map((a) => (a.agentId === change.agentId ? { ...a, name: change.name } : a)),
      };
      affectedIds.push(change.agentId);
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
        old.modelId !== a.modelId ||
        old.accountRef !== a.accountRef ||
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
        if (
          (bindingChanged || old.state !== a.state) &&
          tasks.some((t) => t.assigneeId === a.agentId && (t.lease !== null || t.pendingRecovery))
        )
          return yield* illegal;
        const last = old.sessions.at(-1);
        if (
          last &&
          last.driver !== a.driver &&
          bindingChanged &&
          (a.handoff?.sourceThreadId !== old.threadId ||
            a.handoff.sourceSessionId !== last.providerSessionId)
        )
          return yield* illegal;
        const transition = old.state + ":" + a.state;
        if (
          old.state !== a.state &&
          (engine ||
            (!managerAgent.includes(transition) &&
              !(
                user &&
                ((a.state === "Archived" && old.state !== "Running") ||
                  ["Ready:Paused", "Queued:Paused", "Starting:Paused", "Paused:Ready"].includes(
                    transition,
                  ) ||
                  transition === "Archived:Sleeping" ||
                  transition === "Needs Intervention:Ready")
              )))
        )
          return yield* illegal;
      }
      const sessions = old?.sessions ?? [];
      const record: AgentRecord = {
        ...a,
        ...(old?.briefAccess === false ? { briefAccess: false } : {}),
        sessions:
          bindingChanged && a.providerSessionId !== null
            ? [
                ...sessions,
                {
                  ...(a.accountRef ? { accountRef: a.accountRef } : {}),
                  ...(a.modelId ? { modelId: a.modelId } : {}),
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
    case "approveReview": {
      const task = tasks.find((t) => t.taskId === change.taskId);
      if (
        engine ||
        task?.state !== "Needs Review" ||
        !task.evidenceRefs.length ||
        (actor.type === "coordinator" && task.assigneeId === actor.agentId)
      )
        return yield* denied;
      state = {
        ...state,
        tasks: put(tasks, { ...task, state: "Completed", reason: null }, "taskId"),
      };
      affectedIds.push(task.taskId);
      break;
    }
    case "task": {
      const t = change.value;
      const old = tasks.find((row) => row.taskId === t.taskId);
      if (
        engine ||
        (!old && t.state !== "Created" && t.state !== "Draft") ||
        (["Assigned", "Queued"].includes(t.state) && !t.assigneeId) ||
        (old?.state === "Needs Review" && t.state === "Needs Review") ||
        old?.pendingRecovery ||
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
      if (
        ["Waiting", "Waiting for Dependency", "Deferred", "Failed", "Needs Intervention"].includes(
          t.state,
        ) &&
        !t.reason
      )
        return yield* illegal;
      const contract = t.contract ??
        old?.contract ?? {
          objective: t.title,
          writeScope: [],
          permissionRefs: [],
          constraints: [],
          acceptanceCriteria: t.acceptanceCriteria,
          expectedOutputs: [],
          stopConditions: [],
          interventionConditions: [],
        };
      if (
        canonicalJsonDigest(contract.acceptanceCriteria) !==
        canonicalJsonDigest(t.acceptanceCriteria)
      )
        return yield* illegal;
      if (
        !user &&
        canonicalJsonDigest(contract.permissionRefs) !==
          canonicalJsonDigest(old?.contract?.permissionRefs ?? [])
      )
        return yield* denied;
      if (contract.writeScope.some((scope) => normalizeTarget(scope.path) !== scope.path))
        return yield* new CanvasConflict({ reason: "lock" });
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
        contract,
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
      const creator = user ? actor.userId : actor.agentId;
      const created = { ownerId: creator, createdAt: now, permissionRefs: [], archived: false };
      if (change.type === "node") {
        const prior = nodes.find((n) => n.nodeId === change.value.nodeId);
        if (prior && (prior.refId !== change.value.refId || prior.type !== change.value.type))
          return yield* illegal;
        const history = { ...(prior?.history ?? created), updatedAt: now };
        if (
          change.value.type === "vault_ref" &&
          !state.vaultRefs.some((r) => r.refId === change.value.refId)
        )
          return yield* new CanvasConflict({ reason: "reference" });
        state = { ...state, nodes: put(nodes, { ...change.value, history }, "nodeId") };
        affectedIds.push(change.value.nodeId);
      } else if (change.type === "edge") {
        const prior = edges.find((e) => e.edgeId === change.value.edgeId);
        const history = { ...(prior?.history ?? created), updatedAt: now };
        if (
          edges.some(
            (e) =>
              e.edgeId !== change.value.edgeId &&
              e.type === change.value.type &&
              e.source === change.value.source &&
              e.target === change.value.target,
          )
        )
          return yield* new CanvasConflict({ reason: "duplicate" });
        state = { ...state, edges: put(edges, { ...change.value, history }, "edgeId") };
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
        !["Ready", "Queued", "Assigned"].includes(task.state) ||
        task.assigneeId !== ownerId ||
        !owner ||
        !["Ready", "Queued", "Starting"].includes(owner.state) ||
        project.pauseMode !== undefined ||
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
      if (!task.contract) return yield* illegal;
      if (!actor.deviceId || task.pendingRecovery) return yield* lost;
      const ref = { attemptId, runId, leaseId, ownerId, ownerDeviceId: actor.deviceId };
      const expiresAt = now + change.ttlMs;
      const softFileLocks = [];
      for (const target of change.targets) {
        const path = normalizeTarget(target.path);
        if (!path) return yield* new CanvasConflict({ reason: "lock" });
        if (
          !task.contract.writeScope.some(
            (s) =>
              s.repoId === target.repoId &&
              (s.path === "." || s.path === path || path.startsWith(s.path + "/")),
          )
        )
          return yield* denied;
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
    case "confirmStopped": {
      if (!engine) return yield* denied;
      const task = tasks.find((t) => t.taskId === change.taskId);
      const prior = task?.attempts.at(-1);
      if (
        !task?.pendingRecovery ||
        !prior ||
        prior.attemptId !== change.attemptId ||
        prior.runId !== change.proof.stoppedRunId
      )
        return yield* lost;
      const attempts = task.attempts.with(task.attempts.length - 1, {
        ...prior,
        recoveryProof: change.proof,
      });
      state = {
        ...state,
        tasks: put(tasks, { ...task, attempts, pendingRecovery: false }, "taskId"),
      };
      affectedIds.push(task.taskId, prior.attemptId);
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
              c.ownerId === lease.ownerId &&
              c.ownerDeviceId === lease.ownerDeviceId,
          )
        )
          continue;
        state = finish(
          state,
          { ...task, pendingRecovery: true },
          now,
          "Waiting",
          lease ? "runtime-lost" : "lease-expired",
        );
        affectedIds.push(task.taskId, ...(task.assigneeId ? [task.assigneeId] : []));
      }
      break;
    }
    case "activity":
    case "evidence":
    case "progress":
    case "settle":
    case "message": {
      if (!engine) return yield* denied;
      const id = change.type === "message" ? change.value.taskId : change.taskId;
      const task = tasks.find((t) => t.taskId === id);
      const lease = task && liveLease(task, now);
      if (
        !task ||
        !lease ||
        lease.leaseId !== change.leaseId ||
        lease.ownerDeviceId !== actor.deviceId
      )
        return yield* lost;
      affectedIds.push(id, lease.ownerId);
      if (change.type === "activity") {
        const owner = agents.find((a) => a.agentId === lease.ownerId);
        if (!owner || owner.state === change.state) return yield* illegal;
        state = { ...state, agents: put(agents, { ...owner, state: change.state }, "agentId") };
        break;
      }
      if (change.type === "evidence") {
        const item = change.value;
        if (state.evidence.some((e) => e.evidenceId === item.evidenceId))
          return yield* new CanvasConflict({ reason: "duplicate" });
        if (!item.criteria.every((c) => task.acceptanceCriteria.includes(c)))
          return yield* new CanvasConflict({ reason: "reference" });
        const record = {
          ...item,
          version,
          idempotencyKey,
          taskId: id,
          attemptId: lease.attemptId,
          agentId: lease.ownerId,
          recordedAt: now,
        };
        state = { ...state, evidence: [...state.evidence, record] };
        affectedIds.push(item.evidenceId);
        break;
      }
      if (change.type === "settle") {
        const records = change.evidenceRefs.map((ref) =>
          state.evidence.find(
            (e) => e.evidenceId === ref && e.taskId === id && e.attemptId === lease.attemptId,
          ),
        );
        if (records.some((e) => !e)) return yield* new CanvasConflict({ reason: "reference" });
        if (
          (change.outcome === "Completed" || change.outcome === "Needs Review") &&
          (!records.length ||
            records.some((e) => e?.result !== "verified") ||
            task.acceptanceCriteria.some((c) => !records.some((e) => e?.criteria.includes(c))))
        )
          return yield* illegal;
        if (change.outcome !== "Completed" && change.outcome !== "Needs Review" && !change.reason)
          return yield* illegal;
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
        if (project.pauseMode === "safe-stop" || project.pauseMode === "cancel")
          return yield* illegal;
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
      if (
        change.state === "Sent" &&
        (project.state !== "Active" ||
          project.pauseMode === "cancel" ||
          project.pauseMode === "safe-stop")
      )
        return yield* illegal;
      const valid = [
        "Recorded:Sent",
        "Recorded:Failed",
        "Sent:Delivered",
        "Sent:Failed",
        "Delivered:Read",
        "Delivered:ContextAvailable",
        "Read:ContextAvailable",
        "ContextAvailable:Processed",
        "ContextAvailable:NeedsReply",
        "NeedsReply:Processed",
        "Processed:NeedsReply",
        "Failed:Sent",
      ];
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
