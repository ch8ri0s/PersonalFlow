// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: recreate-vec-entities-table
 *
 * Forward fix for 20260520000000-create-vec-entities-table on packaged
 * installs. Until the loader resolved vec0 from `app.asar.unpacked`, the
 * sqlite-vec extension never loaded in a packaged app, so that migration took
 * its "extension not loaded" branch, created nothing, and was still recorded
 * as executed. Without this migration those databases would never get
 * `vec_entities`, and `RepositoryManager.isVectorSearchAvailable()` would keep
 * vector search off even after the loader fix.
 *
 * Same guard and DDL as the original (idempotent: `IF NOT EXISTS`, no-op when
 * the extension is absent). Rows are filled by the existing startup backfill,
 * `EntityEmbeddingRepository.backfillVecEntities()`, not here — see the
 * original migration's header for why DML stays out of migration files.
 *
 * Self-contained by design (no app imports — see src/database/CLAUDE.md).
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  try {
    db.prepare('SELECT vec_version() AS v').get();
  } catch (error) {
    console.warn(
      '[recreate-vec-entities] sqlite-vec extension not loaded — skipping. ' +
        'Vector search stays unavailable; the app continues via FTS fallback.',
      error instanceof Error ? error.message : String(error)
    );
    return;
  }

  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS vec_entities
      USING vec0(entity_id TEXT PRIMARY KEY, embedding FLOAT[384], is_current INTEGER)
    `);
  } catch (error) {
    console.warn(
      '[recreate-vec-entities] failed to create vec_entities — vector search ' +
        'will be unavailable.',
      error instanceof Error ? error.message : String(error)
    );
  }
}

/**
 * No-op: on databases where 20260520000000 already created the table, it
 * owns it, and its own `down` drops it.
 */
export async function down(_db: Database.Database): Promise<void> {}
