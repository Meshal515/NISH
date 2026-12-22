import {
  CommandId,
  MessageId,
  ModelSelection,
  ThreadId,
  UploadChatImageAttachment,
  type ProjectId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as SqlClient from "effect/sql/SqlClient";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- A synchronous constant-time comparison of the app's key.
import * as NodeCrypto from "node:crypto";

import { persistChatAttachments } from "../assets/persistChatAttachments.ts";
import { describe } from "../canvas/live.ts";
import * as ServerConfig from "../config.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { orbChoices, orbSelection } from "./choices.ts";

/**
 * NISH's floating circle on the phone. It stands over other apps, where the page sleeps, so the phone's app asks the
 * engine itself: which chat the person is in, what its agent does and says now, and here is what the person said.
 * Only the app that started this engine knows the key.
 */
export const ORB_PATH = "/nish/orb";
const KEY_HEADER = "x-nish-orb";
/** More than anyone reads over another app; the whole answer is in the chat. */
const WORDS = 700;

const ask = Schema.Struct({
  text: Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(12_000)),
  threadId: Schema.optionalKey(ThreadId),
  /** The app's own id for this message, so a repeated request is one message. */
  id: Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(80)),
  images: Schema.optionalKey(Schema.Array(UploadChatImageAttachment).check(Schema.isMaxLength(4))),
  /** Picked beside the logo: this message, and the chat after it, go to that account and model. */
  choice: Schema.optionalKey(
    Schema.Struct({
      account: Schema.String,
      model: Schema.String,
      effort: Schema.optionalKey(Schema.String),
    }),
  ),
});
const decodeSelection = Schema.decodeUnknownOption(Schema.fromJsonString(ModelSelection));

type Row = {
  threadId: string;
  projectId: string;
  title: string;
  driver: string | null;
  model: string | null;
  instanceId: string | null;
  selection: string | null;
};

/** The chat named, or the one the person wrote in last. Never a sub-agent's: the person does not talk to those. */
const chat = Effect.fn("NishOrb.chat")(function* (wanted: string | null) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<Row>`
    SELECT t.thread_id AS threadId, json_extract(t.payload_json,'$.projectId') AS projectId,
      json_extract(t.payload_json,'$.title') AS title,
      json_extract(t.payload_json,'$.modelSelection.instanceId') AS instanceId,
      json_extract(t.payload_json,'$.modelSelection.model') AS model,
      json_extract(t.payload_json,'$.modelSelection') AS selection,
      (SELECT r.provider FROM orchestration_v2_projection_runs r WHERE r.thread_id=t.thread_id
        ORDER BY r.ordinal DESC LIMIT 1) AS driver
    FROM orchestration_v2_projection_threads t
    WHERE t.deleted_at IS NULL AND t.archived_at IS NULL
      AND coalesce(json_extract(t.payload_json,'$.lineage.relationshipToParent'),'')<>'subagent'
      AND (t.thread_id=${wanted} OR ${wanted === null ? 1 : 0})
    ORDER BY coalesce((SELECT max(m.created_at) FROM orchestration_v2_projection_messages m
        WHERE m.thread_id=t.thread_id AND m.role='user'
          AND json_extract(m.payload_json,'$.createdBy')='user'),'') DESC, t.thread_id
    LIMIT 1`;
  return row ?? null;
});

/** What the circle shows: the work going on now and the latest words, also while they are still being written. */
export const readOrb = Effect.fn("NishOrb.read")(function* (wanted: string | null) {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* chat(wanted);
  if (!row) return { chat: null, work: null, words: null };
  const [run] = yield* sql<{ runId: string; status: string }>`
    SELECT run_id AS runId, status FROM orchestration_v2_projection_runs
    WHERE thread_id=${row.threadId} ORDER BY ordinal DESC LIMIT 1`;
  const live =
    run !== undefined && ["preparing", "starting", "running", "waiting"].includes(run.status);
  const [step] = live
    ? yield* sql<{ type: string; detail: string | null }>`
        SELECT type, CASE WHEN type='dynamic_tool' THEN substr(json_extract(payload_json,'$.toolName'),1,100)
          WHEN type='command_execution' THEN substr(json_extract(payload_json,'$.input'),1,128) ELSE '' END AS detail
        FROM orchestration_v2_projection_turn_items
        WHERE thread_id=${row.threadId} AND run_id=${run.runId} AND status IN ('pending','running','waiting')
          AND type NOT IN ('user_message','notification','system_notice')
        ORDER BY updated_at DESC, ordinal DESC LIMIT 1`
    : [];
  const [said] = yield* sql<{ id: string; text: string; streaming: number; runId: string | null }>`
    SELECT message_id AS id, streaming, json_extract(payload_json,'$.runId') AS runId,
      substr(json_extract(payload_json,'$.text'),-${WORDS}) AS text
    FROM orchestration_v2_projection_messages
    WHERE thread_id=${row.threadId} AND role='assistant'
      AND trim(coalesce(json_extract(payload_json,'$.text'),''))<>''
    ORDER BY created_at DESC, message_id DESC LIMIT 1`;
  return {
    chat: {
      id: row.threadId,
      title: row.title,
      driver: row.driver ?? row.instanceId,
      model: row.model,
      account: row.instanceId,
    },
    // Between two steps an agent is thinking about the next one.
    work: live ? (step ? describe(step.type, step.detail ?? "") : "thinking") : null,
    failed: run?.status === "failed",
    words: said
      ? {
          id: said.id,
          text: said.text,
          writing: said.streaming === 1,
          // Words of an earlier turn are not an answer to what was just said.
          now: said.runId === null || said.runId === run?.runId,
        }
      : null,
  };
});

const same = (given: string | undefined, key: string) => {
  const digest = (value: string) => NodeCrypto.createHash("sha256").update(value).digest();
  return given !== undefined && NodeCrypto.timingSafeEqual(digest(given), digest(key));
};
/** 404 for anyone but the app: the route does not say it is here. */
const guarded = <E, R>(answer: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const request = yield* HttpServerRequest.HttpServerRequest;
    const key = config.desktopReadinessSecret;
    if (!key || !same(request.headers[KEY_HEADER], key))
      return HttpServerResponse.empty({ status: 404 });
    return yield* answer;
  });

const wantedIn = (url: string) => new URL(url, "http://phone").searchParams.get("thread");

const read = HttpRouter.add(
  "GET",
  ORB_PATH,
  guarded(
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      return HttpServerResponse.jsonUnsafe(yield* readOrb(wantedIn(request.url)));
    }).pipe(Effect.catch(() => Effect.succeed(HttpServerResponse.empty({ status: 503 })))),
  ),
);

const choices = HttpRouter.add(
  "GET",
  `${ORB_PATH}/choices` as const,
  guarded(
    Effect.gen(function* () {
      const registry = yield* ProviderRegistry.ProviderRegistry;
      return HttpServerResponse.jsonUnsafe(orbChoices(yield* registry.getProviders));
    }),
  ),
);

const say = HttpRouter.add(
  "POST",
  ORB_PATH,
  guarded(
    Effect.gen(function* () {
      const input = yield* HttpServerRequest.schemaBodyJson(ask);
      const threads = yield* ThreadManagement.ThreadManagementService;
      const target = yield* chat(input.threadId ?? null);
      if (!target) return HttpServerResponse.empty({ status: 409 });
      const registry = yield* ProviderRegistry.ProviderRegistry;
      const picked = input.choice
        ? orbSelection(
            yield* registry.getProviders,
            input.choice,
            Option.getOrNull(decodeSelection(target.selection)),
          )
        : null;
      if (input.choice && !picked) return HttpServerResponse.empty({ status: 410 });
      const threadId = ThreadId.make(target.threadId);
      const messageId = MessageId.make("nish-orb:" + input.id);
      const attachments = yield* persistChatAttachments({
        threadId,
        messageId,
        attachments: input.images ?? [],
      });
      const sent = yield* threads.sendToThread({
        projectId: target.projectId as ProjectId,
        threadId,
        commandId: CommandId.make("nish-orb:" + input.id),
        messageId,
        text: input.text,
        attachments,
        ...(picked ? { modelSelection: picked } : {}),
        // Said while it works: it hears it now, not after.
        mode: "auto",
        createdBy: "user",
        creationSource: "mobile",
      });
      return HttpServerResponse.jsonUnsafe({ threadId: target.threadId, delivery: sent.delivery });
    }).pipe(
      Effect.catchTag("SchemaError", () =>
        Effect.succeed(HttpServerResponse.empty({ status: 400 })),
      ),
      // Said once in the log: the phone only knows that it did not go.
      Effect.tapError((cause) =>
        Effect.logWarning("The circle's message was not sent.", { cause }),
      ),
      Effect.catch(() => Effect.succeed(HttpServerResponse.empty({ status: 503 }))),
    ),
  ),
);

/** "Stop": the turn ends now, as with the button in the chat. */
const stop = HttpRouter.add(
  "POST",
  `${ORB_PATH}/stop` as const,
  guarded(
    Effect.gen(function* () {
      const input = yield* HttpServerRequest.schemaBodyJson(
        Schema.Struct({ threadId: Schema.optionalKey(ThreadId) }),
      );
      const threads = yield* ThreadManagement.ThreadManagementService;
      const target = yield* chat(input.threadId ?? null);
      if (!target) return HttpServerResponse.empty({ status: 409 });
      const threadId = ThreadId.make(target.threadId);
      const result = yield* threads.interruptThread({
        projectId: target.projectId as ProjectId,
        threadId,
        commandId: CommandId.make("nish-orb-stop:" + NodeCrypto.randomUUID()),
      });
      return HttpServerResponse.jsonUnsafe({ threadId, stopped: result.type });
    }).pipe(Effect.catch(() => Effect.succeed(HttpServerResponse.empty({ status: 503 })))),
  ),
);

export const layer = Layer.mergeAll(read, choices, say, stop);
export const orbKeyHeader = KEY_HEADER;
