/**
 * Migration: Add contact enrichment log table
 * 
 * This migration adds a table to track enrichment history for contacts,
 * including confidence scores, sources, and agents used for enrichment.
 */

import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('Running migration: add-contact-enrichment-log');

  try {
    // Create the contact_enrichment_log table
    db.exec(`
      CREATE TABLE contact_enrichment_log (
        id TEXT PRIMARY KEY,                      -- UUID v4
        contact_id TEXT NOT NULL,                 -- FK to contacts
        enrichment_type TEXT NOT NULL,            -- 'social', 'title', 'company', etc.
        field_updated TEXT NOT NULL,              -- Field in contacts or contact_methods
        previous_value TEXT,
        new_value TEXT,
        confidence_score REAL DEFAULT 0.8,        -- Confidence from model or heuristic
        source TEXT,                              -- 'linkedin', 'google', 'wikipedia', etc.
        enrichment_agent TEXT,                    -- 'mistral-7b', 'fire-enrich', 'public-scraper', etc.
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);

    // Create indexes for efficient querying
    db.exec(`
      CREATE INDEX idx_enrichment_contact_id ON contact_enrichment_log(contact_id)
    `);

    db.exec(`
      CREATE INDEX idx_enrichment_created_at ON contact_enrichment_log(created_at)
    `);

    db.exec(`
      CREATE INDEX idx_enrichment_confidence ON contact_enrichment_log(confidence_score)
    `);

    db.exec(`
      CREATE INDEX idx_enrichment_type ON contact_enrichment_log(enrichment_type)
    `);

    logger.info('Successfully created contact_enrichment_log table and indexes');
  } catch (error) {
    logger.error('Error in migration add-contact-enrichment-log:', { error });
    throw error;
  }
}

export async function down(db: Database): Promise<void> {
  logger.info('Rolling back migration: add-contact-enrichment-log');

  try {
    // Drop indexes first
    db.exec('DROP INDEX IF EXISTS idx_enrichment_type');
    db.exec('DROP INDEX IF EXISTS idx_enrichment_confidence');
    db.exec('DROP INDEX IF EXISTS idx_enrichment_created_at');
    db.exec('DROP INDEX IF EXISTS idx_enrichment_contact_id');

    // Drop the table
    db.exec('DROP TABLE IF EXISTS contact_enrichment_log');

    logger.info('Successfully rolled back contact_enrichment_log table');
  } catch (error) {
    logger.error('Error rolling back migration add-contact-enrichment-log:', { error });
    throw error;
  }
}