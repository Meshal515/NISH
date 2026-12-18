import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

/**
 * NISH Freedom (docs/nish/FREEDOM.md): the person's own copy of NISH and the changes a model asks to make to NISH
 * itself. A model only asks (an MCP tool records a request); a request runs only when the person approves it here,
 * from NISH's own screen, and it runs exactly as recorded. Nothing a model writes can approve one.
 */
export const NishFreedomAction = Schema.Literals([
  "enable",
  "apply",
  "returnToOfficial",
  "restore",
  "update",
  "sync",
  "setRemote",
  "share",
]);
export type NishFreedomAction = typeof NishFreedomAction.Type;

export const NishFreedomRequestRecord = Schema.Struct({
  id: TrimmedNonEmptyString,
  action: NishFreedomAction,
  /** What will happen, in the model's words, shown to the person before they decide. */
  summary: Schema.String,
  /** The exact arguments the server will use. Fixed when asked; approving cannot change them. */
  args: Schema.Record(Schema.String, Schema.String),
  askedAt: Schema.String,
  askedBy: Schema.NullOr(Schema.String),
});
export type NishFreedomRequestRecord = typeof NishFreedomRequestRecord.Type;

/**
 * What Freedom did, newest first: a model's reversible change in full access runs at once and is reported here, as
 * is anything the person approved. `undo` is what the screen's undo button does, if anything.
 */
export const NishFreedomDoneRecord = Schema.Struct({
  id: TrimmedNonEmptyString,
  action: NishFreedomAction,
  summary: Schema.String,
  args: Schema.Record(Schema.String, Schema.String),
  /** The result, in plain words. */
  result: Schema.String,
  at: Schema.String,
  /** The model that asked, as "model (provider instance)", when a model did. */
  by: Schema.NullOr(Schema.String),
  undo: Schema.Literals(["available", "used", "none"]),
});
export type NishFreedomDoneRecord = typeof NishFreedomDoneRecord.Type;

export const NishFreedomStatus = Schema.Struct({
  source: Schema.Struct({
    enabled: Schema.Boolean,
    branch: Schema.NullOr(Schema.String),
    head: Schema.NullOr(Schema.String),
    baseVersion: Schema.NullOr(Schema.String),
    dirty: Schema.Boolean,
    personalRemote: Schema.NullOr(Schema.String),
    ownCommits: Schema.Number,
  }),
  engine: Schema.Struct({
    runningOwnBuild: Schema.Boolean,
    active: Schema.NullOr(Schema.String),
    setAside: Schema.NullOr(
      Schema.Struct({ engine: Schema.String, reason: Schema.String, at: Schema.String }),
    ),
  }),
  /** The commit the running engine was built from, when the build recorded it. */
  buildCommit: Schema.NullOr(Schema.String),
  pending: Schema.Array(NishFreedomRequestRecord),
  done: Schema.Array(NishFreedomDoneRecord),
});
export type NishFreedomStatus = typeof NishFreedomStatus.Type;

export const NishFreedomRpcRequest = Schema.Union([
  Schema.Struct({ type: Schema.Literal("status") }),
  Schema.Struct({ type: Schema.Literal("approve"), requestId: TrimmedNonEmptyString }),
  Schema.Struct({ type: Schema.Literal("deny"), requestId: TrimmedNonEmptyString }),
  Schema.Struct({ type: Schema.Literal("backup") }),
  Schema.Struct({ type: Schema.Literal("undo"), entryId: TrimmedNonEmptyString }),
]);
export type NishFreedomRpcRequest = typeof NishFreedomRpcRequest.Type;

export const NishFreedomRpcResult = Schema.Struct({
  status: NishFreedomStatus,
  /** What the last action did, in plain words. */
  done: Schema.NullOr(Schema.String),
});
export type NishFreedomRpcResult = typeof NishFreedomRpcResult.Type;

export class NishFreedomError extends Schema.TaggedError<NishFreedomError>()("NishFreedomError", {
  reason: Schema.String,
}) {}
