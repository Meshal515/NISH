// NISH's own database migrations, numbered apart from T3 Code's and recorded in their own table, so that every
// T3 migration keeps its number and NISH's never take one. Up to Beta 54 they were 137-139 in T3's table, the
// numbers T3 then gave to other migrations; a database from then is reconciled once, before anything reads it.
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Migrator from "effect/sql/Migrator";
import * as SqlClient from "effect/sql/SqlClient";

import Canvas from "./NishMigrations/001_Canvas.ts";
import CanvasRecords from "./NishMigrations/002_CanvasRecords.ts";
import Vault from "./NishMigrations/003_Vault.ts";

export const NISH_MIGRATIONS_TABLE = "nish_sql_migrations";

/** Append only. An id, once shipped, never changes meaning and its migration never changes. */
export const nishMigrationEntries = [
  [1, "Canvas", Canvas],
  [2, "CanvasRecords", CanvasRecords],
  [3, "Vault", Vault],
] as const;

export const NISH_MIGRATION_HEAD = Math.max(...nishMigrationEntries.map(([id]) => id));

/** Where Beta 54 and earlier recorded them, in T3's table: T3 id -> [NISH id, name]. */
const LEGACY_IN_T3_TABLE = new Map<number, readonly [number, string]>([
  [137, [1, "Canvas"]],
  [138, [2, "CanvasRecords"]],
  [139, [3, "Vault"]],
]);

/** A row of T3's table that is really one of NISH's migrations, recorded there by Beta 54 or earlier. */
export const isLegacyNishRow = (row: { readonly id: number; readonly name: string }) =>
  LEGACY_IN_T3_TABLE.get(row.id)?.[1] === row.name;

/**
 * Moves NISH's rows out of T3's table into NISH's, in one transaction, before T3's checks read the history.
 * The tables and their data stay as they are: only the record of which migration ran moves. A row with one of
 * these ids under another name is T3's own and is left alone. Running it again changes nothing.
 */
export const reconcileNishMigrations = Effect.fn("reconcileNishMigrations")(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql.withTransaction(
    Effect.gen(function* () {
      const tables = yield* sql`
        SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'effect_sql_migrations'
      `;
      if (tables.length === 0) return [];
      const rows = yield* sql<{
        readonly migration_id: number;
        readonly name: string;
        readonly created_at: string;
      }>`SELECT migration_id, name, created_at FROM effect_sql_migrations WHERE migration_id IN (137, 138, 139)`;
      const legacy = rows.filter((row) => isLegacyNishRow({ id: row.migration_id, name: row.name }));
      if (legacy.length === 0) return [];
      // Migrator's own SQLite schema, so it reads these rows as its own.
      yield* sql`CREATE TABLE IF NOT EXISTS nish_sql_migrations (
        migration_id integer PRIMARY KEY NOT NULL,
        created_at datetime NOT NULL DEFAULT current_timestamp,
        name VARCHAR(255) NOT NULL
      )`;
      const moved: Array<readonly [number, string]> = [];
      for (const row of legacy) {
        const [id, name] = LEGACY_IN_T3_TABLE.get(row.migration_id)!;
        yield* sql`INSERT OR IGNORE INTO nish_sql_migrations (migration_id, name, created_at)
          VALUES (${id}, ${name}, ${row.created_at})`;
        yield* sql`DELETE FROM effect_sql_migrations WHERE migration_id = ${row.migration_id} AND name = ${row.name}`;
        moved.push([id, name]);
      }
      yield* Effect.log("Moved NISH's migrations to their own table").pipe(
        Effect.annotateLogs({ moved: moved.map(([id, name]) => `${id}_${name}`) }),
      );
      return moved;
    }),
  );
});

/** Reads only. */
export const nishMigrationsPending = Effect.fn("nishMigrationsPending")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const tables = yield* sql`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'nish_sql_migrations'
  `;
  if (tables.length === 0) return true;
  const rows = yield* sql<{ readonly latest: number | null }>`
    SELECT MAX(migration_id) AS latest FROM nish_sql_migrations
  `;
  return (rows[0]?.latest ?? 0) < NISH_MIGRATION_HEAD;
});

const run = Migrator.make({});

/** NISH's migrations, after T3's: NISH's tables may build on T3's, never the other way round. */
export const runNishMigrations = Effect.fn("runNishMigrations")(function* () {
  const executed = yield* run({
    loader: Migrator.fromRecord(
      Object.fromEntries(nishMigrationEntries.map(([id, name, migration]) => [`${id}_${name}`, migration])),
    ),
    table: NISH_MIGRATIONS_TABLE,
  });
  if (executed.length > 0) {
    yield* Effect.log("NISH migrations ran").pipe(
      Effect.annotateLogs({ migrations: executed.map(([id, name]) => `${id}_${name}`) }),
    );
  }
  return executed;
});

/**
 * Whether a database file still records NISH's migrations in T3's table (a first start after Beta 54).
 * Reads only. When it cannot tell, it answers false and startup goes its usual way.
 */
export const hasLegacyNishRows = (filename: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const tables = yield* sql`
      SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'effect_sql_migrations'
    `;
    if (tables.length === 0) return false;
    const rows = yield* sql<{ readonly migration_id: number; readonly name: string }>`
      SELECT migration_id, name FROM effect_sql_migrations WHERE migration_id IN (137, 138, 139)
    `;
    return rows.some((row) => isLegacyNishRow({ id: row.migration_id, name: row.name }));
  }).pipe(
    Effect.provide(NodeSqliteClient.layer({ filename, readonly: true })),
    Effect.orElseSucceed(() => false),
  );
