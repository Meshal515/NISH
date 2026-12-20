import * as Schema from "effect/Schema";
import { RunId } from "./baseSchemas.ts";

export class NishTurnQuotaError extends Schema.TaggedError<NishTurnQuotaError>()(
  "NishTurnQuotaError",
  {
    message: Schema.String,
  },
) {}

export const NishTurnQuotaRequest = Schema.Struct({
  runId: RunId,
});
export type NishTurnQuotaRequest = typeof NishTurnQuotaRequest.Type;

export const NishTurnQuotaWindow = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literals(["session", "weekly", "monthly", "other"]),
  label: Schema.String,
  windowDurationMins: Schema.optional(Schema.Number),
  beforeUsedPercent: Schema.NullOr(Schema.Number),
  afterUsedPercent: Schema.NullOr(Schema.Number),
  consumedPercent: Schema.NullOr(Schema.Number),
  remainingPercent: Schema.NullOr(Schema.Number),
  resetsAt: Schema.optional(Schema.String),
  resetDuringTurn: Schema.Boolean,
});
export type NishTurnQuotaWindow = typeof NishTurnQuotaWindow.Type;

export const NishTurnQuotaResult = Schema.Struct({
  runId: RunId,
  available: Schema.Boolean,
  beforeCheckedAt: Schema.NullOr(Schema.String),
  afterCheckedAt: Schema.NullOr(Schema.String),
  windows: Schema.Array(NishTurnQuotaWindow),
});
export type NishTurnQuotaResult = typeof NishTurnQuotaResult.Type;
