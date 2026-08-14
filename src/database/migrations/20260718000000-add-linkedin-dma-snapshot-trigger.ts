// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  // "trigger" is quoted throughout — TRIGGER is a reserved SQLite keyword,
  // and an unquoted column name here fails at parse time.
  const triggerColumnExists = (
    db.prepare(`PRAGMA table_info(linkedin_dma_snapshots)`).all() as Array<{
      name: string;
    }>
  ).some((column) => column.name === 'trigger');

  if (!triggerColumnExists) {
    db.exec(
      `ALTER TABLE linkedin_dma_snapshots ADD COLUMN "trigger" TEXT NOT NULL DEFAULT 'manual'`
    );
  }

  db.exec(`
    -- Story 59.4 (AC8): lifecycle transitions (paused/resumed/expiry-warned/
    -- expired/revoked) recorded alongside the pull audits above so the
    -- diagnostics/connector panel tells an honest story. Deliberately a
    -- separate table from linkedin_dma_snapshots — a lifecycle transition is
    -- not a pull run and has no pulled_at/status/quota_state of its own.
    CREATE TABLE IF NOT EXISTS linkedin_dma_lifecycle_events (
      id         TEXT    PRIMARY KEY,
      event      TEXT    NOT NULL,
      detail     TEXT,
      created_at INTEGER NOT NULL
    )
  `);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_linkedin_dma_lifecycle_events_created_at ON linkedin_dma_lifecycle_events(created_at)`
  );
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`DROP TABLE IF EXISTS linkedin_dma_lifecycle_events`);
  // SQLite (>= 3.35) supports DROP COLUMN; better-sqlite3-multiple-ciphers
  // bundles a modern SQLite. Guarded the same way as `up()`'s ADD COLUMN so
  // a repeated down() is a safe no-op.
  const triggerColumnExists = (
    db.prepare(`PRAGMA table_info(linkedin_dma_snapshots)`).all() as Array<{
      name: string;
    }>
  ).some((column) => column.name === 'trigger');
  if (triggerColumnExists) {
    db.exec(`ALTER TABLE linkedin_dma_snapshots DROP COLUMN "trigger"`);
  }
}
