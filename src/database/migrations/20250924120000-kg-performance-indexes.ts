import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Migration: Add performance indexes for Knowledge Graph
 * Optimizes common query patterns identified in the codebase
 */
export async function up(db: Database.Database): Promise<void> {
  console.log('Adding performance indexes for Knowledge Graph...');

  // Compound indexes for common query patterns

  // 1. Entity queries by type and current status
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_type_current
    ON entities(type, is_current, created_at DESC)
    WHERE is_current = 1
  `);

  // 2. Entity name search (case-insensitive)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_name_lower
    ON entities(LOWER(name))
  `);

  // 3. Entity property search for common fields
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_email_prop
    ON entities(json_extract(properties, '$.email'))
    WHERE type = 'Contact' AND is_current = 1
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_phone_prop
    ON entities(json_extract(properties, '$.phone'))
    WHERE type = 'Contact' AND is_current = 1
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_domain_prop
    ON entities(json_extract(properties, '$.domain'))
    WHERE type = 'Company' AND is_current = 1
  `);

  // 4. Relation queries - bidirectional lookups
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_relations_bidirectional
    ON relations(from_entity_id, to_entity_id, relation_type, is_current)
    WHERE is_current = 1
  `);

  // 5. Relation type-specific indexes for common relationships
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_relations_has_email
    ON relations(from_entity_id, to_entity_id)
    WHERE relation_type = 'has_email' AND is_current = 1
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_relations_works_at
    ON relations(from_entity_id, to_entity_id)
    WHERE relation_type = 'works_at' AND is_current = 1
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_relations_tagged_with
    ON relations(from_entity_id, to_entity_id)
    WHERE relation_type = 'tagged_with' AND is_current = 1
  `);

  // 6. Temporal queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_temporal
    ON entities(valid_from, valid_to, is_current)
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_relations_temporal_compound
    ON relations(valid_from, valid_to, is_current)
  `);

  // 7. Observation queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_observations_entity_type
    ON observations(entity_id, type, is_current, observed_at DESC)
    WHERE is_current = 1
  `);

  // 8. Settings and preferences lookup
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_settings
    ON entities(json_extract(properties, '$.key'), json_extract(properties, '$.user_id'))
    WHERE type = 'Setting' AND is_current = 1
  `);

  // 9. MCP server configuration lookup
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_mcp_servers
    ON entities(json_extract(properties, '$.name'), json_extract(properties, '$.is_enabled'))
    WHERE type = 'MCPServer' AND is_current = 1
  `);

  // 10. Full-text search support (if not exists)
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
      id UNINDEXED,
      name,
      properties,
      content=entities,
      content_rowid=rowid
    )
  `);

  // Triggers to keep FTS index updated
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS entities_fts_insert
    AFTER INSERT ON entities
    BEGIN
      INSERT INTO entities_fts(rowid, id, name, properties)
      VALUES (new.rowid, new.id, new.name, new.properties);
    END
  `);

  db.exec(`
    CREATE TRIGGER IF NOT EXISTS entities_fts_update
    AFTER UPDATE ON entities
    BEGIN
      UPDATE entities_fts
      SET name = new.name, properties = new.properties
      WHERE rowid = new.rowid;
    END
  `);

  db.exec(`
    CREATE TRIGGER IF NOT EXISTS entities_fts_delete
    AFTER DELETE ON entities
    BEGIN
      DELETE FROM entities_fts WHERE rowid = old.rowid;
    END
  `);

  // Analyze tables to update statistics
  db.exec(`ANALYZE entities`);
  db.exec(`ANALYZE relations`);
  db.exec(`ANALYZE observations`);

  console.log('Performance indexes created successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Removing performance indexes...');

  // Drop indexes in reverse order
  db.exec(`DROP INDEX IF EXISTS idx_entities_mcp_servers`);
  db.exec(`DROP INDEX IF EXISTS idx_entities_settings`);
  db.exec(`DROP INDEX IF EXISTS idx_observations_entity_type`);
  db.exec(`DROP INDEX IF EXISTS idx_relations_temporal_compound`);
  db.exec(`DROP INDEX IF EXISTS idx_entities_temporal`);
  db.exec(`DROP INDEX IF EXISTS idx_relations_tagged_with`);
  db.exec(`DROP INDEX IF EXISTS idx_relations_works_at`);
  db.exec(`DROP INDEX IF EXISTS idx_relations_has_email`);
  db.exec(`DROP INDEX IF EXISTS idx_relations_bidirectional`);
  db.exec(`DROP INDEX IF EXISTS idx_entities_domain_prop`);
  db.exec(`DROP INDEX IF EXISTS idx_entities_phone_prop`);
  db.exec(`DROP INDEX IF EXISTS idx_entities_email_prop`);
  db.exec(`DROP INDEX IF EXISTS idx_entities_name_lower`);
  db.exec(`DROP INDEX IF EXISTS idx_entities_type_current`);

  // Drop FTS triggers and table
  db.exec(`DROP TRIGGER IF EXISTS entities_fts_delete`);
  db.exec(`DROP TRIGGER IF EXISTS entities_fts_update`);
  db.exec(`DROP TRIGGER IF EXISTS entities_fts_insert`);
  db.exec(`DROP TABLE IF EXISTS entities_fts`);

  console.log('Performance indexes removed successfully');
}
