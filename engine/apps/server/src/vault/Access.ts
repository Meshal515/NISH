import {
  CanvasSnapshot,
  canonicalJsonDigest,
  VaultError,
  type EnvironmentId,
  type MemoryChange,
  type VaultPolicy,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import * as S from "effect/Schema";
import * as CanvasStore from "../canvas/CanvasStore.ts";
import { ServerEnvironmentIdentity } from "../environment/ServerEnvironment.ts";
import { mutateVault, readPolicy, searchMemory } from "./Memory.ts";
const denied = new VaultError({ reason: "denied" });
export type Origin = {
  thread: string;
  project: string;
  provider: string;
  environmentId: EnvironmentId;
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
    | Read
    | Write
    | { kind: "canvas"; offset?: number }
    | { kind: "image"; id: string; refId: string },
) {
  const sql = yield* SqlClient.SqlClient;
  const { thread, provider, project, environmentId } = origin;
  const context = ["thread:" + thread, "project:" + project];
  const bindings = yield* sql<{
    canvas: string;
    agent: string;
  }>`SELECT project_id AS canvas,json_extract(a.value,'$.agentId') AS agent FROM canvas_projects p,json_each(p.snapshot,'$.agents') a
 WHERE json_extract(a.value,'$.threadId')=${thread} AND json_extract(a.value,'$.environmentId')=${environmentId}
 AND json_extract(a.value,'$.state')<>'Archived' AND json_extract(p.snapshot,'$.project.state')<>'Archived'`;
  if (bindings.length > 1) return yield* denied;
  for (const b of bindings) context.push("canvas:" + b.canvas, "agent:" + b.agent);
  const permissions = Effect.gen(function* () {
    const rows = yield* sql<{
      owner: string;
      payload: string;
    }>`SELECT owner,payload FROM vault_latest WHERE provider=${provider} AND (scope IN ${sql.in([...context, "user"])} OR scope LIKE 'doc:%')`;
    const owner = rows[0]?.owner;
    if (!owner || rows.some((r) => r.owner !== owner)) return null;
    const policies = yield* Effect.forEach(rows, (r) => readPolicy(r.payload));
    const grants = new Map(policies.map((p) => [p.scope, p]));
    const limits = context.flatMap((k) => grants.get(k) ?? []);
    const canRead = (p: VaultPolicy) => p.read && limits.every((g) => g.read);
    return { owner, policies, grants, limits, canRead };
  });
  // This separate opt-in grants a bounded project brief, never memory or document access.
  if (input.kind === "canvas") {
    const binding = bindings[0];
    if (!binding) return yield* denied;
    const [row] = yield* sql<{
      snapshot: string;
    }>`SELECT snapshot FROM canvas_projects WHERE project_id=${binding.canvas}`;
    if (!row) return yield* denied;
    const w = yield* decode(row.snapshot);
    const me = w.agents.find(
      (a) =>
        a.agentId === binding.agent && a.threadId === thread && a.environmentId === environmentId,
    );
    if (
      !me?.briefAccess ||
      me.instanceId !== provider ||
      me.state === "Archived" ||
      w.project.pageKind ||
      !["Created", "Active", "Waiting"].includes(w.project.state)
    )
      return yield* denied;
    const coordinator = w.project.coordinatorId === me.agentId;
    const own = new Set(
      w.nodes.filter((n) => n.type === "agent" && n.refId === me.agentId).map((n) => n.nodeId),
    );
    const links = new Set(
      w.edges.flatMap((e) =>
        (e.type === "communication" || e.type === "delegation") && own.has(e.source)
          ? [e.target]
          : e.type === "communication" && own.has(e.target)
            ? [e.source]
            : [],
      ),
    );
    const peers = new Set(
      w.nodes.filter((n) => links.has(n.nodeId) && n.type === "agent").map((n) => n.refId),
    );
    const contacts = w.agents
      .filter(
        (a) =>
          peers.has(a.agentId) &&
          a.briefAccess &&
          a.agentId !== me.agentId &&
          a.environmentId === environmentId &&
          a.state !== "Archived",
      )
      .slice(0, 12)
      .map((a) => ({ name: a.name.slice(0, 100), threadId: a.threadId, provider: a.driver }));
    // A wire suggests a document to this specific agent. It cannot grant access.
    const adjacent = new Set(
      w.edges.flatMap((e) =>
        own.has(e.source) ? [e.target] : own.has(e.target) ? [e.source] : [],
      ),
    );
    const refs = new Set(
      w.nodes.filter((n) => n.type === "vault_ref" && adjacent.has(n.nodeId)).map((n) => n.refId),
    );
    const documents = w.vaultRefs.filter((r) => r.providerId === "nish-pages" && refs.has(r.refId));
    const granted = documents.length ? yield* permissions : null;
    const allowed = granted
      ? documents.filter((r) => {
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
    const offset = input.offset ?? 0;
    const open = w.tasks.filter(
      (t) =>
        (coordinator || t.assigneeId === me.agentId) &&
        !["Completed", "Cancelled"].includes(t.state),
    );
    return yield* encode({
      version: w.version,
      project: w.project.title.slice(0, 160),
      goal: w.project.shared.goal.slice(0, 600),
      name: me.name.slice(0, 100),
      role: me.role.slice(0, 100),
      coordinator,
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
        title: t.title.slice(0, 180),
        state: t.state,
        assignee: w.agents.find((a) => a.agentId === t.assigneeId)?.name.slice(0, 100),
      })),
      nextOffset: offset + 8 < open.length ? offset + 8 : null,
    });
  }
  const granted = yield* permissions;
  if (!granted) return yield* denied;
  const { owner, policies, grants, limits, canRead } = granted;
  function mode(p: VaultPolicy) {
    const all = [p, ...limits].map((g) => g.write);
    return all.includes("manual") ? "manual" : all.includes("suggest") ? "suggest" : "auto";
  }
  const scopes = policies.filter((p) => !p.scope.startsWith("doc:"));
  if (input.kind === "memory") {
    if ("op" in input) {
      const grant = scopes.find((p) => p.scope === input.scope);
      if (!grant || (!canRead(grant) && input.version !== 0)) return yield* denied;
      if (mode(grant) === "manual") return yield* denied;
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
        { thread, provider, mode: mode(grant) },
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
    if (!grant || mode(grant) !== "auto" || input.op !== "save" || !input.link)
      return yield* denied;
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
