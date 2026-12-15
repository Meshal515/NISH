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

const summary = Schema.decodeUnknownEffect(CanvasSummary);
export const makeWorkspace = Effect.fn("Canvas.makeWorkspace")(function* (userId: string) {
  const sql = yield* SqlClient.SqlClient;
  const store = yield* CanvasStore.CanvasStore.pipe(Effect.provide(CanvasStore.layer));
  const handle = Effect.fn("Canvas.handle")(function* (input: CanvasRequest) {
    if (input.type === "list") {
      const rows = yield* sql<{ pinned: number }>`SELECT p.project_id AS projectId,
 json_extract(snapshot,'$.project.title') AS title, json_extract(snapshot,'$.project.state') AS state,
 coalesce(json_extract(snapshot,'$.project.pinned'),0) AS pinned,
 json_array_length(snapshot,'$.nodes') AS count, json_extract(snapshot,'$.version') AS version,
 json_extract(e.payload,'$.occurredAt') AS updated FROM canvas_projects p
 JOIN canvas_events e ON e.project_id=p.project_id AND e.sequence=json_extract(snapshot,'$.version')
 ORDER BY pinned DESC,updated DESC,p.project_id`;
      const projects = yield* Effect.forEach(rows, (row) =>
        summary({ ...row, pinned: row.pinned === 1 }),
      );
      return { type: "list", projects } as const;
    }
    const { projectId, deviceId } = input;
    if (input.type === "view") {
      const version = yield* store.saveView({ ...input, userId });
      return { type: "view", version } as const;
    }
    if (input.type !== "open") {
      if (input.type === "create" && input.version !== 0)
        return yield* new CanvasConflict({ reason: "version" });
      yield* store.commit({
        projectId,
        version: input.version,
        idempotencyKey: input.idempotencyKey,
        actor: { type: "user", userId },
        change:
          input.type === "create"
            ? { type: "project", value: newCanvasProject(projectId, input.title) }
            : input.change,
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
