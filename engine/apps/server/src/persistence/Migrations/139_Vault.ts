import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE vault_revisions(owner TEXT NOT NULL,id TEXT NOT NULL,version INTEGER NOT NULL,op_key TEXT NOT NULL,digest TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(owner,id,version),UNIQUE(owner,op_key))`;
  yield* sql`CREATE TABLE vault_current(owner TEXT NOT NULL,id TEXT NOT NULL,version INTEGER NOT NULL,scope TEXT NOT NULL,provider TEXT NOT NULL,PRIMARY KEY(owner,id), FOREIGN KEY(owner,id,version) REFERENCES vault_revisions(owner,id,version))`;
  yield* sql`CREATE INDEX vault_access ON vault_current(provider,scope,owner)`;
  yield* sql`CREATE TABLE vault_terms(owner TEXT NOT NULL,term TEXT NOT NULL,id TEXT NOT NULL, PRIMARY KEY(owner,term,id)) WITHOUT ROWID`;
  yield* sql`CREATE INDEX vault_terms_document ON vault_terms(owner,id)`;
  yield* sql`CREATE VIEW vault_latest AS SELECT c.*,r.payload FROM vault_current c JOIN vault_revisions r USING(owner,id,version)`;
});
