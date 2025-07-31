/**
 * Migration: add-contact-tags-table
 * Created at: 2025-07-27
 *
 * This migration adds tables for contact tags and tag management
 */
import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  // Create the tags table first
  db.exec(`
    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      color TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Create the contact_tags junction table
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_tags (
      contact_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (contact_id, tag_id),
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
      FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
    );
  `);

  // Create indexes for performance
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contact_tags_contact_id ON contact_tags(contact_id);
    CREATE INDEX IF NOT EXISTS idx_contact_tags_tag_id ON contact_tags(tag_id);
    CREATE INDEX IF NOT EXISTS idx_tags_name ON tags(name);
  `);
}

export async function down(db: Database): Promise<void> {
  // Drop indexes and tables in reverse order
  db.exec(`
    DROP INDEX IF EXISTS idx_tags_name;
    DROP INDEX IF EXISTS idx_contact_tags_tag_id;
    DROP INDEX IF EXISTS idx_contact_tags_contact_id;
    DROP TABLE IF EXISTS contact_tags;
    DROP TABLE IF EXISTS tags;
  `);
}