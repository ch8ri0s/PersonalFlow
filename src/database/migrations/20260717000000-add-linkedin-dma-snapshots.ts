// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    -- connection_count (AC6) and connections_seen (AC7) are deliberately
    -- separate columns even though this story's restart-only pull (no
    -- incremental/resume) always writes the same value to both: AC6 wants
    -- "the size of the sealed snapshot" (a 59.3 diff-input concept),
    -- AC7 wants "how many connections this RUN observed" (an audit-trail
    -- concept). They diverge the day a future story adds incremental/resumed
    -- pulls (connections_seen this run != the sealed snapshot's total size).
    -- Kept distinct now rather than collapsed, so that day is a data
    -- migration, not a schema migration + code decode of an overloaded column.
    CREATE TABLE IF NOT EXISTS linkedin_dma_snapshots (
      id                TEXT    PRIMARY KEY,
      pulled_at         INTEGER NOT NULL,
      status            TEXT    NOT NULL CHECK (status IN ('in_progress', 'complete', 'failed')),
      connection_count  INTEGER,
      quota_state       TEXT,
      created_at        INTEGER NOT NULL,
      started_at        INTEGER NOT NULL,
      finished_at       INTEGER,
      connections_seen  INTEGER,
      records_inserted  INTEGER,
      records_updated   INTEGER
    )
  `);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_linkedin_dma_snapshots_status ON linkedin_dma_snapshots(status)`
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_linkedin_dma_snapshots_pulled_at ON linkedin_dma_snapshots(pulled_at)`
  );
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`DROP TABLE IF EXISTS linkedin_dma_snapshots`);
}
