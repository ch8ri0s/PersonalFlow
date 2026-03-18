// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS detected_changes (
      id TEXT PRIMARY KEY,
      sync_state_id TEXT NOT NULL,
      contact_id TEXT,
      change_type TEXT NOT NULL CHECK(change_type IN ('field_update','company_change','new_fields','deleted')),
      field_diffs TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','ignored','applied')),
      detected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolved_at DATETIME,
      FOREIGN KEY (sync_state_id) REFERENCES apple_sync_state(id) ON DELETE CASCADE,
      FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);

  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_detected_changes_status ON detected_changes(status)`
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_detected_changes_contact ON detected_changes(contact_id)`
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_detected_changes_sync_state ON detected_changes(sync_state_id)`
  );
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`DROP TABLE IF EXISTS detected_changes`);
}
