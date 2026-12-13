/**
 * Integration test: Raw SQL migration for tag normalization (subtask 10.7)
 *
 * Seeds a real in-memory SQLite DB with Contact entities having properties.tags arrays
 * (including edge cases: empty, whitespace, case variants). Then runs the migration
 * SQL directly via db.exec() and asserts the results.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { up } from '../../../src/database/migrations/20260222000000-normalize-tag-entities';
import { up as repairTags } from '../../../src/database/migrations/20261213000000-repair-string-encoded-entity-tags';

function createSchema(db: Database.Database): void {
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
      updated_by TEXT
    );

    CREATE TABLE IF NOT EXISTS relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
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
      FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
    CREATE INDEX IF NOT EXISTS idx_entities_tags ON entities(type, name) WHERE type = 'Tag';
    CREATE INDEX IF NOT EXISTS idx_relations_tagged_with ON relations(from_entity_id, to_entity_id) WHERE relation_type = 'tagged_with';
  `);
}

describe('normalize-tag-entities migration', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    createSchema(db);
  });

  afterEach(() => {
    db?.close();
  });

  it('creates Tag entities from properties.tags (case-insensitive dedup)', async () => {
    // Seed: two contacts, one has "VIP" and one has "vip"
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["VIP","Sales"]}', 1),
        ('c2', 'Contact', 'Bob', '{"first_name":"Bob","tags":["vip"]}', 1);
    `);

    await up(db);

    // Should create exactly 2 tag entities: "VIP" (or "vip") and "Sales"
    const tags = db
      .prepare("SELECT * FROM entities WHERE type = 'Tag' AND is_current = 1")
      .all() as Array<{ name: string; properties: string }>;

    expect(tags).toHaveLength(2);
    const tagNames = tags.map((t) => t.name.toLowerCase()).sort();
    expect(tagNames).toEqual(['sales', 'vip']);

    // All Tag entities should have default color #3B82F6
    for (const tag of tags) {
      const props = JSON.parse(tag.properties);
      expect(props.color).toBe('#3B82F6');
    }
  });

  it('creates tagged_with relations for each entity-tag pair', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["VIP","Sales"]}', 1),
        ('c2', 'Contact', 'Bob', '{"first_name":"Bob","tags":["VIP"]}', 1);
    `);

    await up(db);

    const relations = db
      .prepare(
        "SELECT * FROM relations WHERE relation_type = 'tagged_with' AND is_current = 1"
      )
      .all() as Array<{
      from_entity_id: string;
      to_entity_id: string;
      relation_type: string;
    }>;

    // c1 -> VIP, c1 -> Sales, c2 -> VIP = 3 relations
    expect(relations).toHaveLength(3);

    // Both c1 and c2 should point to the same VIP tag entity
    const vipTag = db
      .prepare(
        "SELECT id FROM entities WHERE type = 'Tag' AND LOWER(name) = 'vip' AND is_current = 1"
      )
      .get() as { id: string };

    const vipRelations = relations.filter((r) => r.to_entity_id === vipTag.id);
    expect(vipRelations).toHaveLength(2);
    expect(vipRelations.map((r) => r.from_entity_id).sort()).toEqual([
      'c1',
      'c2',
    ]);
  });

  it('cleans properties.tags (trims whitespace, removes empty values)', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["VIP","","  ","Sales"]}', 1);
    `);

    // On SQLite >= 3.54 the shipped migration stores the cleaned array as a
    // JSON string; the repair migration that follows it in the chain decodes it.
    await up(db);
    repairTags(db);

    const entity = db
      .prepare('SELECT properties FROM entities WHERE id = ?')
      .get('c1') as {
      properties: string;
    };
    const props = JSON.parse(entity.properties);
    expect(props.tags).toEqual(['VIP', 'Sales']);
  });

  it('repair decodes string-encoded tag arrays, is idempotent, and leaves other values alone', () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES
        ('c1', 'Contact', 'Alice', '{"tags":"[\\"VIP\\",\\"Sales\\"]"}', 1),
        ('c2', 'Company', 'Acme', '{"tags":["Partner"]}', 1),
        ('c3', 'Contact', 'Bob', '{"tags":"not json"}', 1),
        ('c4', 'Contact', 'Carol', '{"first_name":"Carol"}', 1);
    `);

    repairTags(db);
    repairTags(db);

    const tagsOf = (id: string): unknown => {
      const row = db
        .prepare('SELECT properties FROM entities WHERE id = ?')
        .get(id) as { properties: string };
      return JSON.parse(row.properties).tags;
    };
    expect(tagsOf('c1')).toEqual(['VIP', 'Sales']);
    expect(tagsOf('c2')).toEqual(['Partner']);
    expect(tagsOf('c3')).toBe('not json');
    expect(tagsOf('c4')).toBeUndefined();
  });

  it('migrates has_tag relations to tagged_with', async () => {
    // Seed: a Tag entity and a has_tag relation
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice"}', 1),
        ('t1', 'Tag', 'OldTag', '{"name":"OldTag","color":"#FF0000"}', 1);
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
      VALUES ('r1', 'c1', 't1', 'has_tag', '{}', 1);
    `);

    await up(db);

    // has_tag should be soft-deleted
    const hasTagRelations = db
      .prepare(
        "SELECT * FROM relations WHERE relation_type = 'has_tag' AND is_current = 1"
      )
      .all();
    expect(hasTagRelations).toHaveLength(0);

    // tagged_with should be created
    const taggedWithRelations = db
      .prepare(
        "SELECT * FROM relations WHERE relation_type = 'tagged_with' AND is_current = 1"
      )
      .all() as Array<{
      from_entity_id: string;
      to_entity_id: string;
    }>;
    expect(taggedWithRelations).toHaveLength(1);
    expect(taggedWithRelations[0].from_entity_id).toBe('c1');
    expect(taggedWithRelations[0].to_entity_id).toBe('t1');
  });

  it('does not create duplicate tagged_with when has_tag already migrated', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice"}', 1),
        ('t1', 'Tag', 'ExistingTag', '{"name":"ExistingTag","color":"#FF0000"}', 1);
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
      VALUES
        ('r1', 'c1', 't1', 'has_tag', '{}', 1),
        ('r2', 'c1', 't1', 'tagged_with', '{}', 1);
    `);

    await up(db);

    // Should have exactly 1 tagged_with (not 2)
    const taggedWith = db
      .prepare(
        "SELECT * FROM relations WHERE relation_type = 'tagged_with' AND is_current = 1"
      )
      .all();
    expect(taggedWith).toHaveLength(1);
  });

  it('handles Company entities the same as Contact entities', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES
        ('comp1', 'Company', 'Acme', '{"name":"Acme","tags":["Partner"]}', 1);
    `);

    await up(db);

    const tags = db
      .prepare("SELECT * FROM entities WHERE type = 'Tag' AND is_current = 1")
      .all() as Array<{ name: string }>;
    expect(tags).toHaveLength(1);
    expect(tags[0].name).toBe('Partner');

    const relations = db
      .prepare(
        "SELECT * FROM relations WHERE relation_type = 'tagged_with' AND is_current = 1"
      )
      .all() as Array<{ from_entity_id: string }>;
    expect(relations).toHaveLength(1);
    expect(relations[0].from_entity_id).toBe('comp1');
  });

  it('is idempotent — running twice produces no duplicates', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["VIP"]}', 1);
    `);

    await up(db);
    const tagsAfterFirst = db
      .prepare(
        "SELECT COUNT(*) as cnt FROM entities WHERE type = 'Tag' AND is_current = 1"
      )
      .get() as { cnt: number };
    const relsAfterFirst = db
      .prepare(
        "SELECT COUNT(*) as cnt FROM relations WHERE relation_type = 'tagged_with' AND is_current = 1"
      )
      .get() as { cnt: number };

    // Run migration again
    await up(db);
    const tagsAfterSecond = db
      .prepare(
        "SELECT COUNT(*) as cnt FROM entities WHERE type = 'Tag' AND is_current = 1"
      )
      .get() as { cnt: number };
    const relsAfterSecond = db
      .prepare(
        "SELECT COUNT(*) as cnt FROM relations WHERE relation_type = 'tagged_with' AND is_current = 1"
      )
      .get() as { cnt: number };

    expect(tagsAfterSecond.cnt).toBe(tagsAfterFirst.cnt);
    expect(relsAfterSecond.cnt).toBe(relsAfterFirst.cnt);
  });

  it('does not create tags from soft-deleted entities', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES ('c1', 'Contact', 'Deleted', '{"first_name":"Deleted","tags":["Ghost"]}', 0);
    `);

    await up(db);

    const tags = db
      .prepare("SELECT * FROM entities WHERE type = 'Tag' AND is_current = 1")
      .all();
    expect(tags).toHaveLength(0);
  });

  it('preserves existing Tag entity when contact has matching tag name', async () => {
    // Pre-existing Tag entity with custom color
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current)
      VALUES
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["VIP"]}', 1),
        ('t-existing', 'Tag', 'VIP', '{"name":"VIP","color":"#4ECDC4"}', 1);
    `);

    await up(db);

    // Should NOT create a new Tag entity — reuse the existing one
    const tags = db
      .prepare("SELECT * FROM entities WHERE type = 'Tag' AND is_current = 1")
      .all() as Array<{ id: string; properties: string }>;
    expect(tags).toHaveLength(1);
    expect(tags[0].id).toBe('t-existing');

    // Original color preserved
    const props = JSON.parse(tags[0].properties);
    expect(props.color).toBe('#4ECDC4');
  });
});
