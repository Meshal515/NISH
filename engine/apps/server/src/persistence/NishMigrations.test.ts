import { assert, describe, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";

import { BUILD_MIGRATION_HEAD, checkMigrations, runMigrations } from "./Migrations.ts";
import * as NishMigrations from "./NishMigrations.ts";
import * as SqlitePersistence from "./Sqlite.ts";

const rowsOf = (table: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ readonly migration_id: number; readonly name: string }>`
      SELECT migration_id, name FROM ${sql(table)} ORDER BY migration_id`;
    return rows.map((row) => [Number(row.migration_id), String(row.name)] as const);
  });

const NISH_ROWS: Array<readonly [number, string]> = [
  [1, "Canvas"],
  [2, "CanvasRecords"],
  [3, "Vault"],
  [4, "ExecutionLedger"],
  [5, "ScheduledRunResult"],
];
const BETA_54_ROWS = NISH_ROWS.slice(0, 3);

// What Beta 54 left on phones: NISH's migrations recorded as 137-139 in T3's table, with user data.
const beta54Database = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* runMigrations();
  // Beta 54 shipped NISH's first three; later ones must still run on its databases.
  for (const [id, , migration] of NishMigrations.nishMigrationEntries)
    if (id <= 3) yield* migration;
  yield* sql`INSERT INTO effect_sql_migrations (migration_id, name)
    VALUES (137, 'Canvas'), (138, 'CanvasRecords'), (139, 'Vault')`;
  yield* sql`INSERT INTO canvas_projects (project_id, snapshot) VALUES ('p1', '{"schemaVersion":2,"title":"kept"}')`;
});

const canvasTitle = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly title: string }>`
    SELECT json_extract(snapshot, '$.title') AS title FROM canvas_projects WHERE project_id = 'p1'`;
  return rows[0]?.title;
});

describe("NISH migrations", () => {
  it.effect(
    "a new database gets T3's migrations under T3's ids and NISH's in their own table",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        assert.isTrue(yield* NishMigrations.nishMigrationsPending());
        yield* runMigrations();
        yield* NishMigrations.runNishMigrations();
        const t3 = yield* rowsOf("effect_sql_migrations");
        assert.strictEqual(t3.at(-1)?.[0], BUILD_MIGRATION_HEAD);
        assert.isFalse(t3.some(([id, name]) => NishMigrations.isLegacyNishRow({ id, name })));
        assert.deepStrictEqual(yield* rowsOf(NishMigrations.NISH_MIGRATIONS_TABLE), NISH_ROWS);
        assert.isFalse(yield* NishMigrations.nishMigrationsPending());
        const tables =
          yield* sql`SELECT name FROM sqlite_master WHERE name IN ('canvas_projects', 'vault_revisions')`;
        assert.strictEqual(tables.length, 2);
      }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
  );

  it.effect(
    "a Beta 54 database moves NISH's rows once, runs nothing again and keeps its data",
    () =>
      Effect.gen(function* () {
        yield* beta54Database;
        assert.deepStrictEqual(yield* NishMigrations.reconcileNishMigrations(), BETA_54_ROWS);
        assert.isFalse(
          (yield* rowsOf("effect_sql_migrations")).some(([id]) => id >= 137 && id <= 139),
        );
        assert.deepStrictEqual(yield* rowsOf(NishMigrations.NISH_MIGRATIONS_TABLE), BETA_54_ROWS);
        assert.strictEqual((yield* checkMigrations()).latest, BUILD_MIGRATION_HEAD);
        const ran = (yield* NishMigrations.runNishMigrations()).map(
          ([id, name]) => [id, name] as const,
        );
        assert.deepStrictEqual(ran, NISH_ROWS.slice(BETA_54_ROWS.length));
        assert.deepStrictEqual(yield* rowsOf(NishMigrations.NISH_MIGRATIONS_TABLE), NISH_ROWS);
        assert.strictEqual(yield* canvasTitle, "kept");
        assert.deepStrictEqual(yield* NishMigrations.reconcileNishMigrations(), []);
      }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
  );

  it.effect("a T3 migration that took one of those ids is T3's, and stays where it is", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations();
      yield* sql`INSERT INTO effect_sql_migrations (migration_id, name) VALUES (137, 'EffectClaimIndex')`;
      assert.deepStrictEqual(yield* NishMigrations.reconcileNishMigrations(), []);
      assert.deepStrictEqual((yield* rowsOf("effect_sql_migrations")).at(-1), [
        137,
        "EffectClaimIndex",
      ]);
    }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
  );

  it.effect("starting on a Beta 54 file upgrades it through the real startup path", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dbPath = path.join(yield* fs.makeTempDirectoryScoped(), "state.sqlite");
      yield* beta54Database.pipe(Effect.provide(NodeSqliteClient.layer({ filename: dbPath })));
      assert.isTrue(yield* NishMigrations.hasLegacyNishRows(dbPath));

      const started = yield* Effect.gen(function* () {
        return {
          t3: yield* rowsOf("effect_sql_migrations"),
          nish: yield* rowsOf(NishMigrations.NISH_MIGRATIONS_TABLE),
          title: yield* canvasTitle,
        };
      }).pipe(Effect.provide(SqlitePersistence.layerFromPath(dbPath)));

      assert.isFalse(started.t3.some(([id, name]) => NishMigrations.isLegacyNishRow({ id, name })));
      assert.deepStrictEqual(started.nish, NISH_ROWS);
      assert.strictEqual(started.title, "kept");
      assert.isFalse(yield* NishMigrations.hasLegacyNishRows(dbPath));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
