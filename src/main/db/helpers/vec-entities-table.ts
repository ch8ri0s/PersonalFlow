// SPDX-License-Identifier: EUPL-1.2
/**
 * Startup repair for `vec_entities`, the sqlite-vec (vec0) virtual table that
 * backs native-KNN vector search.
 *
 * Why this exists: migrations 20260520000000-create-vec-entities-table and
 * 20261113000000-recreate-vec-entities-table both no-op when the sqlite-vec
 * extension is not loaded, yet Umzug records them as executed. A database
 * opened even once without the extension (packaged builds before #1040, a
 * platform without a prebuilt binary, a future loader regression) would then
 * never get the table. A capability-gated migration skip is permanent; this
 * check is not — it runs on every writable open after migrations, so the table
 * appears the first time the extension does load.
 *
 * Rows are not written here: `RepositoryManager.initialize()` runs right after
 * the database opens and calls `EntityEmbeddingRepository.backfillVecEntities()`
 * when vec_entities holds fewer rows than eligible entities, which fills a
 * freshly created table. All vec_entities DML stays in that repository
 * (tests/unit/architecture/vec-entities-write-discipline.test.ts).
 */

import type BetterSqlite3 from 'better-sqlite3';
import { logger } from '../../../utils/logger';

export const VEC_ENTITIES_TABLE = 'vec_entities';

/**
 * The vec_entities DDL — the one copy application code uses. The two shipped
 * migrations keep their own inline copy (migrations are history and must stay
 * self-contained). This string is kept character-for-character identical to
 * theirs, so `sqlite_master.sql` is the same whichever path created the table;
 * tests/integration/vector/ensure-vec-entities-table.integration.test.ts
 * fails if they drift apart.
 */
export const VEC_ENTITIES_DDL = `
      CREATE VIRTUAL TABLE IF NOT EXISTS vec_entities
      USING vec0(entity_id TEXT PRIMARY KEY, embedding FLOAT[384], is_current INTEGER)
    `;

export interface EnsureVecEntitiesOptions {
  /** Result of `loadVectorExtension()` for this connection. */
  vector_extension_loaded: boolean;
  /**
   * False for a read-only connection, or one whose process does not hold the
   * writer lock (AD-2) — DDL is the writer's job.
   */
  writable: boolean;
}

export type EnsureVecEntitiesResult =
  | 'created'
  | 'present'
  | 'skipped_read_only'
  | 'skipped_no_extension'
  | 'failed';

function vecEntitiesTableExists(db: BetterSqlite3.Database): boolean {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .all(VEC_ENTITIES_TABLE);
  return rows.length > 0;
}

/**
 * Create vec_entities if the extension is loaded, the connection may write,
 * and the table is missing. Never throws: vector search is optional and the
 * app falls back to FTS without it.
 */
export function ensureVecEntitiesTable(
  db: BetterSqlite3.Database,
  options: EnsureVecEntitiesOptions
): EnsureVecEntitiesResult {
  if (!options.writable) {
    return 'skipped_read_only';
  }

  if (!options.vector_extension_loaded) {
    logger.warn(
      'sqlite-vec not loaded — vec_entities not checked; vector search is unavailable and search falls back to FTS'
    );
    return 'skipped_no_extension';
  }

  try {
    if (vecEntitiesTableExists(db)) {
      return 'present';
    }
    db.exec(VEC_ENTITIES_DDL);
    logger.info(
      'Created missing vec_entities table (a migration ran without sqlite-vec)'
    );
    return 'created';
  } catch (error) {
    logger.warn('Failed to ensure vec_entities — vector search unavailable', {
      error: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}
