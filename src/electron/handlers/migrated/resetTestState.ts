// SPDX-License-Identifier: EUPL-1.2
/**
 * Test-only database reset for the worker-scoped E2E Electron fixture.
 *
 * The e2e suite reuses a single long-lived Electron process across every test
 * (Playwright worker scope) instead of relaunching per test. Between tests the
 * renderer is reloaded and the database is wiped back to a pristine baseline by
 * this helper — orders of magnitude cheaper than a full app relaunch.
 *
 * Invariants preserved:
 * - The auto-provisioned `admin` User entity survives, together with its
 *   `onboarding_completed` flag stored in the entity's properties. This keeps
 *   the renderer out of the onboarding flow after a reset (a wiped User would
 *   re-trigger the Welcome screen).
 * - FTS5 / vec0 virtual tables are truncated through their own table so their
 *   shadow tables stay consistent; shadow tables are never touched directly.
 *
 * This module is only ever wired up under NODE_ENV=test / TESTING=true and in
 * an unpackaged build (see systemHandlers.ts) — it must never ship to users.
 */

import type BetterSqlite3 from 'better-sqlite3';

/**
 * Infrastructure tables that must never be cleared: the migration ledger
 * (clearing it would make the app re-run migrations) and the autoincrement
 * bookkeeping table.
 */
const PRESERVE_TABLES = new Set(['migrations', 'sqlite_sequence']);

export interface ResetTestStateResult {
  clearedTables: number;
  virtualTables: number;
}

/**
 * Wipe all knowledge-graph data from the live SQLite database, preserving only
 * User entities (and their observations) plus infrastructure tables.
 *
 * Runs synchronously against the raw better-sqlite3 handle for speed and
 * transactional atomicity. Foreign keys are disabled for the duration so tables
 * can be cleared without ordering constraints; triggers still fire, and the
 * generic pass runs after the `entities` delete so any trigger residue in
 * satellite/cache tables is wiped too.
 */
export function resetTestState(
  db: BetterSqlite3.Database
): ResetTestStateResult {
  const master = db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'")
    .all() as Array<{ name: string; sql: string | null }>;

  const virtualTables = master
    .filter((r) => /CREATE VIRTUAL TABLE/i.test(r.sql ?? ''))
    .map((r) => r.name);
  // FTS5 tables support the 'rebuild' repair command; vec0 tables do not (and
  // any DML against them corrupts the vtab). Only fts5 indexes get resynced.
  const fts5Tables = master
    .filter((r) => /USING\s+fts5/i.test(r.sql ?? ''))
    .map((r) => r.name);
  const shadowPrefixes = virtualTables.map((n) => `${n}_`);
  const isShadow = (name: string): boolean =>
    shadowPrefixes.some((p) => name.startsWith(p));

  const baseTables = master
    .map((r) => r.name)
    .filter(
      (name) =>
        !name.startsWith('sqlite_') &&
        !PRESERVE_TABLES.has(name) &&
        !virtualTables.includes(name) &&
        !isShadow(name)
    );

  // PRAGMA foreign_keys is a no-op inside a transaction, so toggle it while no
  // transaction is active. Capture the prior value to restore it afterwards.
  const fkPrev = db.pragma('foreign_keys', { simple: true });
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      // 0. Repair FTS5 external-content indexes FIRST, straight from their
      //    content table. Heavy per-row entity churn (UI add/edit/delete of
      //    emails/phones) can drift `entities_fts` vs `entities`; the delete in
      //    step 1 fires per-row FTS 'delete' triggers that read that index and
      //    would surface SQLITE_CORRUPT_VTAB. 'rebuild' overwrites the index
      //    from the content table (it does not read the drifted index), so the
      //    subsequent delete-triggers operate on a consistent index. vec0
      //    (`vec_entities`) is never touched — any DML corrupts it, and e2e
      //    runs with AI disabled so it stays empty.
      for (const t of fts5Tables) {
        try {
          db.prepare(`INSERT INTO "${t}"("${t}") VALUES ('rebuild')`).run();
        } catch {
          /* not external-content, or already consistent — nothing to do */
        }
      }

      // 1. Entities first (except the auto-provisioned User) so entity triggers
      //    fire while satellite tables still hold data; the residue they leave
      //    behind is cleared by the generic pass below.
      db.prepare("DELETE FROM entities WHERE type != 'User'").run();

      // 2. Observations belonging to deleted entities (User observations kept).
      db.prepare(
        'DELETE FROM observations WHERE entity_id NOT IN ' +
          "(SELECT id FROM entities WHERE type = 'User')"
      ).run();

      // 3. Every other base data table.
      for (const name of baseTables) {
        if (name === 'entities' || name === 'observations') continue;
        db.prepare(`DELETE FROM "${name}"`).run();
      }

      // 4. Resync FTS5 indexes again now that `entities` holds only the User
      //    rows, so the index matches the post-reset content exactly. Shadow
      //    tables are excluded from the generic pass above via `isShadow`.
      for (const t of fts5Tables) {
        try {
          db.prepare(`INSERT INTO "${t}"("${t}") VALUES ('rebuild')`).run();
        } catch {
          /* not external-content, or already consistent — nothing to do */
        }
      }
    })();
  } finally {
    db.pragma(`foreign_keys = ${fkPrev ? 'ON' : 'OFF'}`);
  }

  return {
    clearedTables: baseTables.length,
    virtualTables: virtualTables.length,
  };
}

// ─── Test-only raw SQL execution (e2e seeding) ──────────────────────────────

export interface ExecTestSqlRequest {
  sql: string;
  params?: unknown[];
  mode?: 'run' | 'all';
}

/**
 * Execute one SQL statement against the live database handle. Companion to
 * `resetTestState` for the e2e suite: satellite tables with no production
 * write channel (ai_suggestions, sync conflicts, ...) need deterministic
 * seeding, and opening a second SQLite connection from the test harness is
 * lock-prone with CI-fragile module resolution. Only ever reachable through
 * the double-gated `kg:system:execTestSql` channel (test env + unpackaged).
 */
export function execTestSql(
  db: BetterSqlite3.Database,
  { sql, params = [], mode = 'run' }: ExecTestSqlRequest
): unknown {
  const stmt = db.prepare(sql);
  return mode === 'all'
    ? stmt.all(...(params as unknown[]))
    : stmt.run(...(params as unknown[]));
}
