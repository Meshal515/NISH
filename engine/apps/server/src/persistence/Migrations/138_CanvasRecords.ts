import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`UPDATE canvas_projects SET snapshot = json_set(snapshot,
    '$.schemaVersion', 2, '$.decisions', json('[]'), '$.evidence', json('[]'), '$.vaultRefs', json('[]'))
    WHERE json_extract(snapshot,'$.schemaVersion') = 1`;
});
