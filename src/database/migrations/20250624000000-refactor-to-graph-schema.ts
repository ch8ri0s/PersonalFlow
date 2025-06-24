/**
 * Migration: Refactor to Graph-First Data Model
 * 
 * This migration transforms PersonalFlow CRM from a traditional relational model
 * to a graph-first architecture for better flexibility and relationship modeling.
 * 
 * Key Changes:
 * 1. Strip multi-value columns from contacts table
 * 2. Create unified contact_methods table 
 * 3. Enhance graph tables (entities, observations, relations)
 * 4. Migrate existing data to new structure
 * 5. Add comprehensive indexes for graph traversals
 */

import { logger } from '../../utils/logger';
import type { DatabaseService } from '../../types/services';

export const up = async (db: DatabaseService): Promise<void> => {
  logger.info('Starting graph-first schema refactor...');

  try {
    // Begin transaction for data integrity
    await db.beginTransaction();

    // Step 1: Create new graph-first tables
    logger.info('Creating new graph-first tables...');

    // Enhanced entities table for graph nodes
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

    // Enhanced observations table for entity attributes
    await db.dbRun(`
      CREATE TABLE IF NOT EXISTS observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        type TEXT NOT NULL,
        content TEXT NOT NULL,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      )
    `);

    // Enhanced relations table for graph edges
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

    // Unified contact_methods table
    await db.dbRun(`
      CREATE TABLE IF NOT EXISTS contact_methods (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        method_type TEXT NOT NULL,
        subtype TEXT,
        value TEXT NOT NULL,
        is_primary BOOLEAN DEFAULT 0,
        metadata JSON,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
        CHECK (method_type IN ('email', 'phone', 'meeting', 'address', 'social'))
      )
    `);

    // Step 2: Create backup of contacts table structure
    logger.info('Creating backup of existing contacts table...');
    
    await db.dbRun(`
      CREATE TABLE contacts_backup AS 
      SELECT * FROM contacts
    `);

    // Step 3: Migrate existing contact data to contact_methods
    logger.info('Migrating contact emails to contact_methods...');
    
    // Migrate contact_emails
    const contactEmails = await db.dbAll(`
      SELECT id, contact_id, email, type, is_primary, created_at 
      FROM contact_emails
    `);

    for (const email of contactEmails) {
      await db.dbRun(`
        INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata, created_at)
        VALUES (?, ?, 'email', ?, ?, ?, ?, ?)
      `, [
        email.id,
        email.contact_id,
        email.type,
        email.email,
        email.is_primary,
        JSON.stringify({ original_table: 'contact_emails' }),
        email.created_at
      ]);
    }

    logger.info('Migrating contact phones to contact_methods...');
    
    // Migrate contact_phones
    const contactPhones = await db.dbAll(`
      SELECT id, contact_id, phone, type, is_whatsapp, is_primary, created_at 
      FROM contact_phones
    `);

    for (const phone of contactPhones) {
      await db.dbRun(`
        INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata, created_at)
        VALUES (?, ?, 'phone', ?, ?, ?, ?, ?)
      `, [
        phone.id,
        phone.contact_id,
        phone.type,
        phone.phone,
        phone.is_primary,
        JSON.stringify({ 
          is_whatsapp: phone.is_whatsapp,
          original_table: 'contact_phones' 
        }),
        phone.created_at
      ]);
    }

    logger.info('Migrating contact meeting IDs to contact_methods...');
    
    // Migrate contact_meeting_ids
    const contactMeetings = await db.dbAll(`
      SELECT id, contact_id, platform, meeting_id, is_primary, created_at 
      FROM contact_meeting_ids
    `);

    for (const meeting of contactMeetings) {
      await db.dbRun(`
        INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata, created_at)
        VALUES (?, ?, 'meeting', ?, ?, ?, ?, ?)
      `, [
        meeting.id,
        meeting.contact_id,
        meeting.platform,
        meeting.meeting_id,
        meeting.is_primary,
        JSON.stringify({ original_table: 'contact_meeting_ids' }),
        meeting.created_at
      ]);
    }

    logger.info('Migrating contact addresses to contact_methods...');
    
    // Migrate contact_addresses
    const contactAddresses = await db.dbAll(`
      SELECT id, contact_id, street, city, state, postal_code, country, type, is_primary, created_at 
      FROM contact_addresses
    `);

    for (const address of contactAddresses) {
      const addressValue = [address.street, address.city, address.state, address.postal_code, address.country]
        .filter(Boolean)
        .join(', ');
      
      await db.dbRun(`
        INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata, created_at)
        VALUES (?, ?, 'address', ?, ?, ?, ?, ?)
      `, [
        address.id,
        address.contact_id,
        address.type,
        addressValue,
        address.is_primary,
        JSON.stringify({
          street: address.street,
          city: address.city,
          state: address.state,
          postal_code: address.postal_code,
          country: address.country,
          original_table: 'contact_addresses'
        }),
        address.created_at
      ]);
    }

    // Step 4: Migrate direct contact fields to contact_methods
    logger.info('Migrating direct contact fields to contact_methods...');
    
    const contactsWithDirectData = await db.dbAll(`
      SELECT id, email, phone, linkedin, twitter, website 
      FROM contacts 
      WHERE email IS NOT NULL OR phone IS NOT NULL OR linkedin IS NOT NULL OR twitter IS NOT NULL OR website IS NOT NULL
    `);

    for (const contact of contactsWithDirectData) {
      // Migrate direct email
      if (contact.email) {
        const emailId = require('crypto').randomUUID();
        await db.dbRun(`
          INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata)
          VALUES (?, ?, 'email', 'work', ?, 1, ?)
        `, [
          emailId,
          contact.id,
          contact.email,
          JSON.stringify({ source: 'direct_contact_field', migrated: true })
        ]);
      }

      // Migrate direct phone
      if (contact.phone) {
        const phoneId = require('crypto').randomUUID();
        await db.dbRun(`
          INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata)
          VALUES (?, ?, 'phone', 'work', ?, 1, ?)
        `, [
          phoneId,
          contact.id,
          contact.phone,
          JSON.stringify({ source: 'direct_contact_field', migrated: true })
        ]);
      }

      // Migrate social media links
      if (contact.linkedin) {
        const linkedinId = require('crypto').randomUUID();
        await db.dbRun(`
          INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata)
          VALUES (?, ?, 'social', 'linkedin', ?, 1, ?)
        `, [
          linkedinId,
          contact.id,
          contact.linkedin,
          JSON.stringify({ source: 'direct_contact_field', migrated: true })
        ]);
      }

      if (contact.twitter) {
        const twitterId = require('crypto').randomUUID();
        await db.dbRun(`
          INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata)
          VALUES (?, ?, 'social', 'twitter', ?, 1, ?)
        `, [
          twitterId,
          contact.id,
          contact.twitter,
          JSON.stringify({ source: 'direct_contact_field', migrated: true })
        ]);
      }

      if (contact.website) {
        const websiteId = require('crypto').randomUUID();
        await db.dbRun(`
          INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata)
          VALUES (?, ?, 'social', 'website', ?, 1, ?)
        `, [
          websiteId,
          contact.id,
          contact.website,
          JSON.stringify({ source: 'direct_contact_field', migrated: true })
        ]);
      }
    }

    // Step 5: Migrate companies to entities
    logger.info('Migrating companies to entities table...');
    
    const companies = await db.dbAll(`
      SELECT id, name, domain, industry, sector, size, location, website, linkedin, description, logo_url, confidence_score, created_at, updated_at
      FROM companies
    `);

    for (const company of companies) {
      await db.dbRun(`
        INSERT INTO entities (id, type, name, description, properties, created_at, updated_at)
        VALUES (?, 'Company', ?, ?, ?, ?, ?)
      `, [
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
          confidence_score: company.confidence_score,
          original_table: 'companies'
        }),
        company.created_at,
        company.updated_at
      ]);
    }

    // Step 6: Migrate people_companies relationships to relations
    logger.info('Migrating people-company relationships to relations table...');
    
    const peopleCompanies = await db.dbAll(`
      SELECT id, contact_id, company_id, role, start_date, end_date, is_primary, confidence_score, detection_method, created_at
      FROM people_companies
    `);

    for (const relationship of peopleCompanies) {
      await db.dbRun(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, type, properties, confidence, created_at)
        VALUES (?, ?, ?, 'employment', ?, ?, ?)
      `, [
        relationship.id,
        relationship.contact_id,
        relationship.company_id,
        JSON.stringify({
          role: (relationship as any).role,
          start_date: (relationship as any).start_date,
          end_date: (relationship as any).end_date,
          is_primary: (relationship as any).is_primary,
          detection_method: (relationship as any).detection_method,
          original_table: 'people_companies'
        }),
        relationship.confidence_score || 1.0,
        relationship.created_at
      ]);
    }

    // Step 7: Create streamlined contacts table
    logger.info('Creating new streamlined contacts table...');
    
    await db.dbRun(`DROP TABLE contacts`);
    
    await db.dbRun(`
      CREATE TABLE contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        notes TEXT,
        last_contacted DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Migrate core contact data to new table
    await db.dbRun(`
      INSERT INTO contacts (id, first_name, last_name, notes, last_contacted, created_at, updated_at)
      SELECT id, first_name, last_name, notes, last_contacted, created_at, updated_at
      FROM contacts_backup
    `);

    // Step 8: Create comprehensive indexes for graph traversals
    logger.info('Creating graph traversal indexes...');
    
    // Entity indexes
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_entities_created_at ON entities(created_at)`);

    // Observation indexes
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_observations_entity_id ON observations(entity_id)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(type)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_observations_confidence ON observations(confidence)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_observations_entity_type ON observations(entity_id, type)`);

    // Relation indexes
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_relations_from_entity ON relations(from_entity_id)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_relations_to_entity ON relations(to_entity_id)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(type)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_relations_confidence ON relations(confidence)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_relations_from_to ON relations(from_entity_id, to_entity_id)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_relations_type_confidence ON relations(type, confidence)`);

    // Contact method indexes
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_contact_methods_contact_id ON contact_methods(contact_id)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_contact_methods_method_type ON contact_methods(method_type)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_contact_methods_value ON contact_methods(value)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_contact_methods_primary ON contact_methods(method_type, is_primary)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_contact_methods_type_subtype ON contact_methods(method_type, subtype)`);
    await db.dbRun(`CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_methods_primary_per_type ON contact_methods(contact_id, method_type) WHERE is_primary = 1`);

    // Contact indexes
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(first_name, last_name)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_contacts_last_contacted ON contacts(last_contacted)`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_contacts_created_at ON contacts(created_at)`);

    // Step 9: Drop old tables
    logger.info('Dropping legacy tables...');
    
    await db.dbRun(`DROP TABLE IF EXISTS contact_emails`);
    await db.dbRun(`DROP TABLE IF EXISTS contact_phones`);
    await db.dbRun(`DROP TABLE IF EXISTS contact_meeting_ids`);
    await db.dbRun(`DROP TABLE IF EXISTS contact_addresses`);
    await db.dbRun(`DROP TABLE IF EXISTS people_companies`);
    await db.dbRun(`DROP TABLE IF EXISTS companies`);
    await db.dbRun(`DROP TABLE IF EXISTS contacts_backup`);

    // Step 10: Create helpful views for backward compatibility
    logger.info('Creating compatibility views...');
    
    // Contact details view with primary contact methods
    await db.dbRun(`
      CREATE VIEW IF NOT EXISTS contact_details AS
      SELECT 
        c.*,
        primary_email.value as email,
        primary_phone.value as phone,
        primary_company.name as company_name,
        primary_company.id as company_id
      FROM contacts c
      LEFT JOIN contact_methods primary_email ON c.id = primary_email.contact_id 
        AND primary_email.method_type = 'email' AND primary_email.is_primary = 1
      LEFT JOIN contact_methods primary_phone ON c.id = primary_phone.contact_id 
        AND primary_phone.method_type = 'phone' AND primary_phone.is_primary = 1
      LEFT JOIN relations employment ON c.id = employment.from_entity_id 
        AND employment.type = 'employment' 
        AND JSON_EXTRACT(employment.properties, '$.is_primary') = 1
      LEFT JOIN entities primary_company ON employment.to_entity_id = primary_company.id 
        AND primary_company.type = 'Company'
    `);

    // Company details view
    await db.dbRun(`
      CREATE VIEW IF NOT EXISTS company_details AS
      SELECT 
        e.*,
        COUNT(DISTINCT employment.from_entity_id) as contact_count
      FROM entities e
      LEFT JOIN relations employment ON e.id = employment.to_entity_id 
        AND employment.type = 'employment'
      WHERE e.type = 'Company'
      GROUP BY e.id
    `);

    // Contact methods summary view
    await db.dbRun(`
      CREATE VIEW IF NOT EXISTS contact_methods_summary AS
      SELECT 
        contact_id,
        GROUP_CONCAT(CASE WHEN method_type = 'email' AND is_primary = 1 THEN value END) as primary_email,
        GROUP_CONCAT(CASE WHEN method_type = 'phone' AND is_primary = 1 THEN value END) as primary_phone,
        COUNT(CASE WHEN method_type = 'email' THEN 1 END) as email_count,
        COUNT(CASE WHEN method_type = 'phone' THEN 1 END) as phone_count,
        COUNT(CASE WHEN method_type = 'address' THEN 1 END) as address_count,
        COUNT(CASE WHEN method_type = 'social' THEN 1 END) as social_count
      FROM contact_methods
      GROUP BY contact_id
    `);

    // Commit transaction
    await db.commitTransaction();

    logger.info('Graph-first schema refactor completed successfully');

    // Log migration statistics
    const entityCount = await db.dbGet(`SELECT COUNT(*) as count FROM entities`);
    const relationCount = await db.dbGet(`SELECT COUNT(*) as count FROM relations`);
    const contactMethodCount = await db.dbGet(`SELECT COUNT(*) as count FROM contact_methods`);

    logger.info('Migration statistics:', {
      entities_created: (entityCount as any).count,
      relations_created: (relationCount as any).count,
      contact_methods_created: (contactMethodCount as any).count
    });

  } catch (error) {
    // Rollback on error
    await db.rollbackTransaction();
    logger.error('Graph-first schema refactor failed:', error as Error);
    throw error;
  }
};

export const down = async (db: DatabaseService): Promise<void> => {
  logger.info('Rolling back graph-first schema refactor...');

  try {
    await db.beginTransaction();

    // This is a complex rollback - for safety, we'll recreate the original structure
    // and attempt to restore data from the graph tables
    
    logger.warn('Rollback for graph-first refactor is complex and may result in data loss');
    logger.warn('Consider restoring from backup instead');

    // Recreate original tables (simplified version)
    await db.dbRun(`
      CREATE TABLE IF NOT EXISTS contact_emails (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        email TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'work',
        is_primary BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);

    await db.dbRun(`
      CREATE TABLE IF NOT EXISTS contact_phones (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        phone TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'work',
        is_whatsapp BOOLEAN DEFAULT 0,
        is_primary BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);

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

    await db.dbRun(`
      CREATE TABLE IF NOT EXISTS people_companies (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        role TEXT,
        start_date DATE,
        end_date DATE,
        is_primary BOOLEAN DEFAULT 0,
        confidence_score REAL,
        detection_method TEXT DEFAULT 'manual',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
        FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
      )
    `);

    // TODO: Add data restoration logic here
    // This would involve parsing the graph data back to relational format

    await db.commitTransaction();
    logger.info('Rollback completed');

  } catch (error) {
    await db.rollbackTransaction();
    logger.error('Rollback failed:', error as Error);
    throw error;
  }
};