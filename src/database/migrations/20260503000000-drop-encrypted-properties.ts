// SPDX-License-Identifier: EUPL-1.2
/**
 * Drop the unused `encrypted_properties` column from the `entities` table.
 *
 * Per the Phase 4 A1.3 audit, this column has ZERO service readers — it was
 * created with the table in 20251001000000-create-kg-core-tables.ts and
 * touched by EntityRepository (set on create, mapped by ORM) but the
 * encryption layer for entity properties was never wired. The column has
 * always been written as null and never read for actual encryption work.
 *
 * SQLite 3.35+ supports native `ALTER TABLE ... DROP COLUMN`. The bundled
 * better-sqlite3 ships with SQLite 3.51 in this repo, so the simple form
 * is safe. The down migration restores the column as nullable TEXT (the
 * original definition) for forward/backward compatibility — no data is
 * preserved because none ever existed.
 */
import type BetterSqlite3 from 'better-sqlite3';

type Database = BetterSqlite3.Database;

const DROP_SQL = `ALTER TABLE entities DROP COLUMN encrypted_properties;`;
const RESTORE_SQL = `ALTER TABLE entities ADD COLUMN encrypted_properties TEXT;`;

export async function up(db: Database): Promise<void> {
  const cols = db.pragma("table_info('entities')") as Array<{ name: string }>;
  const hasColumn = cols.some((c) => c.name === 'encrypted_properties');

  if (!hasColumn) {
    // eslint-disable-next-line no-console
    console.log(
      '[drop-encrypted-properties] entities.encrypted_properties already absent — skipping'
    );
    return;
  }

  db.exec(DROP_SQL);

  // eslint-disable-next-line no-console
  console.log(
    '[drop-encrypted-properties] dropped entities.encrypted_properties'
  );
}

export async function down(db: Database): Promise<void> {
  const cols = db.pragma("table_info('entities')") as Array<{ name: string }>;
  const hasColumn = cols.some((c) => c.name === 'encrypted_properties');

  if (hasColumn) {
    // eslint-disable-next-line no-console
    console.log(
      '[drop-encrypted-properties] entities.encrypted_properties already present — skipping restore'
    );
    return;
  }

  // Restore as nullable TEXT to match the original column definition in
  // 20251001000000-create-kg-core-tables.ts. No data is preserved (none
  // ever existed).
  db.exec(RESTORE_SQL);

  // eslint-disable-next-line no-console
  console.log(
    '[drop-encrypted-properties] restored entities.encrypted_properties (TEXT, nullable)'
  );
}
