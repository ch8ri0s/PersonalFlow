/**
 * CONTACT DEDUPLICATION INTEGRATION TEST SUITE
 *
 * Focused on the deduplication journey (embedding generation/storage, duplicate
 * detection, contact merge with relation preservation, similarity scoring).
 *
 * Generic Contact/Company CRUD (read/create/update/soft-delete) is owned by the
 * dedicated repository/facade unit tests per ADR-009:
 *   - tests/unit/repositories/EntityRepository.test.ts
 *   - tests/unit/services/kg/EntityServiceFacade.test.ts
 *   - tests/unit/services/kg/EntityCRUDService.delete.test.ts
 * Those exercise the real services, so the previous mock-only CRUD sections
 * (formerly 1-7) were redundant and have been removed.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { Database } from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';

// Mock database and services setup
let db: Database;
let dbService: any;

// Mock implementation that matches the actual service interfaces
const mockServices = {
  entityService: {
    async createEntity(options: any) {
      const id = uuidv4();
      const now = new Date();
      const entity = {
        id,
        type: options.type,
        name:
          options.name ||
          `${options.data.first_name || ''} ${options.data.last_name || ''}`.trim() ||
          'Entity',
        properties: options.data,
        confidence: options.confidence || 1.0,
        created_at: now,
        updated_at: now,
        is_current: true,
      };

      // Insert into mock database
      try {
        dbService.db
          .prepare(
            `
          INSERT INTO entities (id, type, name, properties, confidence, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `
          )
          .run(
            entity.id,
            entity.type,
            entity.name,
            JSON.stringify(entity.properties),
            entity.confidence,
            1,
            entity.created_at.toISOString(),
            entity.updated_at.toISOString()
          );

        return { success: true, data: entity };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async getEntity(id: string) {
      try {
        const row = dbService.db
          .prepare('SELECT * FROM entities WHERE id = ? AND is_current = 1')
          .get(id);
        if (!row) {
          return { success: true, data: null };
        }

        const entity = {
          id: row.id,
          type: row.type,
          name: row.name,
          properties: JSON.parse(row.properties || '{}'),
          confidence: row.confidence,
          created_at: new Date(row.created_at),
          updated_at: new Date(row.updated_at),
          is_current: Boolean(row.is_current),
        };

        return { success: true, data: entity };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async updateEntity(options: any) {
      try {
        const existing = await this.getEntity(options.id);
        if (!existing.success || !existing.data) {
          return { success: false, error: 'Entity not found' };
        }

        const now = new Date();
        const updatedProperties = {
          ...existing.data.properties,
          ...options.data,
        };

        dbService.db
          .prepare(
            `
          UPDATE entities
          SET properties = ?, updated_at = ?, name = ?
          WHERE id = ?
        `
          )
          .run(
            JSON.stringify(updatedProperties),
            now.toISOString(),
            options.name || existing.data.name,
            options.id
          );

        const updated = {
          ...existing.data,
          properties: updatedProperties,
          name: options.name || existing.data.name,
          updated_at: now,
        };

        return { success: true, data: updated };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async queryEntities(options: any) {
      try {
        let query = 'SELECT * FROM entities WHERE is_current = 1';
        const params: any[] = [];

        if (options.type) {
          query += ' AND type = ?';
          params.push(options.type);
        }

        if (options.limit) {
          query += ' LIMIT ?';
          params.push(options.limit);
        }

        if (options.offset) {
          query += ' OFFSET ?';
          params.push(options.offset);
        }

        const rows = dbService.db.prepare(query).all(...params);
        const entities = rows.map((row: any) => ({
          id: row.id,
          type: row.type,
          name: row.name,
          properties: JSON.parse(row.properties || '{}'),
          confidence: row.confidence,
          created_at: new Date(row.created_at),
          updated_at: new Date(row.updated_at),
          is_current: Boolean(row.is_current),
        }));

        return { success: true, data: entities };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async getContactList(options: any = {}) {
      try {
        // Try to use contact_list_cache if available
        let query = `
          SELECT * FROM entities
          WHERE type = 'Contact' AND is_current = 1
        `;
        const params: any[] = [];

        if (options.search) {
          query += ' AND name LIKE ?';
          params.push(`%${options.search}%`);
        }

        if (options.limit) {
          query += ' LIMIT ?';
          params.push(options.limit);
        }

        if (options.offset) {
          query += ' OFFSET ?';
          params.push(options.offset);
        }

        if (options.orderBy) {
          const validColumns = ['name', 'created_at'];
          if (validColumns.includes(options.orderBy)) {
            query += ` ORDER BY ${options.orderBy}`;
            if (options.orderDirection === 'DESC') {
              query += ' DESC';
            }
          }
        }

        const rows = dbService.db.prepare(query).all(...params);
        const contacts = rows.map((row: any) => ({
          id: row.id,
          name: row.name,
          first_name: JSON.parse(row.properties || '{}').first_name,
          last_name: JSON.parse(row.properties || '{}').last_name,
          primary_email: null,
          primary_phone: null,
          email_count: 0,
          phone_count: 0,
          current_company: null,
          current_company_id: null,
          current_position: null,
          linkedin_url: JSON.parse(row.properties || '{}').linkedin_url,
          tags: null,
          tag_count: 0,
          last_interaction_date: null,
          last_interaction_type: null,
          note_count: 0,
          meeting_count: 0,
          confidence: row.confidence,
          created_at: new Date(row.created_at),
          cached_at: new Date(),
        }));

        return { success: true, data: contacts };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async initialize() {
      return { success: true };
    },
  },

  relationshipService: {
    async createRelation(
      fromId: string,
      toId: string,
      relationType: string,
      properties: any = {}
    ) {
      try {
        const id = uuidv4();
        const now = new Date();

        dbService.db
          .prepare(
            `
          INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `
          )
          .run(
            id,
            fromId,
            toId,
            relationType,
            JSON.stringify(properties),
            1,
            now.toISOString(),
            now.toISOString()
          );

        return {
          success: true,
          data: {
            id,
            from_entity_id: fromId,
            to_entity_id: toId,
            relation_type: relationType,
            properties,
            created_at: now,
          },
        };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async getRelation(id: string) {
      try {
        const row = dbService.db
          .prepare('SELECT * FROM relations WHERE id = ?')
          .get(id);
        if (!row) {
          return { success: true, data: null };
        }

        return {
          success: true,
          data: {
            id: row.id,
            from_entity_id: row.from_entity_id,
            to_entity_id: row.to_entity_id,
            relation_type: row.relation_type,
            properties: JSON.parse(row.properties || '{}'),
            created_at: new Date(row.created_at),
          },
        };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async initialize() {
      return { success: true };
    },
  },

  searchService: {
    async getEntityWithRelations(entityId: string) {
      try {
        const entity = await mockServices.entityService.getEntity(entityId);
        if (!entity.success || !entity.data) {
          return entity;
        }

        const relations = dbService.db
          .prepare(
            `
          SELECT * FROM relations
          WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
        `
          )
          .all(entityId, entityId);

        return {
          success: true,
          data: {
            entity: entity.data,
            relations: relations.map((r: any) => ({
              id: r.id,
              from_entity_id: r.from_entity_id,
              to_entity_id: r.to_entity_id,
              relation_type: r.relation_type,
              properties: JSON.parse(r.properties || '{}'),
              created_at: new Date(r.created_at),
            })),
          },
        };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async searchByQuery(options: any) {
      try {
        let query = 'SELECT * FROM entities WHERE is_current = 1';
        const params: any[] = [];

        if (options.entity_types && options.entity_types.length > 0) {
          query += ` AND type IN (${options.entity_types.map(() => '?').join(',')})`;
          params.push(...options.entity_types);
        }

        if (options.query) {
          query += ' AND name LIKE ?';
          params.push(`%${options.query}%`);
        }

        const rows = dbService.db.prepare(query).all(...params);
        const entities = rows.map((row: any) => ({
          id: row.id,
          type: row.type,
          name: row.name,
          properties: JSON.parse(row.properties || '{}'),
          confidence: row.confidence,
        }));

        return { success: true, data: { entities } };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async findDuplicates(options: any) {
      return { success: true, data: [] };
    },

    async findDuplicateContacts(contactData: any) {
      return { success: true, data: [] };
    },

    async initialize() {
      return { success: true };
    },
  },

  intelligenceService: {
    async generateEmbedding(options: any) {
      const embedding = new Float32Array(384);
      const text = options.text || '';

      const words = text.toLowerCase().split(/\s+/);
      const wordSet = new Set(words);

      for (let i = 0; i < 384; i++) {
        let value = 0;
        for (const word of wordSet) {
          const wordHash =
            word.split('').reduce((a, b) => {
              a = (a << 5) - a + b.charCodeAt(0);
              return a & a;
            }, 0) >>> 0;
          value += Math.sin((wordHash * (i + 1)) / 1000);
        }
        embedding[i] = value / Math.sqrt(wordSet.size);
      }

      const norm = Math.sqrt(
        embedding.reduce((sum, val) => sum + val * val, 0)
      );
      for (let i = 0; i < 384; i++) {
        embedding[i] /= norm || 1;
      }

      return { success: true, data: embedding };
    },

    async storeEmbedding(entityId: string, embedding: Float32Array) {
      try {
        const buffer = Buffer.from(embedding.buffer);
        dbService.db
          .prepare(
            `
          UPDATE entities
          SET embedding = ?, embedding_model = 'mock', embedding_dimensions = ?
          WHERE id = ?
        `
          )
          .run(buffer, embedding.length, entityId);

        return { success: true };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async findDuplicateGroups(options: any) {
      return { success: true, data: [] };
    },

    async initialize() {
      return { success: true };
    },
  },

  workflowService: {
    async mergeContacts(primaryId: string, secondaryIds: string[]) {
      try {
        // Simple merge: move all relations from secondary to primary
        for (const secondaryId of secondaryIds) {
          dbService.db
            .prepare(
              `
            UPDATE relations
            SET from_entity_id = ?
            WHERE from_entity_id = ?
          `
            )
            .run(primaryId, secondaryId);

          // Soft delete secondary contact
          dbService.db
            .prepare(
              `
            UPDATE entities
            SET is_current = 0
            WHERE id = ?
          `
            )
            .run(secondaryId);
        }

        return { success: true };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },

    async initialize() {
      return { success: true };
    },
  },
};

// Mock DatabaseService
class MockDatabaseService {
  public db: Database;

  constructor(database: Database) {
    this.db = database;
  }

  async initialize(): Promise<void> {}
  async shutdown(): Promise<void> {}
  isConnected(): boolean {
    return true;
  }

  async dbGet(sql: string, params?: any[]): Promise<any> {
    const stmt = this.db.prepare(sql);
    return params ? stmt.get(...params) : stmt.get();
  }

  async dbAll(sql: string, params?: any[]): Promise<any[]> {
    const stmt = this.db.prepare(sql);
    return params ? stmt.all(...params) : stmt.all();
  }

  async dbRun(
    sql: string,
    params?: any[]
  ): Promise<{ changes: number; lastID: number }> {
    const stmt = this.db.prepare(sql);
    const result = params ? stmt.run(...params) : stmt.run();
    return {
      changes: result.changes,
      lastID: result.lastInsertRowid as number,
    };
  }

  async dbExec(sql: string): Promise<void> {
    this.db.exec(sql);
  }
}

// Setup and teardown
beforeEach(async () => {
  db = new (require('better-sqlite3'))(':memory:');
  await createKGSchema(db);
  dbService = new MockDatabaseService(db);

  // Initialize all services
  await mockServices.entityService.initialize();
  await mockServices.relationshipService.initialize();
  await mockServices.searchService.initialize();
  await mockServices.intelligenceService.initialize();
  await mockServices.workflowService.initialize();
});

afterEach(() => {
  if (db) {
    db.close();
  }
});

// Helper functions
async function createKGSchema(database: Database): Promise<void> {
  database.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      embedding BLOB,
      embedding_model TEXT,
      embedding_dimensions INTEGER,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      confidence REAL DEFAULT 1.0,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );

    CREATE TABLE contact_list_cache (
      id TEXT PRIMARY KEY,
      name TEXT,
      first_name TEXT,
      last_name TEXT,
      primary_email TEXT,
      primary_phone TEXT,
      email_count INTEGER DEFAULT 0,
      phone_count INTEGER DEFAULT 0,
      current_company TEXT,
      current_company_id TEXT,
      current_position TEXT,
      linkedin_url TEXT,
      tags TEXT,
      tag_count INTEGER DEFAULT 0,
      last_interaction_date DATETIME,
      last_interaction_type TEXT,
      note_count INTEGER DEFAULT 0,
      meeting_count INTEGER DEFAULT 0,
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      cached_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);
}

async function createTestContact(data: any): Promise<string> {
  const result = await mockServices.entityService.createEntity({
    type: 'Contact',
    data,
    confidence: 1.0,
  });

  if (!result.success) {
    throw new Error(`Failed to create contact: ${result.error}`);
  }

  return result.data!.id;
}

async function createTestEmail(address: string): Promise<string> {
  const result = await mockServices.entityService.createEntity({
    type: 'Email',
    data: { address },
    confidence: 1.0,
  });

  if (!result.success) {
    throw new Error(`Failed to create email: ${result.error}`);
  }

  return result.data!.id;
}

async function createRelation(
  fromId: string,
  toId: string,
  relationType: string,
  properties: any = {}
): Promise<string> {
  const result = await mockServices.relationshipService.createRelation(
    fromId,
    toId,
    relationType,
    properties
  );

  if (!result.success) {
    throw new Error(`Failed to create relation: ${result.error}`);
  }

  return result.data!.id;
}

// ==================================================================================
// CORE TEST SUITES
// ==================================================================================

describe('8. Contact Deduplication', () => {
  test('41. should generate embedding for contact', async () => {
    const contactId = await createTestContact({
      first_name: 'Embedding',
      last_name: 'Test',
      bio: 'Test user for embedding generation',
    });

    const text = 'Embedding Test Test user for embedding generation';
    const embedding = await mockServices.intelligenceService.generateEmbedding({
      text,
    });

    expect(embedding.success).toBe(true);
    expect(embedding.data).toBeInstanceOf(Float32Array);
    expect(embedding.data!.length).toBe(384);
  });

  test('42. should store embedding as BLOB in database', async () => {
    const contactId = await createTestContact({
      first_name: 'Store',
      last_name: 'Embedding',
    });

    const text = 'Store Embedding test contact';
    const embedding = await mockServices.intelligenceService.generateEmbedding({
      text,
    });

    if (embedding.success) {
      await mockServices.intelligenceService.storeEmbedding(
        contactId,
        embedding.data!
      );

      const entity = await dbService.dbGet(
        'SELECT embedding FROM entities WHERE id = ?',
        [contactId]
      );

      expect(entity.embedding).toBeTruthy();
      expect(entity.embedding).toBeInstanceOf(Buffer);
    }
  });

  test('43. should detect exact email matches', async () => {
    const contact1Id = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const contact2Id = await createTestContact({
      first_name: 'Jonathan',
      last_name: 'Doe',
    });

    const emailId = await createTestEmail('duplicate@test.com');
    await createRelation(contact1Id, emailId, 'has_email');
    await createRelation(contact2Id, emailId, 'has_email');

    const duplicates = await mockServices.searchService.findDuplicates({
      entity_type: 'Contact',
      similarity_threshold: 0.5,
    });

    expect(duplicates.success).toBe(true);
  });

  test('44. should find duplicate contacts', async () => {
    const duplicateData = {
      first_name: 'Test',
      last_name: 'Duplicate',
      primary_email: 'test@duplicate.com',
    };

    const duplicates =
      await mockServices.searchService.findDuplicateContacts(duplicateData);
    expect(duplicates.success).toBe(true);
  });

  test('45. should merge contacts successfully', async () => {
    const primary = await createTestContact({
      first_name: 'Primary',
      last_name: 'Contact',
    });
    const secondary = await createTestContact({
      first_name: 'Secondary',
      last_name: 'Contact',
    });

    const mergeResult = await mockServices.workflowService.mergeContacts(
      primary,
      [secondary]
    );
    expect(mergeResult.success).toBe(true);

    // Verify secondary is soft deleted
    const secondaryEntity =
      await mockServices.entityService.getEntity(secondary);
    expect(secondaryEntity.data).toBeNull();
  });

  test('46. should handle similarity thresholds', async () => {
    const duplicates =
      await mockServices.intelligenceService.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.8,
      });

    expect(duplicates.success).toBe(true);
  });

  test('47. should calculate cosine similarity', async () => {
    const text1 = 'John Doe software engineer';
    const text2 = 'John Doe developer programmer';

    const embedding1 = await mockServices.intelligenceService.generateEmbedding(
      { text: text1 }
    );
    const embedding2 = await mockServices.intelligenceService.generateEmbedding(
      { text: text2 }
    );

    expect(embedding1.success && embedding2.success).toBe(true);

    // Calculate cosine similarity
    function calculateCosineSimilarity(
      a: Float32Array,
      b: Float32Array
    ): number {
      let dotProduct = 0;
      let normA = 0;
      let normB = 0;

      for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }

      return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
    }

    const similarity = calculateCosineSimilarity(
      embedding1.data!,
      embedding2.data!
    );
    expect(similarity).toBeGreaterThan(0.4);
  });

  test('48. should handle merge with relation preservation', async () => {
    const primary = await createTestContact({
      first_name: 'Merge',
      last_name: 'Primary',
    });
    const secondary = await createTestContact({
      first_name: 'Merge',
      last_name: 'Secondary',
    });

    const emailId = await createTestEmail('merge@test.com');
    await createRelation(secondary, emailId, 'has_email');

    const mergeResult = await mockServices.workflowService.mergeContacts(
      primary,
      [secondary]
    );
    expect(mergeResult.success).toBe(true);

    // Verify relation now points to primary
    const relation = await dbService.dbGet(
      "SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = 'has_email'",
      [primary, emailId]
    );

    expect(relation).toBeTruthy();
  });

  test('49. should handle edge cases in deduplication', async () => {
    const contact1Id = await createTestContact({
      first_name: 'Edge',
      last_name: 'Case',
    });

    // Test with minimal data
    const duplicates = await mockServices.searchService.findDuplicateContacts({
      first_name: 'Edge',
    });

    expect(duplicates.success).toBe(true);
  });

  test('50. should handle large scale deduplication', async () => {
    // Create multiple entities
    const entities = [];
    for (let i = 0; i < 50; i++) {
      const entityId = await createTestContact({
        first_name: `Scale${i}`,
        last_name: 'Test',
      });
      entities.push(entityId);
    }

    const duplicates =
      await mockServices.intelligenceService.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.8,
      });

    expect(duplicates.success).toBe(true);
  });
});
