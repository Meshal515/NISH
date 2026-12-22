import {
  type CanvasRequest,
  CanvasRequestError,
  type CanvasResult,
  CanvasSummary,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as CanvasStore from "./CanvasStore.ts";
import { CanvasConflict, newCanvasProject } from "./invariants.ts";

import { readLinks } from "./links.ts";
import { readLive } from "./live.ts";
import type { Upload } from "./files.ts";
const summary = Schema.decodeUnknownEffect(CanvasSummary);
export const makeWorkspace = Effect.fn("Canvas.makeWorkspace")(function* (
  userId: string,
  upload?: Upload,
) {
  const sql = yield* SqlClient.SqlClient;
  const store = yield* CanvasStore.CanvasStore.pipe(Effect.provide(CanvasStore.layer));
  const handle = Effect.fn("Canvas.handle")(function* (input: CanvasRequest) {
    if (input.type === "list") {
      const rows = yield* sql<{
        pinned: number;
        attachments: string;
      }>`SELECT p.project_id AS projectId,
 json_extract(snapshot,'$.project.pageKind') AS pageKind,
 (SELECT json_group_array(json_object('name', json_extract(f.value,'$.attachment.name'),'refId',json_extract(f.value,'$.refId')))
 FROM json_each(snapshot,'$.files') f WHERE ${input.library ? 1 : 0}) AS attachments,
 json_extract(snapshot,'$.project.parentPageId') AS parentPageId,
 json_extract(snapshot,'$.project.title') AS title, json_extract(snapshot,'$.project.state') AS state,
 coalesce(json_extract(snapshot,'$.project.pinned'),0) AS pinned,
 json_array_length(snapshot,'$.nodes') AS count, json_extract(snapshot,'$.version') AS version,
 json_extract(e.payload,'$.occurredAt') AS updated FROM canvas_projects p
 JOIN canvas_events e ON e.project_id=p.project_id AND e.sequence=json_extract(snapshot,'$.version')
 WHERE (json_extract(snapshot,'$.project.pageKind') IS NOT NULL)=${input.library ? 1 : 0}
 AND (${input.library ? 1 : 0}=0 OR EXISTS (SELECT 1 FROM canvas_events first
 WHERE first.project_id=p.project_id AND first.sequence=1 AND json_extract(first.payload,'$.actor.userId')=${userId}))
 ORDER BY pinned DESC,updated DESC,p.project_id`;
      const projects = yield* Effect.forEach(rows, (row) =>
        summary({ ...row, attachments: JSON.parse(row.attachments), pinned: row.pinned === 1 }),
      );
      return { type: "list", projects } as const;
    }
    if (input.type === "links") return yield* readLinks(userId, sql);
    const { projectId, deviceId } = input;
    if (input.type === "live") return yield* sql.withTransaction(readLive(projectId, sql));
    const ids = [projectId];
    if (input.type === "create" && input.parentPageId) ids.push(input.parentPageId);
    if (
      input.type === "edit" &&
      input.change.type === "vaultRef" &&
      input.change.value.providerId === "nish-pages"
    )
      ids.push(input.change.value.sourceId);
    const [foreign] =
      yield* sql`SELECT 1 FROM canvas_projects p JOIN canvas_events e ON p.project_id=e.project_id AND e.sequence=1
      WHERE p.project_id IN ${sql.in(ids)}
      AND json_extract(snapshot,'$.project.pageKind') IS NOT NULL
      AND json_extract(e.payload,'$.actor.userId') IS NOT ${userId} LIMIT 1`;
    if (foreign) return yield* new CanvasConflict({ reason: "missing" });
    if (input.type === "view") {
      const version = yield* store.saveView({ ...input, userId });
      return { type: "view", version } as const;
    }
    if (input.type !== "open") {
      if (input.type === "create" && input.version !== 0)
        return yield* new CanvasConflict({ reason: "version" });
      const change =
        input.type === "create"
          ? {
              type: "project" as const,
              value: {
                ...newCanvasProject(projectId, input.title),
                ...(input.pageKind ? { pageKind: input.pageKind } : {}),
                ...(input.parentPageId ? { parentPageId: input.parentPageId } : {}),
              },
            }
          : input.change;
      if (change.type === "shelve") {
        const board = yield* store.restore(projectId);
        if (!board) return yield* new CanvasConflict({ reason: "missing" });
        yield* store.commit({
          projectId,
          version: input.version,
          idempotencyKey: input.idempotencyKey,
          actor: { type: "user", userId },
          change: {
            type: "project",
            value: { ...board.project, state: change.deleted ? "Archived" : "Active" },
          },
        });
      } else if (change.type === "upload") {
        if (input.type !== "edit") return yield* new CanvasConflict({ reason: "unauthorized" });
        if (!upload) return yield* new CanvasConflict({ reason: "unauthorized" });
        yield* upload(store, userId, input, change);
      } else
        yield* store.commit({
          projectId,
          version: input.version,
          idempotencyKey: input.idempotencyKey,
          actor: { type: "user", userId },
          change,
        });
    }
    const workspace = yield* store.restore(projectId);
    if (!workspace) return yield* new CanvasConflict({ reason: "missing" });
    const view = yield* store.view({ projectId, deviceId, userId });
    return { type: "open", workspace, view } as const;
  });
  return (input: CanvasRequest): Effect.Effect<CanvasResult, CanvasRequestError> =>
    handle(input).pipe(
      Effect.mapError(
        (e) =>
          new CanvasRequestError({ reason: e._tag === "CanvasConflict" ? e.reason : "storage" }),
      ),
    );
});
