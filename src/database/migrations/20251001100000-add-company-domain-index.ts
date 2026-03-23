// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Add company domain index for fast company lookup by email domain
 * Enables company extraction from email addresses
 */
export async function up(db: Database.Database): Promise<void> {
  console.log('Adding company domain index for fast lookup...');

  // Add index on company domain property for fast email domain matching
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_company_domain
    ON entities(json_extract(properties, '$.domain'))
    WHERE type = 'Company' AND deleted_at IS NULL;
  `);

  console.log('✓ Company domain index created');
  console.log('  - Fast lookup: companies by email domain');
  console.log('  - Supports: Auto-suggest companies from email addresses');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Removing company domain index...');

  db.exec(`DROP INDEX IF EXISTS idx_company_domain`);

  console.log('✓ Company domain index removed');
}
