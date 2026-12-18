import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Who runs which task across linked devices (nishExecution/ownership.ts), and a log of every claim, handover,
// held effect and revocation. Lists are JSON arrays; times are epoch milliseconds.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE nish_exec_tasks(
    id TEXT PRIMARY KEY NOT NULL,
    priority INTEGER NOT NULL,
    ord INTEGER NOT NULL,
    depends_on TEXT NOT NULL,
    needs_tools TEXT NOT NULL,
    scopes TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('queued','running','held','done','failed')),
    fence INTEGER NOT NULL CHECK(fence >= 0),
    lease_owner TEXT,
    lease_token INTEGER,
    lease_expires_at INTEGER,
    pending_id TEXT,
    pending_external INTEGER,
    pending_token INTEGER,
    held_reason TEXT,
    CHECK((lease_owner IS NULL) = (lease_token IS NULL) AND (lease_token IS NULL) = (lease_expires_at IS NULL)),
    CHECK(lease_token IS NULL OR lease_token <= fence)
  )`;
  yield* sql`CREATE INDEX nish_exec_tasks_open ON nish_exec_tasks(state, lease_owner)`;
  yield* sql`CREATE TABLE nish_exec_log(
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    task_id TEXT,
    device TEXT,
    action TEXT NOT NULL,
    detail TEXT
  )`;
  // The fence only grows: an older token can never be written back, whatever the caller does.
  yield* sql`CREATE TRIGGER nish_exec_fence_grows BEFORE UPDATE OF fence ON nish_exec_tasks
    WHEN NEW.fence < OLD.fence BEGIN SELECT RAISE(ABORT, 'fence went backwards'); END`;
});
