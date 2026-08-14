// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 52.2 (Phase A): aggregation-exceptions rule store.
 *
 * Introduces `aggregation_rules`, a substrate for "keep together" /
 * "keep separate" decisions between two `contact_source_records` (or
 * entities), keyed by an order-normalized (record_a, record_b) pair via the
 * UNIQUE constraint. This is additive infrastructure only — no existing
 * merge/dismiss code path writes to it yet (that wiring is Phase B).
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating aggregation_rules table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS aggregation_rules (
      id         TEXT PRIMARY KEY,
      record_a   TEXT NOT NULL,
      record_b   TEXT NOT NULL,
      rule       TEXT NOT NULL CHECK (rule IN ('keep_together','keep_separate')),
      source     TEXT NOT NULL CHECK (source IN ('manual_merge','dismiss','auto','migration')),
      created_at INTEGER NOT NULL,
      created_by TEXT,
      UNIQUE (record_a, record_b)
    )
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_aggregation_rules_record_a
      ON aggregation_rules(record_a);
    CREATE INDEX IF NOT EXISTS idx_aggregation_rules_record_b
      ON aggregation_rules(record_b);
  `);

  console.log('aggregation_rules table created successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping aggregation_rules table...');

  db.exec(`DROP TABLE IF EXISTS aggregation_rules;`);

  console.log('aggregation_rules table dropped');
}
