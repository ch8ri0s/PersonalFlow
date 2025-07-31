/**
 * Migration: Sync Companies to Entities Table
 * 
 * This migration ensures all companies exist in both the companies table
 * and the entities table for the graph-first data model.
 */

import { logger } from '../../utils/logger';
import type { DatabaseService } from '../../types/services';

export const up = async (db: DatabaseService): Promise<void> => {
  logger.info('Starting company-to-entities sync migration...');

  try {
    await db.beginTransaction();

    // First, ensure the companies table exists (it might have been dropped)
    await db.dbRun(`
      CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        domain TEXT,
        industry TEXT,
        sector TEXT,
        size TEXT,
        location TEXT,
        website TEXT,
        linkedin TEXT,
        description TEXT,
        logo_url TEXT,
        confidence_score REAL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Ensure the entities table exists
    await db.dbRun(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        properties JSON,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Ensure the relations table exists
    await db.dbRun(`
      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        type TEXT NOT NULL,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      )
    `);

    // Migrate existing companies from entities table back to companies table if needed
    const entitiesAsCompanies = await db.dbAll(`
      SELECT * FROM entities WHERE type = 'Company'
    `);

    for (const entity of entitiesAsCompanies) {
      const properties = JSON.parse(entity.properties || '{}');
      
      // Check if company already exists in companies table
      const existingCompany = await db.dbGet(
        'SELECT id FROM companies WHERE id = ?',
        [entity.id]
      );

      if (!existingCompany) {
        // Insert into companies table
        await db.dbRun(
          `INSERT INTO companies (
            id, name, domain, industry, sector, size, location, website, 
            linkedin, description, logo_url, confidence_score, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            entity.id,
            entity.name,
            properties.domain,
            properties.industry,
            properties.sector,
            properties.size,
            properties.location,
            properties.website,
            properties.linkedin,
            entity.description,
            properties.logo_url,
            properties.confidence_score || 1.0,
            entity.created_at,
            entity.updated_at
          ]
        );
      }
    }

    // Now sync companies from companies table to entities table
    const companies = await db.dbAll('SELECT * FROM companies');

    for (const company of companies) {
      // Check if already exists in entities
      const existingEntity = await db.dbGet(
        'SELECT id FROM entities WHERE id = ? AND type = ?',
        [company.id, 'Company']
      );

      if (!existingEntity) {
        // Insert into entities table
        await db.dbRun(
          `INSERT INTO entities (id, type, name, description, properties, created_at, updated_at)
           VALUES (?, 'Company', ?, ?, ?, ?, ?)`,
          [
            company.id,
            company.name,
            company.description,
            JSON.stringify({
              domain: company.domain,
              industry: company.industry,
              sector: company.sector,
              size: company.size,
              location: company.location,
              website: company.website,
              linkedin: company.linkedin,
              logo_url: company.logo_url,
              confidence_score: company.confidence_score
            }),
            company.created_at,
            company.updated_at
          ]
        );
      }
    }

    // Create indexes if they don't exist
    await db.dbRun('CREATE INDEX IF NOT EXISTS idx_companies_name ON companies(name)');
    await db.dbRun('CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies(domain)');
    await db.dbRun('CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)');
    await db.dbRun('CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)');
    await db.dbRun('CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(type)');
    await db.dbRun('CREATE INDEX IF NOT EXISTS idx_relations_from_entity ON relations(from_entity_id)');
    await db.dbRun('CREATE INDEX IF NOT EXISTS idx_relations_to_entity ON relations(to_entity_id)');

    await db.commitTransaction();

    // Log statistics
    const companyCount = await db.dbGet('SELECT COUNT(*) as count FROM companies');
    const entityCount = await db.dbGet('SELECT COUNT(*) as count FROM entities WHERE type = ?', ['Company']);
    
    logger.info('Company-to-entities sync completed', {
      companies_count: (companyCount as any).count,
      entity_companies_count: (entityCount as any).count
    });

  } catch (error) {
    await db.rollbackTransaction();
    logger.error('Company-to-entities sync failed:', error as Error);
    throw error;
  }
};

export const down = async (db: DatabaseService): Promise<void> => {
  logger.info('Rolling back company-to-entities sync...');
  // This migration doesn't need a rollback as it only syncs data
  logger.info('No rollback needed for sync migration');
};