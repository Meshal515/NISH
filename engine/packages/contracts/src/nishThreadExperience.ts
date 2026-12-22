import * as Schema from "effect/Schema";

import { ThreadId } from "./baseSchemas.ts";

const StableKey = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9_-]{0,47}$/));
const Label = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(160));
const Content = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1600));
const Revision = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const Title = Schema.Struct({ id: StableKey, label: Label });

const ExperienceBlock = Schema.Union([
  Schema.Struct({ ...Title.fields, kind: Schema.Literal("heading") }),
  Schema.Struct({ ...Title.fields, kind: Schema.Literal("text"), content: Content }),
  Schema.Struct({
    ...Title.fields,
    kind: Schema.Literal("input"),
    hint: Schema.optionalKey(Label),
  }),
  Schema.Struct({ ...Title.fields, kind: Schema.Literal("toggle") }),
  Schema.Struct({
    ...Title.fields,
    kind: Schema.Literal("choice"),
    choices: Schema.Array(Title).check(Schema.isMinLength(2), Schema.isMaxLength(12)),
  }),
]);

const ExperienceCommand = Schema.Struct({
  id: StableKey,
  label: Label,
  kind: Schema.Literal("stage_prompt"),
  prompt: Content,
  inputs: Schema.Array(StableKey).check(Schema.isMaxLength(8)),
});

/** A native document and scoped commands. No scripts, raw HTML, URLs or file access. */
export const NishThreadExperienceDefinition = Schema.Struct({
  version: Schema.Literal(1),
  title: Label,
  description: Schema.optionalKey(Content),
  blocks: Schema.Array(ExperienceBlock).check(Schema.isMinLength(1), Schema.isMaxLength(32)),
  commands: Schema.optionalKey(Schema.Array(ExperienceCommand).check(Schema.isMaxLength(8))),
});
export type NishThreadExperienceDefinition = typeof NishThreadExperienceDefinition.Type;

const ResponseValue = Schema.Union([Schema.Boolean, Schema.String.check(Schema.isMaxLength(1000))]);
const NullableResponseValue = Schema.NullOr(ResponseValue);

const ExperienceVersion = Schema.Struct({
  revision: Revision,
  definition: Schema.NullOr(NishThreadExperienceDefinition),
  source: Schema.Literals(["model", "restore"]),
});
export type NishThreadExperienceVersion = typeof ExperienceVersion.Type;

export const NishThreadExperienceView = Schema.Struct({
  current: ExperienceVersion,
  history: Schema.Array(Schema.Struct({ revision: Revision, label: Label })),
  responses: Schema.Record(StableKey, ResponseValue),
});
export type NishThreadExperienceView = typeof NishThreadExperienceView.Type;

export const NishThreadExperienceRpcRequest = Schema.Union([
  Schema.Struct({ type: Schema.Literal("read"), threadId: ThreadId }),
  Schema.Struct({
    type: Schema.Literal("respond"),
    threadId: ThreadId,
    baseRevision: Revision,
    blockId: StableKey,
    previous: NullableResponseValue,
    value: NullableResponseValue,
  }),
  Schema.Struct({
    type: Schema.Literal("restore"),
    threadId: ThreadId,
    baseRevision: Revision,
    targetRevision: Revision,
  }),
]);
export type NishThreadExperienceRpcRequest = typeof NishThreadExperienceRpcRequest.Type;

export class NishThreadExperienceError extends Schema.TaggedError<NishThreadExperienceError>()(
  "NishThreadExperienceError",
  { reason: Schema.String },
) {}
