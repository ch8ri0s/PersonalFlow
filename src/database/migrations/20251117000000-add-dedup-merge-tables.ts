// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating dedup and merge tables...');

  // Create duplicate_groups table
  db.exec(`
    CREATE TABLE IF NOT EXISTS duplicate_groups (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL DEFAULT 'Contact',
      confidence_score REAL NOT NULL,
      detection_method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',

      -- Review metadata
      reviewed_at DATETIME,
      reviewed_by TEXT,
      review_decision TEXT,
      review_notes TEXT,

      -- Timestamps
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

      -- Batch review
      batch_id TEXT,
      priority INTEGER DEFAULT 0,

      -- Constraints
      CONSTRAINT chk_confidence_score CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      CONSTRAINT chk_detection_method CHECK (detection_method IN ('vector', 'fuzzy', 'manual')),
      CONSTRAINT chk_status CHECK (status IN ('pending', 'reviewed', 'merged', 'skipped', 'dismissed'))
    )
  `);

  // Create duplicate_group_members table
  db.exec(`
    CREATE TABLE IF NOT EXISTS duplicate_group_members (
      id TEXT PRIMARY KEY,
      duplicate_group_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      field_scores JSON,
      is_representative INTEGER DEFAULT 0,

      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id) ON DELETE CASCADE,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,

      UNIQUE(duplicate_group_id, entity_id)
    )
  `);

  // Create merge_history table
  db.exec(`
    CREATE TABLE IF NOT EXISTS merge_history (
      id TEXT PRIMARY KEY,

      -- Source entities
      source_entity_ids TEXT NOT NULL,
      source_entity_type TEXT NOT NULL,

      -- Target entity
      target_entity_id TEXT NOT NULL,

      -- Merge selections
      field_selections JSON NOT NULL,
      relationship_handling JSON,

      -- Metadata
      merged_by TEXT NOT NULL,
      merged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      merge_strategy TEXT DEFAULT 'manual',

      -- Undo support
      is_undone INTEGER DEFAULT 0,
      undone_at DATETIME,
      undone_by TEXT,
      undo_reason TEXT,

      -- Audit trail
      duplicate_group_id TEXT,

      FOREIGN KEY (target_entity_id) REFERENCES entities(id),
      FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id)
    )
  `);

  // Create contact_snapshots table
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_snapshots (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      entity_type TEXT NOT NULL DEFAULT 'Contact',

      -- Snapshot data
      snapshot_data JSON NOT NULL,
      snapshot_relationships JSON,

      -- Metadata
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      snapshot_reason TEXT DEFAULT 'pre_merge',

      -- Link to merge operation
      merge_history_id TEXT,

      -- TTL for automatic cleanup
      expires_at DATETIME,

      FOREIGN KEY (entity_id) REFERENCES entities(id),
      FOREIGN KEY (merge_history_id) REFERENCES merge_history(id) ON DELETE CASCADE
    )
  `);

  // Create indexes for duplicate_groups
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_duplicate_groups_status ON duplicate_groups(status);
    CREATE INDEX IF NOT EXISTS idx_duplicate_groups_confidence ON duplicate_groups(confidence_score DESC);
    CREATE INDEX IF NOT EXISTS idx_duplicate_groups_created_at ON duplicate_groups(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_duplicate_groups_batch_id ON duplicate_groups(batch_id);
    CREATE INDEX IF NOT EXISTS idx_duplicate_groups_entity_type ON duplicate_groups(entity_type);
  `);

  // Create indexes for duplicate_group_members
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_duplicate_group_members_group ON duplicate_group_members(duplicate_group_id);
    CREATE INDEX IF NOT EXISTS idx_duplicate_group_members_entity ON duplicate_group_members(entity_id);
  `);

  // Create indexes for merge_history
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_merge_history_target ON merge_history(target_entity_id);
    CREATE INDEX IF NOT EXISTS idx_merge_history_merged_at ON merge_history(merged_at DESC);
    CREATE INDEX IF NOT EXISTS idx_merge_history_merged_by ON merge_history(merged_by);
    CREATE INDEX IF NOT EXISTS idx_merge_history_is_undone ON merge_history(is_undone);
    CREATE INDEX IF NOT EXISTS idx_merge_history_duplicate_group ON merge_history(duplicate_group_id);
  `);

  // Create indexes for contact_snapshots
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contact_snapshots_entity ON contact_snapshots(entity_id);
    CREATE INDEX IF NOT EXISTS idx_contact_snapshots_merge_history ON contact_snapshots(merge_history_id);
    CREATE INDEX IF NOT EXISTS idx_contact_snapshots_created_at ON contact_snapshots(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_contact_snapshots_expires_at ON contact_snapshots(expires_at);
  `);

  console.log('Dedup and merge tables created successfully');
  console.log('✓ duplicate_groups table');
  console.log('✓ duplicate_group_members table');
  console.log('✓ merge_history table');
  console.log('✓ contact_snapshots table');
  console.log('✓ All indexes created');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping dedup and merge tables...');

  // Drop tables in reverse order due to foreign key constraints
  db.exec(`
    DROP TABLE IF EXISTS contact_snapshots;
    DROP TABLE IF EXISTS merge_history;
    DROP TABLE IF EXISTS duplicate_group_members;
    DROP TABLE IF EXISTS duplicate_groups;
  `);

  console.log('Dedup and merge tables dropped');
}
