// SPDX-License-Identifier: EUPL-1.2
/**
 * Build a SQLite database from the REAL migration chain (every file in
 * `src/database/migrations/`, applied in filename order, the order Umzug uses
 * in prod). Use it when a test's result depends on the production schema:
 * triggers, indexes and satellite tables that the hand-written schema in
 * `test-database.ts` does not carry (e.g. write-latency baselines, EXPLAIN
 * QUERY PLAN checks).
 *
 * Callers must `vi.unmock('better-sqlite3')` before importing this module.
 */
import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';

type Migration = { up: (db: BetterSqlite3.Database) => Promise<void> | void };

const MIGRATION_MODULES = import.meta.glob<Migration>(
  '../../src/database/migrations/*.ts',
  { eager: true }
);

/**
 * Migrations a bare `better-sqlite3` cannot run (no loadable extensions).
 * Same list and reason as `tests/unit/database/no-dead-columns.test.ts`.
 */
const HARNESS_INCOMPATIBLE: Record<string, string> = {
  '20260520000000-create-vec-entities-table':
    'requires the sqlite-vec (vec0) loadable extension, absent from bare better-sqlite3',
};

export const MIGRATION_CHAIN: ReadonlyArray<{
  name: string;
  up: Migration['up'];
}> = Object.entries(MIGRATION_MODULES)
  .map(([path, mod]) => ({ name: path.split('/').pop() ?? path, up: mod.up }))
  .sort((a, b) => a.name.localeCompare(b.name))
  .filter(
    ({ name }) =>
      !Object.keys(HARNESS_INCOMPATIBLE).some((frag) => name.includes(frag))
  );

/** Apply the full chain to `db` (in place). */
export async function applyMigrationChain(
  db: BetterSqlite3.Database
): Promise<void> {
  // Strictly sequential, in filename order: each migration may depend on the
  // schema the previous one left behind.
  await MIGRATION_CHAIN.reduce<Promise<void>>(
    (previous, migration) =>
      previous.then(async () => {
        try {
          await migration.up(db);
        } catch (error) {
          throw new Error(
            `Migration ${migration.name} failed in the test harness: ${(error as Error).message}`
          );
        }
      }),
    Promise.resolve()
  );
}

/**
 * Open `path` (default in-memory), enable foreign keys and WAL for file DBs,
 * and apply the full migration chain.
 */
export async function createMigratedDatabase(
  path = ':memory:'
): Promise<BetterSqlite3.Database> {
  const db = new Database(path);
  if (path !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('foreign_keys = ON');
  await applyMigrationChain(db);
  return db;
}
