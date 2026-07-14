// SPDX-License-Identifier: EUPL-1.2
import type BetterSqlite3 from 'better-sqlite3';

type Database = BetterSqlite3.Database;

/**
 * Repair a legacy `observations` schema that never picked up the canonical
 * column set.
 *
 * The core migration (`20251001000000-create-kg-core-tables`) declares
 * `observations` with `observed_at`, `observer_type`, `observation_type`, and
 * `data`, and the entire codebase (`ObservationRepository`, and later
 * migrations) assumes that shape. But that migration uses
 * `CREATE TABLE IF NOT EXISTS`. Databases whose `observations` table already
 * existed from an EARLIER, flat schema
 * (`type`, `category`, `content`, `properties`, `source`, `inference_model`,
 * `evidence`, `created_by`, `created_at` — no `observed_at`) silently kept the
 * old shape: `IF NOT EXISTS` skipped the create, and no later migration ever
 * altered the table. On those databases:
 *   - every `ObservationRepository` write fails ("no column named observed_at"),
 *   - the 52.7 backfill (`20260711000000-backfill-source-records`) fails with
 *     `no such column: observed_at` (its `SELECT observed_at FROM observations
 *     ... WHERE observation_type IN (...)`), aborting app startup, and
 *   - the last-verified backfill (`20260712000000-add-entity-last-verified-at`)
 *     would fail next for the same reason.
 *
 * This forward migration upgrades the legacy table to the canonical schema in
 * place, preserving every observation. The legacy `type` column already holds
 * exactly the values the codebase treats as `observation_type` (e.g.
 * `linkedin_diff_checked`), so the remap is faithful:
 *   - `observation_type` <- `type`
 *   - `observed_at`       <- `created_at` (legacy has no observed timestamp)
 *   - `observer_type`     <- COALESCE(`created_by`, `source`, 'system')
 *   - `data`              <- JSON of the remaining legacy fields
 *   - `confidence`, `created_at` copied as-is
 *
 * It MUST run before the 52.7 backfill, hence the `20260710120000` timestamp
 * (after field-pins `20260710000000`, before the `20260711000000` backfill).
 *
 * Idempotent / safe:
 *   - Canonical databases (fresh installs, and any DB whose `observations`
 *     already has `observed_at`) are detected and skipped — a no-op.
 *   - Only observations whose entity still exists are copied (the canonical
 *     table enforces the `entity_id` FK); any orphaned rows are reported and
 *     dropped, never allowed to abort the migration.
 */

const TABLE = 'observations';

function tableExists(db: Database, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .get(name);
  return !!row;
}

function columnNames(db: Database): Set<string> {
  const rows = db.pragma(`table_info("${TABLE}")`) as Array<{ name: string }>;
  return new Set(rows.map((r) => r.name));
}

export async function up(db: Database): Promise<void> {
  if (!tableExists(db, TABLE)) {
    console.log(
      `${TABLE} not found — nothing to repair (core migration owns it).`
    );
    return;
  }

  const cols = columnNames(db);

  // Canonical databases already have observed_at → nothing to do. This makes
  // the migration a no-op on fresh installs and normal databases.
  if (cols.has('observed_at')) {
    console.log(
      `${TABLE} already canonical (observed_at present) — no repair needed.`
    );
    return;
  }

  // Legacy shape. We can only remap what we can read: the legacy observation
  // kind lives in `type`, and its timestamp in `created_at`. If either is
  // absent the table is drifted in an unexpected way — fail loudly rather than
  // guess.
  if (!cols.has('type') || !cols.has('created_at')) {
    throw new Error(
      `${TABLE} is missing the legacy columns needed to remap it to the ` +
        `canonical schema (found: ${[...cols].sort((a, b) => a.localeCompare(b)).join(', ')}). Manual ` +
        `intervention required.`
    );
  }

  console.log('Upgrading legacy observations table to the canonical schema...');

  // Build source expressions defensively from the legacy columns that exist.
  const observerParts: string[] = [];
  if (cols.has('created_by')) observerParts.push('created_by');
  if (cols.has('source')) observerParts.push('source');
  observerParts.push(`'system'`);
  const observerExpr = `COALESCE(${observerParts.join(', ')})`;

  const dataFields = [
    'content',
    'category',
    'properties',
    'source',
    'inference_model',
    'evidence',
    'created_by',
  ].filter((c) => cols.has(c));
  const dataExpr = dataFields.length
    ? `json_object(${dataFields.map((c) => `'${c}', ${c}`).join(', ')})`
    : `'{}'`;

  const confidenceExpr = cols.has('confidence') ? 'confidence' : '1.0';

  const totalBefore = (
    db.prepare(`SELECT COUNT(*) AS c FROM ${TABLE}`).get() as { c: number }
  ).c;

  // Canonical schema — identical to the body in the core migration
  // (20251001000000-create-kg-core-tables). Kept in sync with that file.
  db.exec(`
    CREATE TABLE observations_canonical (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      observed_at DATETIME NOT NULL,
      observer_type TEXT NOT NULL,
      observation_type TEXT NOT NULL,
      data JSON,
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  // Only copy rows whose entity still exists — the canonical table enforces
  // the entity_id FK, and an observation pointing at a deleted entity is dead
  // data that could otherwise abort the copy.
  db.exec(`
    INSERT INTO observations_canonical
      (id, entity_id, observed_at, observer_type, observation_type, data, confidence, created_at)
    SELECT
      id,
      entity_id,
      COALESCE(created_at, CURRENT_TIMESTAMP),
      ${observerExpr},
      type,
      ${dataExpr},
      ${confidenceExpr},
      COALESCE(created_at, CURRENT_TIMESTAMP)
    FROM ${TABLE}
    WHERE entity_id IN (SELECT id FROM entities);
  `);

  db.exec(`DROP TABLE ${TABLE};`);
  db.exec(`ALTER TABLE observations_canonical RENAME TO ${TABLE};`);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
    CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);
    CREATE INDEX IF NOT EXISTS idx_observations_observed ON observations(observed_at);
  `);

  const migrated = (
    db.prepare(`SELECT COUNT(*) AS c FROM ${TABLE}`).get() as { c: number }
  ).c;
  const skipped = totalBefore - migrated;
  console.log(
    `Upgraded observations to canonical schema: ${migrated} row(s) migrated` +
      (skipped > 0
        ? `, ${skipped} orphaned row(s) dropped (entity deleted).`
        : '.')
  );
}

export async function down(_db: Database): Promise<void> {
  // This migration realigns a legacy table with the schema the entire codebase
  // requires. Reverting to the flat legacy shape would reintroduce the defect
  // (broken observation writes, failing backfills) and is inherently lossy
  // (the canonical `data` JSON cannot be split back into distinct legacy
  // columns without guessing). Intentional no-op; restore from backup if a
  // true revert is ever needed.
  console.log(
    'Repair migration for observations is not reversible (no-op down()).'
  );
}
