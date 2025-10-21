import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Adding RelationRepository support columns and indexes...');

  // Check if relations table has source_metadata column
  const relationsColumns = db.prepare("PRAGMA table_info(relations)").all() as Array<{ name: string }>;
  const hasSourceMetadata = relationsColumns.some(col => col.name === 'source_metadata');

  if (!hasSourceMetadata) {
    console.log('Adding source_metadata column to relations table');
    db.exec(`
      ALTER TABLE relations ADD COLUMN source_metadata JSON;
    `);
  }

  // Check if entities table has source_metadata column
  const entitiesColumns = db.prepare("PRAGMA table_info(entities)").all() as Array<{ name: string }>;
  const hasSourceMetadataInEntities = entitiesColumns.some(col => col.name === 'source_metadata');

  if (!hasSourceMetadataInEntities) {
    console.log('Adding source_metadata column to entities table');
    db.exec(`
      ALTER TABLE entities ADD COLUMN source_metadata JSON;
    `);
  }

  // Check if entities table has is_encrypted and encryption_key_id columns
  const hasIsEncrypted = entitiesColumns.some(col => col.name === 'is_encrypted');
  const hasEncryptionKeyId = entitiesColumns.some(col => col.name === 'encryption_key_id');

  if (!hasIsEncrypted) {
    console.log('Adding is_encrypted column to entities table');
    db.exec(`
      ALTER TABLE entities ADD COLUMN is_encrypted INTEGER DEFAULT 0;
    `);
  }

  if (!hasEncryptionKeyId) {
    console.log('Adding encryption_key_id column to entities table');
    db.exec(`
      ALTER TABLE entities ADD COLUMN encryption_key_id TEXT DEFAULT '';
    `);
  }

  // Add graph-optimized indexes for RelationRepository
  console.log('Creating graph-optimized indexes for relation operations...');

  db.exec(`
    -- Bidirectional relation lookup (used by findBetweenEntities)
    CREATE INDEX IF NOT EXISTS idx_relations_bidirectional
    ON relations(from_entity_id, to_entity_id, relation_type)
    WHERE is_current = 1 AND deleted_at IS NULL;

    -- Reverse traversal optimization (used by findToEntity)
    CREATE INDEX IF NOT EXISTS idx_relations_reverse_traversal
    ON relations(to_entity_id, from_entity_id, relation_type)
    WHERE is_current = 1 AND deleted_at IS NULL;

    -- Relation existence check optimization
    CREATE INDEX IF NOT EXISTS idx_relations_existence
    ON relations(from_entity_id, to_entity_id, relation_type)
    WHERE is_current = 1 AND deleted_at IS NULL;

    -- Covering index for network queries (includes commonly accessed columns)
    CREATE INDEX IF NOT EXISTS idx_relations_network_covering
    ON relations(from_entity_id, relation_type, to_entity_id, properties, confidence, created_at)
    WHERE is_current = 1 AND deleted_at IS NULL;

    -- Type-based filtering optimization
    CREATE INDEX IF NOT EXISTS idx_relations_type_current
    ON relations(relation_type, is_current, created_at DESC)
    WHERE is_current = 1 AND deleted_at IS NULL;
  `);

  console.log('✓ Added source_metadata column to relations and entities');
  console.log('✓ Added encryption columns to entities');
  console.log('✓ Created bidirectional traversal indexes');
  console.log('✓ Created covering indexes for graph operations');
  console.log('✓ Created type-based filtering indexes');
  console.log('RelationRepository migration complete');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Removing RelationRepository indexes...');

  db.exec(`
    DROP INDEX IF EXISTS idx_relations_bidirectional;
    DROP INDEX IF EXISTS idx_relations_reverse_traversal;
    DROP INDEX IF EXISTS idx_relations_existence;
    DROP INDEX IF EXISTS idx_relations_network_covering;
    DROP INDEX IF EXISTS idx_relations_type_current;
  `);

  console.log('Note: SQLite does not support DROP COLUMN. Manual migration required to remove columns.');
}
