// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: create-vec-entities-table
 *
 * Creates `vec_entities` — the vec0 virtual table that is the native-KNN
 * projection of `entities.embedding`. Activates the previously-dead
 * `SqliteVecRepository` read path (see `RepositoryManager.initialize()`).
 *
 * Traces to: docs/05-implementation/2026-05-27-sqlite-vec-knn/contract-check-report.md
 *            §A3 §A5 §C3 (cosine metric, soft-delete invariant, availability)
 * Verified by: tests/integration/vector/vec-entities-sync.integration.test.ts
 *
 * Schema mirrors that test's `createVecEntitiesTable` helper exactly:
 *   entity_id  TEXT PRIMARY KEY — joins back to entities.id. Keyed on the
 *              TEXT id (not rowid): entities.id is already the stable
 *              identity column, and SQLite rowids are not guaranteed stable
 *              across VACUUM.
 *   embedding  FLOAT[384]       — Xenova/all-MiniLM-L6-v2 dimensionality.
 *   is_current INTEGER          — plain (non `+`-prefixed) metadata column so
 *              it can be used as a KNN-time WHERE filter
 *              (`... MATCH ? AND k = ? AND is_current = 1`). vec0 auxiliary
 *              (`+`-prefixed) columns cannot be filtered inside a MATCH
 *              clause in sqlite-vec v0.1.x.
 *
 * Extension guard: `loadVectorExtension()` runs before migrations in
 * `MainDatabaseService.initialize()` (see src/main/db/MainDatabaseService.ts:
 * `loadVectorExtension` → `runMigrations`), so vec0 is normally already
 * registered by the time this migration runs. On platforms where the native
 * extension failed to load (missing prebuilt binary, unsupported arch),
 * `CREATE VIRTUAL TABLE ... USING vec0(...)` would throw "no such module:
 * vec0" — this migration probes `vec_version()` first and no-ops instead of
 * failing app startup. `RepositoryManager.getVectorRepository()` separately
 * re-checks both the extension and this table before activating vector
 * search, so a skipped migration here degrades gracefully to FTS-only search.
 *
 * Backfill of existing entities.embedding BLOBs is intentionally NOT done in
 * this migration file. Two constraints rule it out:
 *   1. This migration is loaded via dynamic `import(file://...)` against raw
 *      .ts source with no bundler (see the header of
 *      20260424120000-normalize-phone-entities.ts for the established
 *      precedent) — it cannot import sibling src/ modules such as
 *      EntityEmbeddingRepository.
 *   2. An inline raw insert statement targeting the vec0 table here would
 *      violate the vec_entities write-discipline architecture gate
 *      (tests/unit/architecture/vec-entities-write-discipline.test.ts),
 *      which reserves all vec_entities DML for EntityEmbeddingRepository.ts.
 * Backfill instead runs once from `RepositoryManager.initialize()` via
 * `EntityEmbeddingRepository.backfillVecEntities()` — guarded the same way
 * (no-ops if the table/extension is absent) and idempotent (only inserts
 * entity_ids not already present in vec_entities), so it is safe to run on
 * every app startup.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  // Guard: sqlite-vec must be loaded for the vec0 module to exist.
  try {
    db.prepare('SELECT vec_version() AS v').get();
  } catch (error) {
    console.warn(
      '[create-vec-entities] sqlite-vec extension not loaded — skipping ' +
        'vec_entities creation. Vector search will be unavailable on this ' +
        'platform/build; the app continues to work via FTS fallback.',
      error instanceof Error ? error.message : String(error)
    );
    return;
  }

  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS vec_entities
      USING vec0(entity_id TEXT PRIMARY KEY, embedding FLOAT[384], is_current INTEGER)
    `);
    console.log('[create-vec-entities] vec_entities virtual table ready');
  } catch (error) {
    // Defensive: extension reported as loaded (vec_version succeeded) but
    // virtual table creation still failed for some other reason. Never let
    // a vector-search feature migration brick the rest of the app.
    console.warn(
      '[create-vec-entities] failed to create vec_entities — vector search ' +
        'will be unavailable.',
      error instanceof Error ? error.message : String(error)
    );
  }
}

export async function down(db: Database.Database): Promise<void> {
  db.exec('DROP TABLE IF EXISTS vec_entities');
}
