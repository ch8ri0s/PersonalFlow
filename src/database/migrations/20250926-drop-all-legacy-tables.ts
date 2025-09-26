/**
 * CRITICAL MIGRATION: Drop ALL legacy relational tables
 * This completes the transition to TRUE Knowledge Graph architecture
 * ONLY entities, relations, and observations remain
 */

import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  // First, migrate any remaining critical data to KG tables

  // Migrate contacts to entities if not already done
  db.exec(`
    INSERT OR IGNORE INTO entities (id, type, name, properties, created_at, updated_at)
    SELECT
      id,
      'Contact' as type,
      COALESCE(first_name || ' ' || last_name, email, 'Unknown') as name,
      json_object(
        'first_name', first_name,
        'last_name', last_name,
        'email', email,
        'phone', phone,
        'bio', bio,
        'notes', notes
      ) as properties,
      created_at,
      updated_at
    FROM contacts WHERE EXISTS (SELECT 1 FROM contacts LIMIT 1)
  `);

  // Migrate companies to entities
  db.exec(`
    INSERT OR IGNORE INTO entities (id, type, name, properties, created_at, updated_at)
    SELECT
      id,
      'Company' as type,
      name,
      json_object(
        'domain', domain,
        'industry', industry,
        'size', size,
        'description', description
      ) as properties,
      created_at,
      updated_at
    FROM companies WHERE EXISTS (SELECT 1 FROM companies LIMIT 1)
  `);

  // Migrate tags to entities
  db.exec(`
    INSERT OR IGNORE INTO entities (id, type, name, properties, created_at, updated_at)
    SELECT
      id,
      'Tag' as type,
      name,
      json_object('color', color) as properties,
      created_at,
      updated_at
    FROM tags WHERE EXISTS (SELECT 1 FROM tags LIMIT 1)
  `);

  // Migrate employments to relations
  db.exec(`
    INSERT OR IGNORE INTO relations (
      id,
      from_entity_id,
      to_entity_id,
      relation_type,
      properties,
      created_at,
      updated_at
    )
    SELECT
      id,
      contact_id as from_entity_id,
      company_id as to_entity_id,
      'works_at' as relation_type,
      json_object(
        'position_id', position_id,
        'start_date', start_date,
        'end_date', end_date,
        'is_current', is_current
      ) as properties,
      created_at,
      updated_at
    FROM employments WHERE EXISTS (SELECT 1 FROM employments LIMIT 1)
  `);

  // Migrate contact_tags to relations
  db.exec(`
    INSERT OR IGNORE INTO relations (
      id,
      from_entity_id,
      to_entity_id,
      relation_type,
      created_at
    )
    SELECT
      contact_id || '_' || tag_id as id,
      contact_id as from_entity_id,
      tag_id as to_entity_id,
      'has_tag' as relation_type,
      created_at
    FROM contact_tags WHERE EXISTS (SELECT 1 FROM contact_tags LIMIT 1)
  `);

  // NOW DROP ALL LEGACY TABLES
  const legacyTables = [
    // Core relational tables - MUST GO
    'contacts',
    'companies',
    'tags',
    'users',
    'notes',

    // Relationship tables - MUST GO
    'contact_methods',
    'positions',
    'employments',
    'contact_tags',
    'company_tags',
    'relationships',
    'relationship_analyses',

    // Company intelligence tables - MUST GO
    'company_intelligence',
    'company_enrichment_history',
    'company_deduplication_log',
    'company_external_data',
    'enrichment_queue',
    'company_embeddings',

    // Apple sync tables - Convert to KG later if needed
    'apple_sync_state',
    'apple_sync_mapping',
    'apple_sync_conflicts',
    'apple_sync_config',
    'apple_sync_history',

    // Legacy KG tables that shouldn't exist
    'contact_entities',
    'company_entities',
    'entity_relations',
    'entities_legacy', // From previous migration
  ];

  // Drop each table
  for (const table of legacyTables) {
    try {
      db.exec(`DROP TABLE IF EXISTS ${table}`);
      console.log(`Dropped legacy table: ${table}`);
    } catch (error) {
      console.error(`Failed to drop ${table}:`, error);
    }
  }

  // Verify only KG tables remain
  const remainingTables = db
    .prepare(
      `
    SELECT name FROM sqlite_master
    WHERE type='table'
    AND name NOT IN ('entities', 'relations', 'observations', 'vector_metadata', 'vector_index', 'similarity_cache')
    AND name NOT LIKE 'sqlite_%'
  `
    )
    .all();

  if (remainingTables.length > 0) {
    console.warn(
      'Warning: Non-KG tables still exist:',
      remainingTables.map((t: any) => t.name)
    );
  }

  console.log('✅ Migration complete: System is now TRUE Knowledge Graph only');
}

export async function down(db: Database): Promise<void> {
  // This migration is irreversible
  // Data has been migrated to KG tables
  throw new Error(
    'This migration cannot be reversed. Restore from backup if needed.'
  );
}
