import {
  CanvasCommand,
  CanvasMessage,
  CanvasSnapshot,
  type CanvasRestore,
  CanvasViewState,
  ProjectEvent,
  canonicalJsonDigest,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import { decide } from "./decide.ts";
import { CanvasConflict } from "./invariants.ts";

type Failure = CanvasConflict | SqlError | Schema.SchemaError;
type ViewKey = Pick<CanvasViewState, "projectId" | "userId" | "deviceId">;
type Payload = { readonly payload: string };
type Receipt = Payload & { readonly digest: string };

export class CanvasStore extends Context.Service<
  CanvasStore,
  {
    readonly commit: (command: CanvasCommand) => Effect.Effect<ProjectEvent, Failure>;
    readonly restore: (projectId: string) => Effect.Effect<CanvasRestore | null, Failure>;
    readonly consume: <E, R>(
      consumerId: string,
      event: ProjectEvent,
      apply: (stored: ProjectEvent) => Effect.Effect<void, E, R>,
    ) => Effect.Effect<boolean, Failure | E, R>;
    readonly eventsAfter: (
      projectId: string,
      after: number,
      limit?: number,
    ) => Effect.Effect<readonly ProjectEvent[], Failure>;
    readonly messagesAfter: (
      projectId: string,
      after: number,
      limit?: number,
    ) => Effect.Effect<readonly CanvasMessage[], Failure>;
    readonly view: (key: ViewKey) => Effect.Effect<CanvasViewState | null, Failure>;
    readonly saveView: (input: CanvasViewState) => Effect.Effect<number, Failure>;
  }
>()("t3/canvas/CanvasStore") {}

const decodeCommand = Schema.decodeEffect(CanvasCommand);
const decodeView = Schema.decodeEffect(CanvasViewState);
const encodeSnapshot = Schema.encodeEffect(Schema.fromJsonString(CanvasSnapshot));
const encodeMessage = Schema.encodeEffect(Schema.fromJsonString(CanvasMessage));
const encodeEvent = Schema.encodeEffect(Schema.fromJsonString(ProjectEvent));
const encodeView = Schema.encodeEffect(Schema.fromJsonString(CanvasViewState));
const readSnapshot = Schema.decodeEffect(Schema.fromJsonString(CanvasSnapshot));
const readMessage = Schema.decodeEffect(Schema.fromJsonString(CanvasMessage));
const readEvent = Schema.decodeEffect(Schema.fromJsonString(ProjectEvent));
const readView = Schema.decodeEffect(Schema.fromJsonString(CanvasViewState));
const keyConflict = new CanvasConflict({ reason: "key" });
const stale = new CanvasConflict({ reason: "version" });

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const localId = yield* (yield* ServerEnvironment.ServerEnvironmentIdentity).getEnvironmentId;

  const snapshotFor = Effect.fn("CanvasStore.snapshotFor")(function* (projectId: string) {
    const [row] = yield* sql<{
      snapshot: string;
    }>`SELECT snapshot FROM canvas_projects WHERE project_id=${projectId}`;
    return row ? yield* readSnapshot(row.snapshot) : null;
  });

  const restore = Effect.fn("CanvasStore.restore")(function* (projectId: string) {
    const state = yield* snapshotFor(projectId);
    if (!state) return null;
    return {
      ...state,
      unverifiedAgentIds: state.tasks.flatMap((t) => (t.lease ? [t.lease.ownerId] : [])),
    };
  });

  // Only local projection writes belong in apply. An external effect cannot share this transaction.
  const consume = Effect.fn("CanvasStore.consume")(function* <E, R>(
    consumerId: string,
    event: ProjectEvent,
    apply: (stored: ProjectEvent) => Effect.Effect<void, E, R>,
  ) {
    const { projectId, sequence, idempotencyKey, version } = event;
    return yield* sql.withTransaction(
      Effect.gen(function* () {
        const [row] =
          yield* sql<Payload>`SELECT payload FROM canvas_events WHERE project_id=${projectId}
        AND sequence=${sequence} AND idempotency_key=${idempotencyKey}`;
        if (!row || version !== sequence) return yield* keyConflict;
        const [cursor] = yield* sql<{ sequence: number }>`SELECT sequence FROM canvas_consumers
        WHERE project_id=${projectId} AND consumer_id=${consumerId}`;
        const last = cursor?.sequence ?? 0;
        if (sequence <= last) return false;
        if (sequence !== last + 1) return yield* stale;
        yield* apply(yield* readEvent(row.payload));
        yield* sql`INSERT INTO canvas_consumers(project_id,consumer_id,sequence) VALUES(${projectId},${consumerId},${sequence})
        ON CONFLICT(project_id,consumer_id) DO UPDATE SET sequence=excluded.sequence`;
        return true;
      }),
    );
  });

  const commit = Effect.fn("CanvasStore.commit")(function* (input: CanvasCommand) {
    const command = yield* decodeCommand(input);
    const { projectId, version, idempotencyKey, change } = command;
    const digest = canonicalJsonDigest(command);
    return yield* sql.withTransaction(
      Effect.gen(function* () {
        const [prior] = yield* sql<Receipt>`SELECT digest,payload FROM canvas_events
        WHERE project_id=${projectId} AND idempotency_key=${idempotencyKey}`;
        if (prior) {
          if (prior.digest !== digest) return yield* keyConflict;
          return yield* readEvent(prior.payload);
        }
        const current = yield* snapshotFor(projectId);
        if ((current?.version ?? 0) !== version) return yield* stale;
        if (change.type === "project" && !current && change.value.parentPageId) {
          const parent = yield* snapshotFor(change.value.parentPageId);
          if (
            !parent?.project.pageKind ||
            !change.value.pageKind ||
            ["Archived", "Completed"].includes(parent.project.state)
          )
            return yield* new CanvasConflict({ reason: "reference" });
        }
        if (change.type === "vaultRef" && change.value.providerId === "nish-pages") {
          const page = yield* snapshotFor(change.value.sourceId);
          if (
            !page ||
            page.project.projectId === projectId ||
            (change.value.fileRefId !== undefined &&
              !page.files?.some((f) => f.refId === change.value.fileRefId)) ||
            page.project.pageKind !== change.value.kind
          )
            return yield* new CanvasConflict({ reason: "reference" });
        }
        const binding =
          change.type === "register"
            ? change
            : change.type === "delegateAgent"
              ? change.binding
              : change.type === "agent"
                ? change.value
                : null;
        if (binding && !current?.agents.some((a) => a.agentId === binding.agentId)) {
          if (binding.environmentId !== localId)
            return yield* new CanvasConflict({ reason: "reference" });
          const [thread] = yield* sql`SELECT 1 FROM orchestration_v2_projection_threads
          WHERE thread_id=${binding.threadId} AND deleted_at IS NULL`;
          if (!thread) return yield* new CanvasConflict({ reason: "reference" });
        }
        let existing: CanvasMessage | null = null;
        if (change.type === "message" || change.type === "delivery") {
          const id = change.type === "message" ? change.value.messageId : change.messageId;
          const [row] = yield* sql<Payload>`SELECT payload FROM canvas_messages
          WHERE project_id=${projectId} AND message_id=${id}`;
          if (row) existing = yield* readMessage(row.payload);
        }
        const now = yield* Clock.currentTimeMillis;
        const { state, event, message } = yield* decide(current, command, now, existing);
        const snapshot = yield* encodeSnapshot(state);
        yield* sql`INSERT INTO canvas_projects(project_id,snapshot) VALUES(${projectId},${snapshot})
        ON CONFLICT(project_id) DO UPDATE SET snapshot=excluded.snapshot`;
        if (message) {
          yield* sql`INSERT INTO canvas_messages(project_id,message_id,sequence,payload)
          VALUES(${projectId},${message.messageId},${event.sequence},${yield* encodeMessage(message)})
          ON CONFLICT(project_id,message_id) DO UPDATE SET payload=excluded.payload,sequence=excluded.sequence`;
        }
        yield* sql`INSERT INTO canvas_events(project_id,sequence,idempotency_key,digest,payload)
        VALUES(${projectId},${event.sequence},${idempotencyKey},${digest},${yield* encodeEvent(event)})`;
        return event;
      }),
    );
  });

  const eventsAfter = Effect.fn("CanvasStore.eventsAfter")(function* (
    projectId: string,
    after: number,
    limit = 100,
  ) {
    const rows = yield* sql<Payload>`SELECT payload FROM canvas_events WHERE project_id=${projectId}
      AND sequence>${after} ORDER BY sequence LIMIT ${Math.min(500, Math.max(1, limit))}`;
    return yield* Effect.forEach(rows, (row) => readEvent(row.payload));
  });
  const messagesAfter = Effect.fn("CanvasStore.messagesAfter")(function* (
    projectId: string,
    after: number,
    limit = 100,
  ) {
    const rows =
      yield* sql<Payload>`SELECT payload FROM canvas_messages WHERE project_id=${projectId}
      AND sequence>${after} ORDER BY sequence LIMIT ${Math.min(500, Math.max(1, limit))}`;
    return yield* Effect.forEach(rows, (row) => readMessage(row.payload));
  });
  const view = Effect.fn("CanvasStore.view")(function* ({ projectId, userId, deviceId }: ViewKey) {
    const [row] = yield* sql<Payload>`SELECT payload FROM canvas_views
      WHERE project_id=${projectId} AND user_id=${userId} AND device_id=${deviceId}
      ORDER BY version DESC LIMIT 1`;
    return row ? yield* readView(row.payload) : null;
  });
  const saveView = Effect.fn("CanvasStore.saveView")(function* (input: CanvasViewState) {
    const value = yield* decodeView(input);
    const { projectId, userId, deviceId, idempotencyKey, version } = value;
    const digest = canonicalJsonDigest(value);
    return yield* sql.withTransaction(
      Effect.gen(function* () {
        const [prior] = yield* sql<{
          version: number;
          digest: string;
        }>`SELECT version,digest FROM canvas_views
        WHERE project_id=${projectId} AND user_id=${userId} AND device_id=${deviceId} AND idempotency_key=${idempotencyKey}`;
        if (prior) {
          if (digest !== prior.digest) return yield* keyConflict;
          return prior.version;
        }
        const [project] = yield* sql`SELECT 1 FROM canvas_projects WHERE project_id=${projectId}`;
        if (!project) return yield* new CanvasConflict({ reason: "missing" });
        const latest = yield* view(value);
        if ((latest?.version ?? 0) !== version) return yield* stale;
        // Keep old receipts without retaining the user's entire selection and camera history.
        if (latest)
          yield* sql`UPDATE canvas_views SET payload=NULL
        WHERE project_id=${projectId} AND user_id=${userId} AND device_id=${deviceId} AND version=${version}`;
        const next = version + 1;
        yield* sql`INSERT INTO canvas_views(project_id,user_id,device_id,version,idempotency_key,digest,payload)
        VALUES(${projectId},${userId},${deviceId},${next},${idempotencyKey},${digest},${yield* encodeView({ ...value, version: next })})`;
        return next;
      }),
    );
  });

  return CanvasStore.of({ commit, restore, consume, eventsAfter, messagesAfter, view, saveView });
});
export const layer = Layer.effect(CanvasStore, make);
