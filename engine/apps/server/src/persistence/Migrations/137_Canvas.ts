import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE canvas_projects (
    project_id TEXT PRIMARY KEY NOT NULL,
    snapshot TEXT NOT NULL
  )`;
  yield* sql`CREATE TABLE canvas_events (
    project_id TEXT NOT NULL REFERENCES canvas_projects(project_id),
    sequence INTEGER NOT NULL CHECK(sequence > 0),
    idempotency_key TEXT NOT NULL,
    digest TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY(project_id, sequence),
    UNIQUE(project_id, idempotency_key)
  )`;
  yield* sql`CREATE TABLE canvas_consumers (
    project_id TEXT NOT NULL,
    consumer_id TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    PRIMARY KEY(project_id, consumer_id),
    FOREIGN KEY(project_id,sequence) REFERENCES canvas_events(project_id,sequence)
  )`;
  yield* sql`CREATE TABLE canvas_messages (
    project_id TEXT NOT NULL REFERENCES canvas_projects(project_id),
    message_id TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY(project_id, message_id),
    UNIQUE(project_id, sequence)
  )`;
  yield* sql`CREATE TABLE canvas_views (
    project_id TEXT NOT NULL REFERENCES canvas_projects(project_id),
    user_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    idempotency_key TEXT NOT NULL,
    digest TEXT NOT NULL,
    payload TEXT,
    PRIMARY KEY(project_id, user_id, device_id, version),
    UNIQUE(project_id, user_id, device_id, idempotency_key)
  )`;
});
