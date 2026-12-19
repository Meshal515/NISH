import * as S from "effect/Schema";
import { NonNegativeInt, TrimmedNonEmptyString as Id } from "./baseSchemas.ts";

const scope = Id.check(S.isPattern(/^(user|(thread|project|canvas|agent|doc):.+)$/));
const revision = { version: NonNegativeInt, idempotencyKey: Id };
const body = S.String.check(S.isMaxLength(3200));
const mode = S.Literals(["manual", "suggest", "auto"]);
export const VaultPolicy = S.Struct({
  provider: Id,
  scope,
  read: S.Boolean,
  images: S.optionalKey(S.Boolean),
  // Explicit opt-in: allowing model-initiated lookup is not consent to attach facts to turns.
  recall: S.optionalKey(S.Boolean),
  write: mode,
  version: NonNegativeInt,
});
export type VaultPolicy = typeof VaultPolicy.Type;
const op = S.Literals(["save", "remove", "merge", "conflict"]);
const fields = { id: Id, scope, text: body, link: S.optionalKey(Id) };
export const MemoryRecord = S.Struct({
  ...fields,
  version: NonNegativeInt,
  author: Id,
  source: Id,
  updated: NonNegativeInt,
  explicit: S.Boolean,
  pinned: S.Boolean,
  deleted: S.Boolean,
  proposal: S.optionalKey(S.Struct({ op, text: body, link: S.optionalKey(Id) })),
});
export type MemoryRecord = typeof MemoryRecord.Type;
export const MemoryChange = S.Struct({
  ...fields,
  ...revision,
  op: S.Literals(["save", "remove", "merge", "conflict", "pin", "accept", "reject", "undo"]),
});
export type MemoryChange = typeof MemoryChange.Type;
export const VaultRequest = S.Union([
  S.Struct({
    type: S.Literal("query"),
    query: S.String,
    history: S.optionalKey(Id),
    offset: S.optionalKey(NonNegativeInt),
  }),
  S.Struct({ type: S.Literal("policy"), ...VaultPolicy.fields, ...revision }),
  S.Struct({ type: S.Literal("memory"), ...MemoryChange.fields }),
]);
export type VaultRequest = typeof VaultRequest.Type;
export const VaultResult = S.Struct({
  items: S.Array(MemoryRecord),
  policies: S.Array(VaultPolicy),
});
export type VaultResult = typeof VaultResult.Type;
export class VaultError extends S.TaggedError<VaultError>()("VaultError", {
  reason: S.Literals(["conflict", "denied", "sensitive", "storage"]),
}) {}
