// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS offline_queue (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 3,
      last_error TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_offline_queue_created_at
      ON offline_queue(created_at);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec('DROP TABLE IF EXISTS offline_queue;');
}
