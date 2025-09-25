/**
 * Migration to add performance indexes for commonly queried fields
 * This addresses critical performance issues identified in code review
 */

import { Database } from 'better-sqlite3-multiple-ciphers';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('🔄 Creating performance indexes...');

  db.exec(`
    -- Add index for contact methods (frequently searched)
    CREATE INDEX IF NOT EXISTS idx_contact_methods_type_value 
    ON contact_methods(method_type, value);

    -- Add index for contacts names (for search)
    CREATE INDEX IF NOT EXISTS idx_contacts_names 
    ON contacts(first_name, last_name);

    -- Add index for companies name lookup
    CREATE INDEX IF NOT EXISTS idx_companies_name 
    ON companies(name);

    -- Add index for companies domain lookup
    CREATE INDEX IF NOT EXISTS idx_companies_domain 
    ON companies(domain);

    -- Add index for companies industry
    CREATE INDEX IF NOT EXISTS idx_companies_industry 
    ON companies(industry);

    -- Add index for employments (contact to company links)
    CREATE INDEX IF NOT EXISTS idx_employments_contact 
    ON employments(contact_id);

    CREATE INDEX IF NOT EXISTS idx_employments_company 
    ON employments(company_id);

    -- Add compound index for employment lookup
    CREATE INDEX IF NOT EXISTS idx_employments_contact_company 
    ON employments(contact_id, company_id);
  `);

  logger.info('✅ Performance indexes created successfully');
}

export async function down(db: Database): Promise<void> {
  logger.info('🔄 Dropping performance indexes...');
  
  db.exec(`
    -- Drop all indexes in reverse order
    DROP INDEX IF EXISTS idx_employments_contact_company;
    DROP INDEX IF EXISTS idx_employments_company;
    DROP INDEX IF EXISTS idx_employments_contact;
    DROP INDEX IF EXISTS idx_companies_industry;
    DROP INDEX IF EXISTS idx_companies_domain;
    DROP INDEX IF EXISTS idx_companies_name;
    DROP INDEX IF EXISTS idx_contacts_names;
    DROP INDEX IF EXISTS idx_contact_methods_type_value;
  `);

  logger.info('✅ Performance indexes dropped successfully');
}