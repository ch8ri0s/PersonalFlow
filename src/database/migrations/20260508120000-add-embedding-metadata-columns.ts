// SPDX-License-Identifier: EUPL-1.2
/**
 * Add embedding metadata columns to the `entities` table.
 *
 * Story 45.2 of Epic 45 (Semantic Embedding Substrate + Dedup MVP). Phase 0
 * verification (2026-05-07) found that `EntityRepository.updateEmbeddingFull`
 * writes to four columns that did not exist in any production migration:
 *
 *   - `embedding_model`         (TEXT)    — provider's model identifier
 *   - `embedding_version`       (TEXT)    — provider's bundled version string
 *   - `embedding_dimensions`    (INTEGER) — vector dimensionality
 *   - `embedding_generated_at`  (INTEGER) — wall-clock unix-ms of generation
 *
 * Production runtime was unaffected because no production code path called
 * `updateEmbeddingFull` — the active path went through `storeEmbeddingBuffer`
 * which only wrote the BLOB. The integration test masked the gap by manually
 * creating a schema with the columns. Story 45.2 adds the migration AND
 * extends `storeEmbeddingBuffer` to write the metadata.
 *
 * SQLite 3.35+ supports native `ALTER TABLE ... ADD COLUMN` and `DROP COLUMN`.
 * The bundled better-sqlite3 ships with SQLite 3.51 in this repo.
 */
import type BetterSqlite3 from 'better-sqlite3';

type Database = BetterSqlite3.Database;

interface ColumnSpec {
  name: string;
  sql: string;
}

const COLUMNS: ColumnSpec[] = [
  {
    name: 'embedding_model',
    sql: 'ALTER TABLE entities ADD COLUMN embedding_model TEXT;',
  },
  {
    name: 'embedding_version',
    sql: 'ALTER TABLE entities ADD COLUMN embedding_version TEXT;',
  },
  {
    name: 'embedding_dimensions',
    sql: 'ALTER TABLE entities ADD COLUMN embedding_dimensions INTEGER;',
  },
  {
    name: 'embedding_generated_at',
    sql: 'ALTER TABLE entities ADD COLUMN embedding_generated_at INTEGER;',
  },
];

export async function up(db: Database): Promise<void> {
  const cols = db.pragma("table_info('entities')") as Array<{ name: string }>;
  const present = new Set(cols.map((c) => c.name));

  for (const { name, sql } of COLUMNS) {
    if (present.has(name)) {
      // eslint-disable-next-line no-console
      console.log(
        `[add-embedding-metadata-columns] entities.${name} already present — skipping`
      );
      continue;
    }
    db.exec(sql);
    // eslint-disable-next-line no-console
    console.log(`[add-embedding-metadata-columns] added entities.${name}`);
  }
}

export async function down(db: Database): Promise<void> {
  for (const { name } of COLUMNS) {
    const cols = db.pragma("table_info('entities')") as Array<{ name: string }>;
    if (!cols.some((c) => c.name === name)) {
      // eslint-disable-next-line no-console
      console.log(
        `[add-embedding-metadata-columns] entities.${name} absent — skipping drop`
      );
      continue;
    }
    db.exec(`ALTER TABLE entities DROP COLUMN ${name};`);
    // eslint-disable-next-line no-console
    console.log(`[add-embedding-metadata-columns] dropped entities.${name}`);
  }
}
