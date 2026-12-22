import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // Leave historical 'succeeded' rows unverified; their original output is not known.
  yield* sql`ALTER TABLE scheduled_tasks ADD COLUMN last_run_result_json TEXT`;
});
