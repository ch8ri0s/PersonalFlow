/**
 * Integration test: TagNormalizationService runtime flow (subtask 10.8)
 *
 * Seeds a real in-memory SQLite DB with Contact/Company entities having
 * properties.tags arrays (including edge cases). Uses mocked entityService
 * and relationshipService backed by the real DB for verifiable state.
 * Runs normalizeAllTags() and verifies Tag entities, tagged_with relations,
 * deduplication, and tag cleaning.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

function safeJsonParse(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { TagNormalizationService } from '../../../src/services/kg/workflows/TagNormalizationService';
import { generateTagColor } from '../../../src/services/kg/utils/tagUtils';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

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

/**
 * Creates mock entityService/relationshipService backed by real DB operations
 * so TagNormalizationService.normalizeAllTags can use fetchEntityBatch (real DB)
 * while findOrCreateTag/ensureTaggedWithRelation use these mocks (also real DB).
 */
function createMockServices(db: Database.Database) {
  let tagCounter = 0;
  let relationCounter = 0;

  const entityService = {
    getEntitiesByType: vi.fn().mockImplementation((type: string) => {
      const rows = db
        .prepare('SELECT * FROM entities WHERE type = ? AND is_current = 1')
        .all(type) as Array<{ id: string; name: string; properties: string }>;
      const data = rows.map((r) => ({
        ...r,
        properties:
          typeof r.properties === 'string'
            ? safeJsonParse(r.properties)
            : r.properties,
      }));
      return { success: true, data };
    }),
    createEntity: vi
      .fn()
      .mockImplementation(
        ({
          type,
          data,
        }: {
          type: string;
          data: { name: string; color: string };
        }) => {
          const id = `tag-${++tagCounter}`;
          db.prepare(
            `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, datetime('now'), datetime('now'))`
          ).run(id, type, data.name, JSON.stringify(data));
          return {
            success: true,
            data: { id, type, name: data.name, properties: data },
          };
        }
      ),
    getEntity: vi.fn().mockImplementation((entityId: string) => {
      const row = db
        .prepare('SELECT * FROM entities WHERE id = ? AND is_current = 1')
        .get(entityId) as
        | {
            id: string;
            type: string;
            name: string;
            properties: string;
          }
        | undefined;
      if (!row) return { success: false, error: 'Not found' };
      return {
        success: true,
        data: {
          ...row,
          properties:
            typeof row.properties === 'string'
              ? safeJsonParse(row.properties)
              : row.properties,
        },
      };
    }),
    updateEntity: vi
      .fn()
      .mockImplementation(
        (entityId: string, updates: Record<string, unknown>) => {
          const row = db
            .prepare('SELECT properties FROM entities WHERE id = ?')
            .get(entityId) as { properties: string } | undefined;
          if (!row) return { success: false };
          const props =
            typeof row.properties === 'string'
              ? safeJsonParse(row.properties)
              : row.properties;
          const merged = { ...props, ...updates };
          db.prepare(
            "UPDATE entities SET properties = ?, updated_at = datetime('now') WHERE id = ?"
          ).run(JSON.stringify(merged), entityId);
          return { success: true };
        }
      ),
  };

  const relationshipService = {
    queryRelations: vi
      .fn()
      .mockImplementation(
        (query: {
          from_entity_id?: string;
          to_entity_id?: string;
          relation_type?: string;
          is_current?: boolean;
        }) => {
          let sql = 'SELECT * FROM relations WHERE 1=1';
          const params: unknown[] = [];
          if (query.from_entity_id) {
            sql += ' AND from_entity_id = ?';
            params.push(query.from_entity_id);
          }
          if (query.to_entity_id) {
            sql += ' AND to_entity_id = ?';
            params.push(query.to_entity_id);
          }
          if (query.relation_type) {
            sql += ' AND relation_type = ?';
            params.push(query.relation_type);
          }
          if (query.is_current !== undefined) {
            sql += ' AND is_current = ?';
            params.push(query.is_current ? 1 : 0);
          }
          const rows = db.prepare(sql).all(...params);
          return { success: true, data: rows };
        }
      ),
    createRelation: vi
      .fn()
      .mockImplementation(
        (rel: {
          from: string;
          to: string;
          type: string;
          properties: Record<string, unknown>;
        }) => {
          const id = `rel-${++relationCounter}`;
          db.prepare(
            `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))`
          ).run(id, rel.from, rel.to, rel.type, JSON.stringify(rel.properties));
          return { success: true, data: { id } };
        }
      ),
    deleteRelation: vi.fn().mockImplementation((relationId: string) => {
      db.prepare(
        "UPDATE relations SET is_current = 0, updated_at = datetime('now') WHERE id = ?"
      ).run(relationId);
      return { success: true };
    }),
  };

  return { entityService, relationshipService };
}

describe('TagNormalizationService runtime flow', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    createSchema(db);
  });

  afterEach(() => {
    db?.close();
  });

  it('normalizeAllTags processes 3 contacts + 1 company with overlapping tags', async () => {
    // Seed: 3 contacts + 1 company with overlapping tags
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current) VALUES
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["VIP","Sales"]}', 1),
        ('c2', 'Contact', 'Bob', '{"first_name":"Bob","tags":["vip","Marketing"]}', 1),
        ('c3', 'Contact', 'Carol', '{"first_name":"Carol","tags":["Sales"]}', 1),
        ('comp1', 'Company', 'Acme', '{"name":"Acme","tags":["Partner","VIP"]}', 1);
    `);

    const { entityService, relationshipService } = createMockServices(db);
    const dbService = { db, prepare: (sql: string) => db.prepare(sql) } as any;
    const service = new TagNormalizationService(
      dbService,
      entityService,
      relationshipService
    );
    (service as any).initialized = true;

    const stats = await service.normalizeAllTags({ batch_size: 10 });

    // 4 entities should be processed
    expect(stats.entities_processed).toBe(4);
    // 4 unique tags created (VIP, Sales, Marketing, Partner)
    expect(stats.tags_created).toBe(4);

    // Check Tag entities created (case-insensitive dedup):
    // "VIP" (from c1), "vip" (from c2), "VIP" (from comp1) → 1 Tag entity
    // "Sales" (from c1, c3) → 1 Tag entity
    // "Marketing" (from c2) → 1 Tag entity
    // "Partner" (from comp1) → 1 Tag entity
    // Total: 4 unique tags
    const tags = db
      .prepare("SELECT * FROM entities WHERE type = 'Tag' AND is_current = 1")
      .all() as Array<{ id: string; name: string; properties: string }>;

    expect(tags).toHaveLength(4);
    const tagNames = tags
      .map((t) => t.name.toLowerCase())
      .sort((a, b) => a.localeCompare(b));
    expect(tagNames).toEqual(['marketing', 'partner', 'sales', 'vip']);

    // Verify tagged_with relations
    const relations = db
      .prepare(
        "SELECT * FROM relations WHERE relation_type = 'tagged_with' AND is_current = 1"
      )
      .all() as Array<{ from_entity_id: string; to_entity_id: string }>;

    // c1 → VIP, c1 → Sales
    // c2 → VIP, c2 → Marketing  (note: "vip" deduped by sanitizeTagList, so c2 only has 1 tag "vip" → resolves to existing VIP)
    // c3 → Sales
    // comp1 → Partner, comp1 → VIP
    // Total: 7 relations
    expect(relations).toHaveLength(7);

    // Verify both c1 and c2 and comp1 point to the same VIP tag
    const vipTag = tags.find((t) => t.name.toLowerCase() === 'vip')!;
    const vipRelations = relations.filter((r) => r.to_entity_id === vipTag.id);
    expect(vipRelations).toHaveLength(3);
    expect(
      vipRelations
        .map((r) => r.from_entity_id)
        .sort((a, b) => a.localeCompare(b))
    ).toEqual(['c1', 'c2', 'comp1']);
  });

  it('uses generateTagColor (not default #3B82F6) for runtime-created tags', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current) VALUES
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["TestTag"]}', 1);
    `);

    const { entityService, relationshipService } = createMockServices(db);
    const dbService = { db, prepare: (sql: string) => db.prepare(sql) } as any;
    const service = new TagNormalizationService(
      dbService,
      entityService,
      relationshipService
    );
    (service as any).initialized = true;

    await service.normalizeAllTags({ batch_size: 10 });

    const tags = db
      .prepare("SELECT * FROM entities WHERE type = 'Tag' AND is_current = 1")
      .all() as Array<{ properties: string }>;

    expect(tags).toHaveLength(1);
    const props = safeJsonParse(tags[0].properties) as Record<string, unknown>;
    // Runtime should use generateTagColor, not migration default #3B82F6
    expect(props.color).toBe(generateTagColor('TestTag'));
  });

  it('cleans properties.tags on each entity', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current) VALUES
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["VIP","","  ","Sales","  VIP  "]}', 1);
    `);

    const { entityService, relationshipService } = createMockServices(db);
    const dbService = { db, prepare: (sql: string) => db.prepare(sql) } as any;
    const service = new TagNormalizationService(
      dbService,
      entityService,
      relationshipService
    );
    (service as any).initialized = true;

    const stats = await service.normalizeAllTags({ batch_size: 10 });

    expect(stats.tags_cleaned).toBe(1);

    // Verify properties.tags was cleaned
    const entity = db
      .prepare('SELECT properties FROM entities WHERE id = ?')
      .get('c1') as { properties: string };
    const props = safeJsonParse(entity.properties) as Record<string, unknown>;
    // sanitizeTagList removes empty/whitespace, trims, and deduplicates case-insensitively
    expect(props.tags).toEqual(['VIP', 'Sales']);
  });

  it('is idempotent — running twice creates no duplicate tags or relations', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current) VALUES
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["VIP","Sales"]}', 1);
    `);

    const { entityService, relationshipService } = createMockServices(db);
    const dbService = { db, prepare: (sql: string) => db.prepare(sql) } as any;
    const service = new TagNormalizationService(
      dbService,
      entityService,
      relationshipService
    );
    (service as any).initialized = true;

    // First run
    await service.normalizeAllTags({ batch_size: 10 });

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

    // Second run
    await service.normalizeAllTags({ batch_size: 10 });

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

  it('preserves existing Tag entity with custom color (AC #15)', async () => {
    // Pre-existing Tag entity with custom color
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current) VALUES
        ('t-existing', 'Tag', 'VIP', '{"name":"VIP","color":"#4ECDC4"}', 1),
        ('c1', 'Contact', 'Alice', '{"first_name":"Alice","tags":["VIP"]}', 1);
    `);

    const { entityService, relationshipService } = createMockServices(db);
    const dbService = { db, prepare: (sql: string) => db.prepare(sql) } as any;
    const service = new TagNormalizationService(
      dbService,
      entityService,
      relationshipService
    );
    (service as any).initialized = true;

    await service.normalizeAllTags({ batch_size: 10 });

    // Should NOT create a new Tag entity
    const tags = db
      .prepare("SELECT * FROM entities WHERE type = 'Tag' AND is_current = 1")
      .all() as Array<{ id: string; properties: string }>;

    expect(tags).toHaveLength(1);
    expect(tags[0].id).toBe('t-existing');

    // Original color preserved
    const props = safeJsonParse(tags[0].properties) as Record<string, unknown>;
    expect(props.color).toBe('#4ECDC4');

    // tagged_with relation still created
    const relations = db
      .prepare(
        "SELECT * FROM relations WHERE relation_type = 'tagged_with' AND is_current = 1"
      )
      .all();
    expect(relations).toHaveLength(1);
  });

  it('does not process soft-deleted entities', async () => {
    db.exec(`
      INSERT INTO entities (id, type, name, properties, is_current) VALUES
        ('c1', 'Contact', 'Deleted', '{"first_name":"Deleted","tags":["Ghost"]}', 0);
    `);

    const { entityService, relationshipService } = createMockServices(db);
    const dbService = { db, prepare: (sql: string) => db.prepare(sql) } as any;
    const service = new TagNormalizationService(
      dbService,
      entityService,
      relationshipService
    );
    (service as any).initialized = true;

    const stats = await service.normalizeAllTags({ batch_size: 10 });

    expect(stats.entities_processed).toBe(0);

    const tags = db
      .prepare("SELECT * FROM entities WHERE type = 'Tag' AND is_current = 1")
      .all();
    expect(tags).toHaveLength(0);
  });
});
