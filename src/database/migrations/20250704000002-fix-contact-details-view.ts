/**
 * Migration: Fix Contact Details View
 * Created at: 2025-07-04T00:00:02.000Z
 * 
 * This migration recreates the contact_details view to ensure it properly
 * joins with the contact_methods table for primary email and phone.
 */

import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('Fixing contact_details view...');

  try {
    // Drop the existing view if it exists
    await db.exec(`DROP VIEW IF EXISTS contact_details`);

    // Recreate the view with proper joins to contact_methods
    await db.exec(`
      CREATE VIEW contact_details AS
      SELECT 
        c.id,
        c.first_name,
        c.last_name,
        c.notes,
        c.last_contacted,
        c.created_at,
        c.updated_at,
        -- Get primary email from contact_methods
        (SELECT cm.value FROM contact_methods cm 
         WHERE cm.contact_id = c.id 
         AND cm.method_type = 'email' 
         AND cm.is_primary = 1 
         LIMIT 1) as email,
        -- Get primary phone from contact_methods
        (SELECT cm.value FROM contact_methods cm 
         WHERE cm.contact_id = c.id 
         AND cm.method_type = 'phone' 
         AND cm.is_primary = 1 
         LIMIT 1) as phone,
        -- Get primary company from relations/entities
        (SELECT e.name FROM entities e
         JOIN relations r ON e.id = r.to_entity_id
         WHERE r.from_entity_id = c.id 
         AND r.type = 'employment'
         AND e.type = 'Company'
         AND JSON_EXTRACT(r.properties, '$.is_primary') = 1
         LIMIT 1) as company_name,
        -- Get primary company ID
        (SELECT e.id FROM entities e
         JOIN relations r ON e.id = r.to_entity_id
         WHERE r.from_entity_id = c.id 
         AND r.type = 'employment'
         AND e.type = 'Company'
         AND JSON_EXTRACT(r.properties, '$.is_primary') = 1
         LIMIT 1) as company_id,
        -- Get job title from primary employment relation
        (SELECT JSON_EXTRACT(r.properties, '$.role') FROM relations r
         WHERE r.from_entity_id = c.id 
         AND r.type = 'employment'
         AND JSON_EXTRACT(r.properties, '$.is_primary') = 1
         LIMIT 1) as job_title,
        -- Get social media links
        (SELECT cm.value FROM contact_methods cm 
         WHERE cm.contact_id = c.id 
         AND cm.method_type = 'social' 
         AND cm.subtype = 'linkedin'
         LIMIT 1) as linkedin,
        (SELECT cm.value FROM contact_methods cm 
         WHERE cm.contact_id = c.id 
         AND cm.method_type = 'social' 
         AND cm.subtype = 'twitter'
         LIMIT 1) as twitter,
        (SELECT cm.value FROM contact_methods cm 
         WHERE cm.contact_id = c.id 
         AND cm.method_type = 'social' 
         AND cm.subtype = 'website'
         LIMIT 1) as website
      FROM contacts c
    `);

    logger.info('Contact details view recreated successfully');

    // Verify the view works
    const testQuery = await db.prepare(`
      SELECT COUNT(*) as total,
             COUNT(email) as with_email,
             COUNT(phone) as with_phone
      FROM contact_details
    `).get() as { total: number; with_email: number; with_phone: number };

    logger.info('Contact details view statistics:', {
      totalContacts: testQuery.total,
      contactsWithEmail: testQuery.with_email,
      contactsWithPhone: testQuery.with_phone
    });

  } catch (error) {
    logger.error('Failed to fix contact details view:', error as Error);
    throw error;
  }
}

export async function down(db: Database): Promise<void> {
  logger.info('Reverting contact details view to previous version...');

  try {
    // Drop the view
    await db.exec(`DROP VIEW IF EXISTS contact_details`);

    // Recreate the original view (from the graph schema migration)
    await db.exec(`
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

    logger.info('Contact details view reverted successfully');

  } catch (error) {
    logger.error('Failed to revert contact details view:', error as Error);
    throw error;
  }
}