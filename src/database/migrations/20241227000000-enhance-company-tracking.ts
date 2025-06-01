/**
 * Migration: enhance-company-tracking
 * Created at: 2024-12-27
 * This migration enhances the company tracking functionality
 */
import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  console.log('Running migration: enhance-company-tracking (up)');

  // Add columns to companies table
  try {
    db.exec(`ALTER TABLE companies ADD COLUMN domain TEXT;`);
    db.exec(`ALTER TABLE companies ADD COLUMN sector TEXT;`);
    db.exec(`ALTER TABLE companies ADD COLUMN confidence_score REAL;`);
    console.log('Added columns to companies table');
  } catch (error) {
    console.log('Some columns might already exist in companies table');
  }

  // Add indexes for performance
  db.exec(`CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies(domain);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_companies_sector ON companies(sector);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_companies_industry ON companies(industry);`);

  // Add columns to people_companies table for better tracking
  try {
    db.exec(`ALTER TABLE people_companies ADD COLUMN confidence_score REAL;`);
    db.exec(`ALTER TABLE people_companies ADD COLUMN detection_method TEXT DEFAULT 'manual';`);
    console.log('Added columns to people_companies table');
  } catch (error) {
    console.log('Some columns might already exist in people_companies table');
  }

  console.log('Migration enhance-company-tracking completed successfully');
}

export async function down(db: Database): Promise<void> {
  console.log('Running migration: enhance-company-tracking (down)');

  // Drop indexes (SQLite doesn't support DROP COLUMN)
  db.exec(`DROP INDEX IF EXISTS idx_companies_domain;`);
  db.exec(`DROP INDEX IF EXISTS idx_companies_sector;`);
  db.exec(`DROP INDEX IF EXISTS idx_companies_industry;`);

  console.log('Migration enhance-company-tracking rollback completed');
}
