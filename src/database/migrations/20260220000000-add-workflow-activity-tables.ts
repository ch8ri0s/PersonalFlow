// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workflow_activities (
      id TEXT PRIMARY KEY,
      workflow_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      title TEXT NOT NULL,
      current_stage TEXT,
      total_stages INTEGER NOT NULL DEFAULT 0,
      completed_stages INTEGER NOT NULL DEFAULT 0,
      progress_percent REAL NOT NULL DEFAULT 0,
      items_total INTEGER NOT NULL DEFAULT 0,
      items_processed INTEGER NOT NULL DEFAULT 0,
      started_at TEXT,
      completed_at TEXT,
      estimated_remaining_seconds REAL,
      error_message TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      context TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_workflow_activities_status_started
      ON workflow_activities(status, started_at DESC);

    CREATE INDEX IF NOT EXISTS idx_workflow_activities_type_status
      ON workflow_activities(workflow_type, status);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`
    DROP INDEX IF EXISTS idx_workflow_activities_type_status;
    DROP INDEX IF EXISTS idx_workflow_activities_status_started;
    DROP TABLE IF EXISTS workflow_activities;
  `);
}
