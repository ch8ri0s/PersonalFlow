// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating core Knowledge Graph tables...');

  // Create entities table if it doesn't exist
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      embedding BLOB,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      is_current INTEGER DEFAULT 1,
      valid_from DATETIME,
      valid_to DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      created_by TEXT,
      updated_by TEXT,
      encrypted_properties TEXT
    )
  `);

  // Create relations table if it doesn't exist
  db.exec(`
    CREATE TABLE IF NOT EXISTS relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      created_by TEXT,
      updated_by TEXT,
      FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);

  // Create observations table if it doesn't exist
  db.exec(`
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      observed_at DATETIME NOT NULL,
      observer_type TEXT NOT NULL,
      observation_type TEXT NOT NULL,
      data JSON,
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);

  // Create indexes for better performance
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
    CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
    CREATE INDEX IF NOT EXISTS idx_entities_created ON entities(created_at);
    CREATE INDEX IF NOT EXISTS idx_entities_deleted ON entities(deleted_at);

    CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
    CREATE INDEX IF NOT EXISTS idx_relations_created ON relations(created_at);

    CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
    CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);
    CREATE INDEX IF NOT EXISTS idx_observations_observed ON observations(observed_at);

    -- Notes support (Notes are entities with type='Note', linked via 'has_note' relations)
    CREATE INDEX IF NOT EXISTS idx_entities_notes ON entities(type, created_at DESC) WHERE type = 'Note';
    CREATE INDEX IF NOT EXISTS idx_relations_has_note ON relations(from_entity_id, to_entity_id, created_at DESC) WHERE relation_type = 'has_note';

    -- Tags support (Tags are entities with type='Tag', linked via 'tagged_with' relations)
    CREATE INDEX IF NOT EXISTS idx_entities_tags ON entities(type, name) WHERE type = 'Tag';
    CREATE INDEX IF NOT EXISTS idx_relations_tagged_with ON relations(from_entity_id, to_entity_id) WHERE relation_type = 'tagged_with';

    -- Email support (Emails are entities with type='Email', linked via 'has_email' relations)
    CREATE INDEX IF NOT EXISTS idx_entities_emails ON entities(type, name) WHERE type = 'Email';
    CREATE INDEX IF NOT EXISTS idx_relations_has_email ON relations(from_entity_id, to_entity_id) WHERE relation_type = 'has_email';

    -- Phone support (Phones are entities with type='Phone', linked via 'has_phone' relations)
    CREATE INDEX IF NOT EXISTS idx_entities_phones ON entities(type, name) WHERE type = 'Phone';
    CREATE INDEX IF NOT EXISTS idx_relations_has_phone ON relations(from_entity_id, to_entity_id) WHERE relation_type = 'has_phone';

    -- Meeting ID support (Zoom/Teams meeting IDs are entities with type='MeetingID', linked via 'has_meeting_id' relations)
    CREATE INDEX IF NOT EXISTS idx_entities_meeting_ids ON entities(type, name) WHERE type = 'MeetingID';
    CREATE INDEX IF NOT EXISTS idx_relations_has_meeting_id ON relations(from_entity_id, to_entity_id) WHERE relation_type = 'has_meeting_id';

    -- Contact and Company support (core entity types)
    CREATE INDEX IF NOT EXISTS idx_entities_contacts ON entities(type, name) WHERE type = 'Contact';
    CREATE INDEX IF NOT EXISTS idx_entities_companies ON entities(type, name) WHERE type = 'Company';
    CREATE INDEX IF NOT EXISTS idx_relations_works_at ON relations(from_entity_id, to_entity_id) WHERE relation_type = 'works_at';

    -- PERFORMANCE OPTIMIZATIONS (based on better-sqlite3 best practices):

    -- 1. Composite index for common entity lookups (type + is_current + created_at)
    CREATE INDEX IF NOT EXISTS idx_entities_type_current_created
    ON entities(type, is_current, created_at DESC)
    WHERE is_current = 1 AND deleted_at IS NULL;

    -- 2. Covering index for relation queries (includes all commonly selected columns)
    CREATE INDEX IF NOT EXISTS idx_relations_covering
    ON relations(from_entity_id, relation_type, to_entity_id, created_at, properties)
    WHERE deleted_at IS NULL;

    -- 3. Name search optimization (case-insensitive)
    CREATE INDEX IF NOT EXISTS idx_entities_name_lower
    ON entities(LOWER(name))
    WHERE deleted_at IS NULL;

    -- 4. JSON property extraction for email lookups (critical for contact methods)
    CREATE INDEX IF NOT EXISTS idx_entities_email_value
    ON entities(json_extract(properties, '$.address'))
    WHERE type = 'Email';

    -- 5. JSON property extraction for phone lookups
    CREATE INDEX IF NOT EXISTS idx_entities_phone_value
    ON entities(json_extract(properties, '$.number'))
    WHERE type = 'Phone';

    -- 6. Temporal query optimization
    CREATE INDEX IF NOT EXISTS idx_entities_temporal
    ON entities(valid_from, valid_to)
    WHERE is_current = 1;
  `);

  console.log('Core Knowledge Graph tables created successfully');
  console.log('✓ entities, relations, observations tables');
  console.log('✓ Contact & Company (works_at relation)');
  console.log('✓ Email, Phone & MeetingID contact methods');
  console.log('✓ Notes (has_note relation)');
  console.log('✓ Tags (tagged_with relation)');
  console.log('✓ Performance indexes (composite, covering, JSON extraction)');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping core Knowledge Graph tables...');

  // Drop tables in reverse order due to foreign key constraints
  db.exec(`
    DROP TABLE IF EXISTS observations;
    DROP TABLE IF EXISTS relations;
    DROP TABLE IF EXISTS entities;
  `);

  console.log('Core Knowledge Graph tables dropped');
}
