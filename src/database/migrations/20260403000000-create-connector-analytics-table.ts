// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Create connector_analytics table for tracking connector sync metrics.
 * Previously created at runtime by ConnectorAnalyticsService.initialize().
 * Epic A3.3 — persistence hygiene.
 */
export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS connector_analytics (
      id TEXT PRIMARY KEY,
      connector_name TEXT NOT NULL,
      integration_id TEXT NOT NULL,
      sync_type TEXT NOT NULL CHECK(sync_type IN ('full', 'incremental', 'manual')),
      start_time DATETIME NOT NULL,
      end_time DATETIME NOT NULL,
      success BOOLEAN NOT NULL,
      item_count INTEGER DEFAULT 0,
      data_volume INTEGER DEFAULT 0,
      response_time INTEGER NOT NULL,
      error TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_analytics_connector ON connector_analytics(connector_name)`
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_analytics_integration ON connector_analytics(integration_id)`
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_analytics_success ON connector_analytics(success)`
  );
}

export async function down(db: Database.Database): Promise<void> {
  db.exec('DROP INDEX IF EXISTS idx_analytics_connector');
  db.exec('DROP INDEX IF EXISTS idx_analytics_integration');
  db.exec('DROP INDEX IF EXISTS idx_analytics_success');
  db.exec('DROP TABLE IF EXISTS connector_analytics');
}
