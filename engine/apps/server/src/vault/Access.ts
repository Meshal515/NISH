import {
  CanvasSnapshot,
  type CanvasPlan,
  type CanvasWork,
  canonicalJsonDigest,
  VaultError,
  type EnvironmentId,
  type MemoryChange,
  type VaultPolicy,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as S from "effect/Schema";
import * as CanvasStore from "../canvas/CanvasStore.ts";
import { validateDelegatedAncestry } from "../canvas/Delegation.ts";
import { closed, refuseWork, reviewer, waitingFor } from "../canvas/work.ts";
import { ServerEnvironmentIdentity } from "../environment/ServerEnvironment.ts";
import { containsSensitiveVaultText, mutateVault, readPolicy, searchMemory, selectMemoryForRecall } from "./Memory.ts";
const denied = new VaultError({ reason: "denied" });
export type Origin = {
  thread: string;
  project: string;
  provider: string;
  environmentId: EnvironmentId;
  canvasDelegatedReadOnly?: true;
};
type Read = { kind: "memory" | "knowledge"; query?: string; id?: string; offset?: number };
type Write = MemoryChange & { kind: "memory" | "knowledge" };
const decode = S.decodeUnknownEffect(S.fromJsonString(CanvasSnapshot));
const encode = S.encodeEffect(S.fromJsonString(S.Unknown));
// Strong matches only. A shared word alone is never enough to merge two facts.
function normalize(value: string) {
  return value.trim().normalize("NFKC").toLowerCase().replace(/\s+/gu, " ");
}
function subject(value: string) {
  return /^([^:=\n]{2,72})[:=]\s*\S/u.exec(value)?.[1]?.trim();
}
export const accessVault = Effect.fn("Vault.tools")(function* (
  origin: Origin,
  input:
    | (CanvasPlan & { kind: "plan" })
    | (CanvasWork & { kind: "work" })
    | Read
    | { kind: "recall"; task: string }
    | Write
    | { kind: "canvas"; offset?: number; nodeId?: string }
    | { kind: "image"; id: string; refId: string },
) {
  const sql = yield* SqlClient.SqlClient;
  const { thread, provider, project, environmentId } = origin;
  if (origin.canvasDelegatedReadOnly && input.kind !== "canvas") return yield* denied;
  const context = ["thread:" + thread, "project:" + project];
  const bindings = yield* sql<{
    canvas: string;
    agent: string;
  }>`SELECT project_id AS canvas,json_extract(a.value,'$.agentId') AS agent FROM canvas_projects p,json_each(p.snapshot,'$.agents') a
 WHERE json_extract(a.value,'$.threadId')=${thread} AND json_extract(a.value,'$.environmentId')=${environmentId}
 AND json_extract(a.value,'$.state')<>'Archived' AND json_extract(p.snapshot,'$.project.state')<>'Archived'`;
  if (bindings.length > 1) return yield* denied;
  for (const b of bindings) context.push("canvas:" + b.canvas, "agent:" + b.agent);
  const binding = bindings[0];
  const resolveBoard = Effect.gen(function* () {
    if (!binding) return null;
    const [row] = yield* sql<{
      snapshot: string;
      owner: string;
    }>`SELECT p.snapshot,json_extract(e.payload,'$.actor.userId') AS owner
      FROM canvas_projects p JOIN canvas_events e ON e.project_id=p.project_id AND e.sequence=1
      WHERE p.project_id=${binding.canvas}`;
    if (!row?.owner) return null;
    const w = yield* decode(row.snapshot);
    const me = w.agents.find(
      (a) =>
        a.agentId === binding.agent && a.threadId === thread && a.environmentId === environmentId,
    );
    if (
      !me ||
      me.briefAccess === false ||
      me.instanceId !== provider ||
      me.state === "Archived" ||
      w.project.pageKind ||
      !["Created", "Active", "Waiting"].includes(w.project.state)
    )
      return null;
    if (origin.canvasDelegatedReadOnly !== true && me.delegation) return null;
    if (
      origin.canvasDelegatedReadOnly &&
      (!me.delegation || !(yield* validateDelegatedAncestry(w, me, sql)))
    )
      return null;
    const own = new Set(
      w.nodes.filter((n) => n.type === "agent" && n.refId === me.agentId).map((n) => n.nodeId),
    );
    const adjacent = new Map<string, { relation: string; direction: string }>();
    for (const e of w.edges) {
      // A delegated child never inherits references merely because it has the same parent.

      if (
        origin.canvasDelegatedReadOnly &&
        ((e.type !== "knowledge_ref" && e.type !== "shared_resource") ||
          e.history?.ownerId !== row.owner)
      )
        continue;
      if (own.has(e.source)) adjacent.set(e.target, { relation: e.type, direction: "out" });
      else if (own.has(e.target)) adjacent.set(e.source, { relation: e.type, direction: "in" });
    }
    // What the user tied to a task belongs to whoever has that task, as if it were tied to them.
    if (!me.delegation) {
      const mine = new Set(
        w.tasks.filter((t) => t.assigneeId === me.agentId && !closed(t)).map((t) => t.taskId),
      );
      const kinds = new Map(w.nodes.map((n) => [n.nodeId, n]));
      const isMine = (id: string) => {
        const card = kinds.get(id);
        return card?.type === "task" && mine.has(card.refId);
      };
      const reference = (id: string) =>
        ["note", "image", "file", "vault_ref"].includes(kinds.get(id)?.type ?? "");
      for (const e of w.edges) {
        if (e.history?.ownerId !== row.owner) continue; // only lines the user drew
        const other = isMine(e.source) ? e.target : isMine(e.target) ? e.source : null;
        if (other && reference(other) && !adjacent.has(other))
          adjacent.set(other, { relation: "task_reference", direction: "in" });
      }
    }
    const refs = new Set(
      w.nodes.filter((n) => n.type === "vault_ref" && adjacent.has(n.nodeId)).map((n) => n.refId),
    );
    const documents = w.vaultRefs.filter((r) => r.providerId === "nish-pages" && refs.has(r.refId));
    return { w, me, own, adjacent, documents, owner: row.owner };
  });
  const board = yield* resolveBoard;
  if (input.kind === "plan" || input.kind === "work") {
    if (!board) return yield* denied;
    const { w, me } = board;
    const store = yield* CanvasStore.CanvasStore.pipe(
      Effect.provide(CanvasStore.layer),
      Effect.provideService(ServerEnvironmentIdentity, {
        getEnvironmentId: Effect.succeed(environmentId),
      }),
    );
    if (input.kind === "work") {
      const { taskId, step, note, files } = input;
      const work = {
        taskId,
        step,
        ...(note === undefined ? {} : { note }),
        ...(files === undefined ? {} : { files }),
      };
      const who = { user: false, agentId: me.agentId } as const;
      const why = refuseWork(w, work, who, yield* Clock.currentTimeMillis);
      if (why !== null) return yield* encode({ ok: false, why });
      const event = yield* store.commit({
        projectId: w.project.projectId,
        actor: { type: "agent", agentId: me.agentId },
        // The board's own version tells one step from the next. A repeated step is a new, harmless note.
        idempotencyKey: "work:" + canonicalJsonDigest([thread, w.version, work]),
        version: w.version,
        change: { type: "work", ...work },
      });
      const task = w.tasks.find((t) => t.taskId === taskId)!;
      const lead = reviewer(w, task);
      return yield* encode({
        ok: true,
        canvas: w.project.projectId,
        version: event.sequence,
        state: event.transitions.find((t) => t.id === taskId)?.to ?? task.state,
        ...(step === "finish" && lead
          ? {
              next:
                "Tell the lead in one short t3_thread_send message that it is ready for review.",
              lead: { name: lead.name.slice(0, 100), threadId: lead.threadId },
            }
          : {}),
        ...(step === "fix" || step === "approve"
          ? { owner: w.agents.find((a) => a.agentId === task.assigneeId)?.threadId }
          : {}),
      });
    }
    if (w.project.coordinatorId !== me.agentId) return yield* denied;
    const key = "plan:" + canonicalJsonDigest([thread, provider, input.idempotencyKey]);
    let { version } = input;
    if (version === undefined) {
      // A retry after a lost answer finds its first revision, whatever teammates changed since.
      const [prior] = yield* sql<{ sequence: number }>`SELECT sequence FROM canvas_events
        WHERE project_id=${w.project.projectId} AND idempotency_key=${key}`;
      version = prior ? prior.sequence - 1 : w.version;
    }
    const event = yield* store.commit({
      projectId: w.project.projectId,
      actor: { type: "coordinator", agentId: me.agentId },
      idempotencyKey: key,
      version,
      change: { type: "plan", edits: input.edits },
    });
    const after = yield* store.restore(w.project.projectId);
    const placed = new Set(event.affectedIds);
    return yield* encode({
      version: event.sequence,
      // The ids the next step needs: a card's id is not its task's id.
      tasks: after?.nodes
        .filter((n) => n.type === "task" && placed.has(n.nodeId))
        .map((n) => ({
          nodeId: n.nodeId,
          taskId: n.refId,
          title: after.tasks.find((t) => t.taskId === n.refId)?.title,
        })),
    });
  }
  const permissions = Effect.gen(function* () {
    const rows = yield* sql<{
      owner: string;
      payload: string;
    }>`SELECT owner,payload FROM vault_latest WHERE provider=${provider} AND (scope IN ${sql.in([...context, "user"])} OR scope LIKE 'doc:%')`;
    const owner = rows[0]?.owner ?? board?.owner;
    if (!owner || rows.some((r) => r.owner !== owner)) return null;
    const policies = yield* Effect.forEach(rows, (r) => readPolicy(r.payload));
    const grants = new Map(policies.map((p) => [p.scope, p]));
    if (
      board?.owner === owner &&
      (input.kind === "memory" || input.kind === "canvas" || input.kind === "recall")
    ) {
      const scope = "canvas:" + board.w.project.projectId;
      if (!grants.has(scope))
        grants.set(scope, { scope, provider, read: true, write: "auto", version: 0 });
    }
    // A direct wire is a revocable read share. Never persist it or turn it into a write grant.
    if (board?.owner === owner && input.kind !== "memory" && !("op" in input)) {
      for (const doc of board.documents) {
        if (doc.fileRefId) continue;
        const scope = "doc:" + doc.sourceId;
        if (!grants.has(scope))
          grants.set(scope, {
            scope,
            provider,
            read: true,
            write: "manual",
            images: true,
            version: 0,
          });
      }
    }
    const limits = context.flatMap((k) => grants.get(k) ?? []);
    // A stale scope grant cannot restore a disconnected or mismatched agent.
    // Retain its restrictions on the thread even when it no longer grants access.
    if (binding && board?.owner !== owner) {
      grants.delete("canvas:" + binding.canvas);
      grants.delete("agent:" + binding.agent);
    }
    const canRead = (p: VaultPolicy) => p.read && limits.every((g) => g.read);
    return { owner, policies: [...grants.values()], grants, limits, canRead };
  });
  if (input.kind === "canvas" || (input.kind === "image" && input.id === binding?.canvas)) {
    if (!board || !binding) return yield* denied;
    const { w, me, own, adjacent, documents } = board;
    const coordinator = w.project.coordinatorId === me.agentId;
    const granted = yield* permissions;
    if (origin.canvasDelegatedReadOnly && input.kind === "canvas") {
      if (!granted || granted.owner !== board.owner || !granted.limits.every((l) => l.read))
        return yield* denied;
      const direct = w.nodes.filter((n) => n.type === "note" && adjacent.has(n.nodeId));
      const offset = input.offset ?? 0;
      if (input.nodeId !== undefined) {
        const card = direct.find((n) => n.nodeId === input.nodeId);
        if (!card) return yield* denied;
        const content = w.texts?.find((t) => t.refId === card.refId)?.content ?? "";
        return yield* encode({
          nodeId: card.nodeId,
          content: content.slice(offset, offset + 4000),
          nextOffset: offset + 4000 < content.length ? offset + 4000 : null,
        });
      }
      return yield* encode({
        project: w.project.title,
        cardId: [...own][0],
        role: me.role,
        references: direct.slice(offset, offset + 8).map((card) => ({
          nodeId: card.nodeId,
          title: w.texts?.find((t) => t.refId === card.refId)?.title,
        })),
        nextOffset: offset + 8 < direct.length ? offset + 8 : null,
      });
    }
    const sharedFiles = new Map<string, NonNullable<CanvasSnapshot["files"]>[number]>();
    // A wire to a single Vault attachment never grants the surrounding document.
    if (granted?.owner === board.owner && granted.limits.every((l) => l.read)) {
      const singles = documents.filter((d) => d.fileRefId);
      const selected = singles.filter((d) =>
        input.kind === "image"
          ? d.refId === input.refId
          : input.nodeId
            ? w.nodes.some((n) => n.nodeId === input.nodeId && n.refId === d.refId)
            : true,
      );
      for (const ref of selected.slice(0, 16)) {
        const grant = granted.grants.get("doc:" + ref.sourceId);
        if (grant && !granted.canRead(grant)) continue;
        const [row] = yield* sql<{
          snapshot: string;
        }>`SELECT p.snapshot FROM canvas_projects p JOIN canvas_events e ON e.project_id=p.project_id AND e.sequence=1
        WHERE p.project_id=${ref.sourceId} AND json_extract(e.payload,'$.actor.userId')=${board.owner}`;
        if (!row) continue;
        const page = yield* decode(row.snapshot);
        if (page.project.state === "Archived" || !page.project.pageKind) continue;
        const file = page.files?.find((f) => f.refId === ref.fileRefId);
        if (!file || (file.attachment.type === "image" && grant && !grant.images)) continue;
        if (
          page.project.pageKind === "note"
            ? page.document?.includes("](nish-attachment:" + file.refId + ")")
            : page.nodes.some((n) => n.refId === file.refId)
        )
          sharedFiles.set(ref.refId, file);
      }
    }
    const cards = w.nodes.filter(
      (n) =>
        adjacent.has(n.nodeId) &&
        (["note", "image", "file"].includes(n.type) || sharedFiles.has(n.refId)),
    );
    const findFile = (id: string) => sharedFiles.get(id) ?? w.files?.find((f) => f.refId === id);
    if (input.kind === "image") {
      const file = findFile(input.refId);
      if (
        file?.attachment.type !== "image" ||
        !cards.some(
          (n) => (n.type === "image" || sharedFiles.has(n.refId)) && n.refId === input.refId,
        )
      )
        return yield* denied;
      return yield* encode({
        attachmentId: file.attachment.id,
        mimeType: file.attachment.mimeType,
        digest: file.digest,
      });
    }
    const offset = input.offset ?? 0;
    if (input.nodeId !== undefined) {
      const task = w.tasks.find(
        (t) =>
          t.taskId === input.nodeId &&
          (coordinator || t.assigneeId === me.agentId || t.assigneeId === null) &&
          !["Completed", "Cancelled"].includes(t.state),
      );
      if (task) {
        const content = task.contract?.objective ?? task.title;
        return yield* encode({
          content: content.slice(offset, offset + 4000),
          nextOffset: offset + 4000 < content.length ? offset + 4000 : null,
        });
      }
      const card = cards.find((n) => n.nodeId === input.nodeId);
      if (!card) return yield* denied;
      const text = w.texts?.find((t) => t.refId === card.refId);
      const file = findFile(card.refId);
      if ((card.type === "file" || sharedFiles.has(card.refId)) && file?.attachment.type === "file")
        return yield* encode({ attachmentId: file.attachment.id, digest: file.digest });
      const content = text?.content ?? "";
      return yield* encode({
        content: content.slice(offset, offset + 4000),
        nextOffset: offset + 4000 < content.length ? offset + 4000 : null,
      });
    }
    const captions = new Map(w.texts?.map((t) => [t.refId, t]));

    const references = cards.slice(offset, offset + 8).map(({ nodeId, refId, type }) => {
      const caption = captions.get(refId),
        file = findFile(refId)?.attachment;
      return {
        nodeId,
        type,
        ...adjacent.get(nodeId),
        title: caption?.title?.slice(0, 120),
        note: caption?.content.slice(0, 240),
        name: file?.name.slice(0, 180),
        sizeBytes: file?.sizeBytes,
        ...(file?.type === "image"
          ? { imageTool: "t3_vault_image", id: binding.canvas, refId }
          : {}),
      };
    });

    // Everyone the user put on this board is one team. A line between two cards is not needed to talk.
    const contacts = w.agents
      .filter(
        (a) =>
          a.briefAccess !== false &&
          a.agentId !== me.agentId &&
          a.environmentId === environmentId &&
          a.state !== "Archived",
      )
      .slice(0, 12)
      .map((a) => ({ name: a.name.slice(0, 100), threadId: a.threadId, provider: a.driver }));

    const allowed = granted
      ? documents.filter((r) => {
          if (r.fileRefId) return false;
          const grant = granted.grants.get("doc:" + r.sourceId);
          return grant && granted.canRead(grant);
        })
      : [];
    const sources =
      allowed.length && granted
        ? yield* sql<{ id: string; kind: string }>`
      SELECT p.project_id AS id,json_extract(p.snapshot,'$.project.pageKind') AS kind
      FROM canvas_projects p JOIN canvas_events e ON e.project_id=p.project_id AND e.sequence=1
      WHERE p.project_id IN ${sql.in(allowed.map((r) => r.sourceId))}
      AND json_extract(e.payload,'$.actor.userId')=${granted.owner}
      AND json_extract(p.snapshot,'$.project.pageKind') IN ('note','blueprint')
      AND json_extract(p.snapshot,'$.project.state')<>'Archived' ORDER BY p.project_id LIMIT 8`
        : [];
    const memoryScope = "canvas:" + binding.canvas;
    const memoryGrant =
      granted?.owner === board.owner ? granted.grants.get(memoryScope) : undefined;
    const open = w.tasks.filter(
      (t) =>
        (coordinator || t.assigneeId === me.agentId || t.assigneeId === null) && !closed(t),
    );
    return yield* encode({
      version: w.version,
      project: w.project.title.slice(0, 160),
      goal: w.project.shared.goal.slice(0, 600),
      name: me.name.slice(0, 100),
      role: me.role.slice(0, 100),
      coordinator,
      memoryScope,
      memoryAccess:
        granted && memoryGrant
          ? { read: granted.canRead(memoryGrant), write: mode(memoryGrant, granted.limits) }
          : { read: false, write: "manual" },
      references,
      ...(coordinator
        ? {
            board: {
              nodes: w.nodes
                .slice(offset, offset + 24)
                .map(({ nodeId, type, x, y, width, height, refId, groupId }) => ({
                  nodeId,
                  type,
                  x,
                  y,
                  width,
                  height,
                  groupId,
                  label:
                    type === "agent"
                      ? w.agents.find((a) => a.agentId === refId)?.name.slice(0, 80)
                      : type === "task"
                        ? w.tasks.find((t) => t.taskId === refId)?.title.slice(0, 80)
                        : undefined,
                })),
              edges: w.edges
                .slice(offset, offset + 24)
                .map(({ source, target, type }) => ({ source, target, type })),
              nextOffset:
                offset + 24 < Math.max(w.nodes.length, w.edges.length) ? offset + 24 : null,
              editTool: "t3_canvas_edit",
            },
          }
        : {}),
      linkedAgents: w.nodes
        .filter((n) => n.type === "agent" && adjacent.has(n.nodeId))
        .flatMap((n) => {
          const agent = w.agents.find(
            (a) => a.agentId === n.refId && a.state !== "Archived" && a.briefAccess !== false,
          );
          return agent ? [{ name: agent.name.slice(0, 100), ...adjacent.get(n.nodeId) }] : [];
        })
        .slice(0, 12),
      ...(sources.length ? { sources, readTool: "t3_vault_read", kind: "knowledge" } : {}),
      ...(contacts.length
        ? { contacts, sendTool: "t3_thread_send", waitTool: "t3_thread_wait" }
        : {}),
      ...(coordinator
        ? {
            team: w.agents
              .filter((a) => a.state !== "Archived")
              .slice(0, 12)
              .map((a) => a.name.slice(0, 100)),
          }
        : {}),
      tasks: open.slice(offset, offset + 8).map((t) => ({
        taskId: t.taskId,
        title: t.title.slice(0, 180),
        state: t.state,
        ...(t.reason ? { note: t.reason.slice(0, 240) } : {}),
        ...(waitingFor(w, t).length
          ? { waitsFor: waitingFor(w, t).map((d) => d.title.slice(0, 90)) }
          : {}),
        ...(t.softFileLocks.length ? { files: t.softFileLocks.map((l) => l.path) } : {}),
        assignee: w.agents.find((a) => a.agentId === t.assigneeId)?.name.slice(0, 100),
      })),
      nextOffset: offset + 8 < Math.max(open.length, cards.length) ? offset + 8 : null,
    });
  }
  const granted = yield* permissions;
  if (!granted) return yield* denied;
  const { owner, policies, grants, limits, canRead } = granted;
  function mode(p: VaultPolicy, limits: readonly VaultPolicy[]) {
    const all = [p, ...limits].map((g) => g.write);
    return all.includes("manual") ? "manual" : all.includes("suggest") ? "suggest" : "auto";
  }
  const scopes = policies.filter((p) => !p.scope.startsWith("doc:"));
  if (input.kind === "recall") {
    if (binding && !board) return yield* denied;
    const shared = "canvas:" + board?.w.project.projectId;
    const facts = yield* selectMemoryForRecall(
      owner,
      // A turn carries authoritative thread and provider ids, not the signed-in client's
      // owner subject. Do not infer permission to send user/project/agent data from
      // another owner's grant. The first rollout enables explicit per-chat consent only.
      // A board is different: its owner is known from the board itself, and its members can already read
      // this scope with the tool. Bringing it to them only saves the asking.
      scopes
        .filter(
          (p) =>
            canRead(p) &&
            ((p.scope === "thread:" + thread && p.recall === true) ||
              (board?.owner === owner && p.scope === shared)),
        )
        .map((p) => p.scope),
      input.task,
      board?.owner === owner ? shared : undefined,
    );
    return facts.length ? yield* encode(facts) : "";
  }
  if (input.kind === "memory") {
    if ("op" in input) {
      const grant = scopes.find((p) => p.scope === input.scope);
      if (!grant || (!canRead(grant) && input.version !== 0)) return yield* denied;
      if (mode(grant, limits) === "manual") return yield* denied;
      if (canRead(grant) && input.version === 0 && input.op === "save") {
        const text = normalize(input.text),
          topic = subject(text);
        const matches = yield* searchMemory(owner, topic ?? text, [input.scope]);
        const existing =
          matches.find((m) => normalize(m.text) === text) ??
          (topic ? matches.find((m) => subject(normalize(m.text)) === topic) : undefined);
        if (existing && existing.id !== input.id) {
          const duplicate = normalize(existing.text) === text;
          return yield* encode({
            id: existing.id,
            version: existing.version,
            saved: false,
            reason: duplicate ? "duplicate" : "possible conflict",
            next: duplicate
              ? "Reuse this fact."
              : "Read this fact. If needed, propose conflict with this id and version, and the new source as link.",
          });
        }
      }
      const result = yield* mutateVault(
        owner,
        { ...input, type: "memory" },
        { thread, provider, mode: mode(grant, limits) },
      );
      return yield* encode({ id: input.id, version: result?.version, review: !!result?.proposal });
    }
    const available = scopes.filter(canRead).map((p) => p.scope);
    const memories = yield* searchMemory(
      owner,
      input.query ?? "",
      available,
      input.id,
      input.offset,
    );
    return yield* encode({
      scopes: available,
      items: memories.map(({ id, scope, text, version, explicit, pinned, link }) => ({
        ...(link && grants.has(link) && canRead(grants.get(link)!) ? { link } : {}),
        id,
        scope,
        text: input.id ? text : text.slice(0, 240),
        version,
        explicit,
        pinned,
      })),
    });
  }
  const docs = policies
    .filter((p) => p.scope.startsWith("doc:") && canRead(p))
    .map((p) => p.scope.slice(4));
  if (!docs.length) return yield* denied;
  if (!input.id) {
    if ("op" in input || input.kind === "image") return yield* denied;
    const query = input.query ?? "";
    const matches =
      yield* sql`SELECT p.project_id AS id,json_extract(snapshot,'$.project.title') AS title,json_extract(snapshot,'$.project.pageKind') AS kind,json_extract(snapshot,'$.version') AS version
  FROM canvas_projects p JOIN canvas_events e ON e.project_id=p.project_id AND e.sequence=1
  WHERE p.project_id IN ${sql.in(docs)} AND json_extract(e.payload,'$.actor.userId')=${owner}
  AND json_extract(snapshot,'$.project.pageKind') IN ('note','blueprint') AND json_extract(snapshot,'$.project.state')<>'Archived'
  AND instr(lower(json_extract(snapshot,'$.project.title') || ' ' || coalesce(json_extract(snapshot,'$.document'),'') || ' ' || coalesce(json_extract(snapshot,'$.texts'),'')),lower(${query}))>0 ORDER BY p.project_id LIMIT 8 OFFSET ${input.offset ?? 0}`;
    return yield* encode(matches);
  }
  if (!docs.includes(input.id)) return yield* denied;
  const [row] = yield* sql<{
    snapshot: string;
  }>`SELECT snapshot FROM canvas_projects p JOIN canvas_events e ON e.project_id=p.project_id AND e.sequence=1 WHERE p.project_id=${input.id} AND json_extract(e.payload,'$.actor.userId')=${owner}`;
  if (!row) return yield* denied;
  const doc = yield* decode(row.snapshot);
  if (
    !["note", "blueprint"].includes(doc.project.pageKind ?? "") ||
    doc.project.state === "Archived"
  )
    return yield* denied;
  const attached = (refId: string) =>
    doc.project.pageKind === "note"
      ? doc.document?.includes("](nish-attachment:" + refId + ")")
      : doc.nodes.some((n) => n.refId === refId && (n.type === "image" || n.type === "file"));
  if (input.kind === "image") {
    const asset = doc.files?.find((f) => f.refId === input.refId);
    if (
      !grants.get("doc:" + input.id)?.images ||
      !attached(input.refId) ||
      asset?.attachment.type !== "image"
    )
      return yield* denied;
    return yield* encode({
      attachmentId: asset.attachment.id,
      mimeType: asset.attachment.mimeType,
      digest: asset.digest,
    });
  }
  if ("op" in input) {
    const grant = grants.get("doc:" + input.id);
    if (!grant || mode(grant, limits) !== "auto" || input.op !== "save" || !input.link)
      return yield* denied;
    if (containsSensitiveVaultText(input.text)) return yield* new VaultError({ reason: "sensitive" });
    const store = yield* CanvasStore.CanvasStore.pipe(
      Effect.provide(CanvasStore.layer),
      Effect.provideService(ServerEnvironmentIdentity, {
        getEnvironmentId: Effect.succeed(environmentId),
      }),
    );
    const event = yield* store.commit({
      projectId: input.id,
      actor: { type: "user", userId: "mcp:" + provider + ":" + thread },
      version: input.version,
      idempotencyKey: "mcp:" + canonicalJsonDigest([provider, thread, input.idempotencyKey]),
      change: {
        type: "passage",
        before: input.link,
        after: input.text,
      },
    });
    return yield* encode({ id: input.id, version: event.sequence });
  }
  const offset = input.offset ?? 0;
  const body =
    doc.project.pageKind === "note"
      ? (doc.document ?? "")
      : yield* encode({
          nodes: doc.nodes.map(({ history: _, ...node }) => node),
          texts: doc.texts,
          edges: doc.edges.map(({ history: _, ...edge }) => edge),
          references: doc.vaultRefs.map((r) => ({ refId: r.refId, kind: r.kind })),
        });
  return yield* encode({
    version: doc.version,
    title: doc.project.title,
    content: body.slice(offset, offset + 4000),
    total: body.length,
    files: doc.files
      ?.filter((f) => attached(f.refId))
      .slice(0, 16)
      .map((f) => ({ refId: f.refId, name: f.attachment.name, type: f.attachment.type })),
  });
});

/** Server-derived origin only; never accepted from an MCP request or a client. */
export const scopedAutomaticRecall = Effect.fn("Vault.scopedAutomaticRecall")(function* (
  origin: Origin,
  task: string,
) {
  if (!task.trim()) return "";
  const sql = yield* SqlClient.SqlClient;
  // Keep opted-out turns off the writer transaction; granted turns recheck all limits inside it.
  const member = yield* sql`
    SELECT 1 FROM canvas_projects p, json_each(p.snapshot,'$.agents') a
      WHERE instr(p.snapshot,${origin.thread})>0 AND json_extract(a.value,'$.threadId')=${origin.thread} LIMIT 1
  `;
  const optedIn = yield* sql`
    SELECT 1 FROM vault_latest WHERE provider=${origin.provider}
      AND scope=${"thread:" + origin.thread}
      AND json_extract(payload, '$.read')=1 AND json_extract(payload, '$.recall')=1 LIMIT 1
  `;
  if (!optedIn.length && !member.length) return "";
  return yield* sql.withTransaction(accessVault(origin, { kind: "recall", task })).pipe(
    Effect.orElseSucceed(() => ""),
  );
});
