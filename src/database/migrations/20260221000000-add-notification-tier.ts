// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    ALTER TABLE workflow_activities
    ADD COLUMN notification_tier TEXT NOT NULL DEFAULT 'toast';
  `);
}

export async function down(db: Database.Database): Promise<void> {
  // SQLite does not support DROP COLUMN before 3.35.0
  // Recreate table without notification_tier column
  db.exec(`
    CREATE TABLE workflow_activities_backup AS SELECT
      id, workflow_type, status, title, current_stage, total_stages,
      completed_stages, progress_percent, items_total, items_processed,
      started_at, completed_at, estimated_remaining_seconds,
      error_message, retry_count, context, created_at, updated_at
    FROM workflow_activities;
    DROP TABLE workflow_activities;
    ALTER TABLE workflow_activities_backup RENAME TO workflow_activities;
  `);
}
