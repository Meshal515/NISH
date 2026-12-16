// oxlint-disable-next-line effecttsgo/node-builtin-import -- Incremental hash avoids buffering a full attachment.
import * as NodeCrypto from "node:crypto";
import { canonicalJsonDigest, type CanvasRequest } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Stream from "effect/Stream";
import {
  attachmentIsPendingUpload,
  claimPendingAttachments,
  releaseClaimedAttachments,
} from "../orchestration-v2/AttachmentClaims.ts";
import { CanvasConflict } from "./invariants.ts";
import type { CanvasStore } from "./CanvasStore.ts";
type Edit = Extract<CanvasRequest, { type: "edit" }>;
type Args = [
  store: CanvasStore["Service"],
  userId: string,
  input: Edit,
  change: Extract<Edit["change"], { type: "upload" }>,
];
export type Upload = (...args: Args) => Effect.Effect<void, CanvasConflict>;
const invalid = new CanvasConflict({ reason: "reference" });
export const uploadFile = Effect.fn("Canvas.attach")(
  function* (...[store, userId, input, change]: Args) {
    const { projectId, version, idempotencyKey } = input;
    const actor = { type: "user", userId } as const;
    if (
      !attachmentIsPendingUpload(change.attachment) ||
      !["file", "image"].includes(change.attachment.type)
    )
      return yield* invalid;
    const current = yield* store.restore(projectId);
    if (!current) return yield* invalid;
    const files = current.files ?? [];
    const receipt = canonicalJsonDigest(change);
    const prior = files.find((f) => f.refId === change.refId);
    if (prior) {
      if (prior.receipt !== receipt) return yield* invalid;
      yield* store.commit({
        projectId,
        version,
        idempotencyKey,
        actor,
        change: { type: "asset", value: prior },
      });
      return;
    }
    if (current.version !== version) return yield* new CanvasConflict({ reason: "version" });
    const fs = yield* FileSystem.FileSystem;
    const claim = yield* claimPendingAttachments({
      threadId: "canvas-" + projectId,
      attachments: [change.attachment],
    });
    const cleanup = releaseClaimedAttachments(claim.claimedPaths);
    yield* Effect.gen(function* () {
      const [attachment] = claim.attachments,
        [path] = claim.claimedPaths;
      if (!attachment || !path) return yield* invalid;
      const hash = NodeCrypto.createHash("sha256");
      yield* Stream.runForEach(fs.stream(path), (bytes) =>
        Effect.sync(() => {
          hash.update(bytes);
        }),
      );
      const digest = hash.digest("hex");
      const existing = files.find(
        (f) =>
          f.digest === digest &&
          f.attachment.type === attachment.type &&
          f.attachment.mimeType === attachment.mimeType,
      );
      const value = {
        refId: change.refId,
        receipt,
        digest,
        attachment: existing?.attachment ?? attachment,
      };
      yield* store.commit({
        projectId,
        version,
        idempotencyKey,
        actor,
        change: { type: "asset", value },
      });
      if (existing) yield* cleanup;
    }).pipe(Effect.onError(() => cleanup));
  },
  Effect.mapError(() => invalid),
);
