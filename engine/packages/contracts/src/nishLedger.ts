import * as Schema from "effect/Schema";
import { NonNegativeInt, ProjectId, RunId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ProviderInstanceId } from "./providerInstance.ts";

/**
 * NISH's ledger: what the chats on this device already recorded, read across all of them. It stores nothing.
 * `files` lists every file an agent wrote or handed over and every file the user sent; `usage` lists what each
 * reply cost, so an account, a project or one chat can be added up.
 */
export const NishLedgerRequest = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("files"),
    projectId: Schema.optional(ProjectId),
    threadId: Schema.optional(ThreadId),
  }),
  Schema.Struct({
    type: Schema.Literal("usage"),
    since: TrimmedNonEmptyString,
    until: TrimmedNonEmptyString,
  }),
]);
export type NishLedgerRequest = typeof NishLedgerRequest.Type;

export const NishLedgerFile = Schema.Struct({
  /** Relative to `root` when the file is inside it, absolute otherwise. */
  path: Schema.NonEmptyString,
  root: Schema.NullOr(Schema.String),
  threadId: ThreadId,
  projectId: Schema.NullOr(ProjectId),
  runId: Schema.NullOr(RunId),
  /** The reply that names the file, to go back to it. */
  messageId: Schema.NullOr(Schema.String),
  /** Words of that reply, to land on the right place in it. */
  quote: Schema.NullOr(Schema.String),
  at: Schema.String,
  from: Schema.Literals(["agent", "user"]),
  change: Schema.Literals(["added", "modified", "deleted", "named", "sent"]),
  /** The agent put the file in its reply rather than only touching it on the way. */
  handedOver: Schema.Boolean,
  additions: NonNegativeInt,
  deletions: NonNegativeInt,
  providerInstanceId: Schema.NullOr(ProviderInstanceId),
  model: Schema.NullOr(Schema.String),
  attachmentId: Schema.optional(Schema.String),
  mimeType: Schema.optional(Schema.String),
  /** Absent when the file is no longer there. */
  sizeBytes: Schema.optional(NonNegativeInt),
});
export type NishLedgerFile = typeof NishLedgerFile.Type;

export const NishLedgerTurn = Schema.Struct({
  threadId: ThreadId,
  projectId: Schema.NullOr(ProjectId),
  runId: RunId,
  providerInstanceId: Schema.NullOr(ProviderInstanceId),
  model: Schema.NullOr(Schema.String),
  at: Schema.String,
  durationMs: NonNegativeInt,
  status: Schema.String,
  /** False when the provider reported no tokens for the reply, so a zero is not a real zero. */
  reported: Schema.Boolean,
  /** Read fresh: neither cached nor written to the cache. */
  inputTokens: NonNegativeInt,
  cachedInputTokens: NonNegativeInt,
  cacheCreationTokens: NonNegativeInt,
  outputTokens: NonNegativeInt,
  /** Part of `outputTokens`. */
  reasoningTokens: NonNegativeInt,
  /** The provider's own helpers and summaries, beyond the main agent. */
  helperTokens: NonNegativeInt,
  commands: NonNegativeInt,
  edits: NonNegativeInt,
  searches: NonNegativeInt,
  tools: NonNegativeInt,
});
export type NishLedgerTurn = typeof NishLedgerTurn.Type;

export const NishLedgerResult = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("files"),
    files: Schema.Array(NishLedgerFile),
    truncated: Schema.Boolean,
  }),
  Schema.Struct({
    type: Schema.Literal("usage"),
    turns: Schema.Array(NishLedgerTurn),
    truncated: Schema.Boolean,
  }),
]);
export type NishLedgerResult = typeof NishLedgerResult.Type;

export class NishLedgerError extends Schema.TaggedError<NishLedgerError>()("NishLedgerError", {
  reason: Schema.String,
}) {}
