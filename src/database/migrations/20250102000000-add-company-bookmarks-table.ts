/**
 * Migration: add-company-bookmarks-table
 * Created at: 2025-01-02
 * 
 * This migration adds the company_bookmarks table for tracking bookmarked companies.
 */
import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  console.log('Running migration: add-company-bookmarks-table (up)');

  // Create the company_bookmarks table
  db.exec(`
    CREATE TABLE IF NOT EXISTS company_bookmarks (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    );
  `);
  console.log('Created company_bookmarks table');

  // Create index for fast lookups
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_company_bookmarks_company ON company_bookmarks(company_id);
  `);
  console.log('Created index on company_bookmarks.company_id');

  console.log('Migration completed successfully');
}

export async function down(db: Database): Promise<void> {
  console.log('Running migration: add-company-bookmarks-table (down)');

  // Drop the index first
  db.exec(`DROP INDEX IF EXISTS idx_company_bookmarks_company;`);
  console.log('Dropped index on company_bookmarks.company_id');

  // Drop the table
  db.exec(`DROP TABLE IF EXISTS company_bookmarks;`);
  console.log('Dropped company_bookmarks table');

  console.log('Migration rollback completed successfully');
} 