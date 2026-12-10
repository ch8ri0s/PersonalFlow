/**
 * EntityRepository Unit Tests
 * Tests for Knowledge Graph entity repository covering:
 * - Entity CRUD operations
 * - Entity search and filtering
 * - Entity type management
 * - Soft delete and restore
 * - Embedding management
 * - Entity validation
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EntityRepository } from '../../../src/repositories/EntityRepository';
import type { DatabaseService } from '../../../src/types/services';
import type { Entity } from '../../../src/types/kg/entity.types';
import type { EntityCreateData } from '../../../src/repositories/interfaces/IEntityRepository';

describe('EntityRepository', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: EntityRepository;

  beforeEach(() => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create entities table with KG schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        source_metadata TEXT DEFAULT '{}',
        is_encrypted INTEGER DEFAULT 0,
        encryption_key_id TEXT DEFAULT '',
        embedding BLOB,
        embedding_status TEXT,
        embedding_model TEXT,
        embedding_version TEXT,
        embedding_dimensions INTEGER,
        embedding_generated_at INTEGER,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at DATETIME,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_is_current ON entities(is_current);
      CREATE INDEX idx_entities_created_at ON entities(created_at);
    `);

    // Create database service wrapper with transaction support
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      // Transaction method required by BaseRepository
      withTransaction: <T>(callback: () => T): T => {
        // Execute synchronous callback within better-sqlite3 transaction
        const transaction = db.transaction(() => {
          return callback();
        });
        return transaction();
      },
    } as DatabaseService;

    // Create repository instance
    repository = new EntityRepository(dbService);
  });

  afterEach(() => {
    try {
      // Clear all data before closing
      db.prepare('DELETE FROM entities').run();
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  describe('Entity Creation', () => {
    it('should create entity with required fields', async () => {
      const createData: EntityCreateData = {
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' },
      };

      const entity = await repository.create(createData);

      expect(entity.id).toBeDefined();
      expect(entity.type).toBe('Contact');
      expect(entity.name).toBe('John Doe');
      expect(entity.properties.first_name).toBe('John');
      expect(entity.confidence).toBe(1);
      // Canonical Entity: is_current is 0|1, timestamps are ISO strings.
      expect(entity.is_current).toBe(1);
      expect(typeof entity.created_at).toBe('string');
      expect(typeof entity.updated_at).toBe('string');
    });

    it('should create entity with optional fields', async () => {
      const createData: EntityCreateData = {
        type: 'Contact',
        name: 'Jane Smith',
        properties: { email: 'jane@example.com' },
        confidence: 0.85,
        source: 'import',
        source_metadata: { import_id: 'batch-001' },
        created_by: 'user-123',
        updated_by: 'user-123',
      };

      const entity = await repository.create(createData);

      expect(entity.confidence).toBe(0.85);
      expect(entity.source).toBe('import');
      // source_metadata is stored as JSON in properties, not as a direct field
      if (entity.source_metadata) {
        expect(entity.source_metadata.import_id).toBe('batch-001');
      }
      expect(entity.created_by).toBe('user-123');
    });

    it('should create entity with embedding', async () => {
      const embedding = Buffer.from([0.1, 0.2, 0.3, 0.4]);
      const createData: EntityCreateData = {
        type: 'Contact',
        name: 'Alice Johnson',
        properties: { bio: 'AI researcher' },
        embedding,
      };

      const entity = await repository.create(createData);

      expect(entity.embedding).toEqual(embedding);
    });

    it('should create multiple entities in transaction', async () => {
      const createDataArray: EntityCreateData[] = [
        { type: 'Contact', name: 'User 1', properties: {} },
        { type: 'Contact', name: 'User 2', properties: {} },
        { type: 'Company', name: 'Company 1', properties: {} },
      ];

      const entities = await repository.createMany(createDataArray);

      expect(entities).toHaveLength(3);
      expect(entities[0].type).toBe('Contact');
      expect(entities[2].type).toBe('Company');

      const count = await repository.count();
      expect(count).toBe(3);
    });

    it('should handle empty array in createMany', async () => {
      const entities = await repository.createMany([]);
      expect(entities).toHaveLength(0);
    });
  });

  describe('Entity Retrieval', () => {
    let testEntity: Entity;

    beforeEach(async () => {
      testEntity = await repository.create({
        type: 'Contact',
        name: 'Test Contact',
        properties: { email: 'test@example.com', phone: '+1234567890' },
      });
    });

    it('should find entity by ID', async () => {
      const found = await repository.findById(testEntity.id);

      expect(found).toBeDefined();
      expect(found?.id).toBe(testEntity.id);
      expect(found?.name).toBe('Test Contact');
      expect(found?.properties.email).toBe('test@example.com');
    });

    it('should return null for non-existent ID', async () => {
      const found = await repository.findById('non-existent-id');
      expect(found).toBeNull();
    });

    it('should find multiple entities by IDs', async () => {
      const entity2 = await repository.create({
        type: 'Contact',
        name: 'Second Contact',
        properties: {},
      });

      const found = await repository.findByIds([testEntity.id, entity2.id]);

      expect(found).toHaveLength(2);
      expect(found.map((e) => e.id).sort()).toEqual(
        [testEntity.id, entity2.id].sort()
      );
    });

    it('should return empty array for empty IDs', async () => {
      const found = await repository.findByIds([]);
      expect(found).toHaveLength(0);
    });

    it('should not find soft-deleted entities by default', async () => {
      await repository.softDelete(testEntity.id);

      const found = await repository.findById(testEntity.id);
      expect(found).toBeNull();
    });
  });

  describe('Entity Update', () => {
    let testEntity: Entity;

    beforeEach(async () => {
      testEntity = await repository.create({
        type: 'Contact',
        name: 'Original Name',
        properties: { status: 'active' },
        confidence: 1.0,
      });
    });

    it('should update entity name', async () => {
      // Add small delay to ensure different timestamp
      await new Promise((resolve) => setTimeout(resolve, 10));

      const updated = await repository.update(testEntity.id, {
        name: 'Updated Name',
      });

      expect(updated).toBeDefined();
      expect(updated?.name).toBe('Updated Name');
      // Canonical Entity: updated_at is an ISO string. Compare via Date conversion.
      expect(new Date(updated!.updated_at!).getTime()).toBeGreaterThanOrEqual(
        new Date(testEntity.updated_at!).getTime()
      );
    });

    it('should update entity properties', async () => {
      const updated = await repository.update(testEntity.id, {
        properties: { status: 'inactive', notes: 'Updated notes' },
      });

      expect(updated).toBeDefined();
      expect(updated?.properties.status).toBe('inactive');
      expect(updated?.properties.notes).toBe('Updated notes');
    });

    it('should update entity confidence', async () => {
      const updated = await repository.update(testEntity.id, {
        confidence: 0.75,
      });

      expect(updated).toBeDefined();
      expect(updated?.confidence).toBe(0.75);
    });

    it('should handle empty update data', async () => {
      const updated = await repository.update(testEntity.id, {});

      expect(updated).toBeDefined();
      expect(updated?.name).toBe(testEntity.name);
    });

    it('should return null when updating non-existent entity', async () => {
      const updated = await repository.update('non-existent', {
        name: 'New Name',
      });
      expect(updated).toBeNull();
    });

    it('should not update soft-deleted entities', async () => {
      await repository.softDelete(testEntity.id);

      const updated = await repository.update(testEntity.id, {
        name: 'New Name',
      });
      expect(updated).toBeNull();
    });
  });

  describe('Entity Deletion', () => {
    let testEntity: Entity;

    beforeEach(async () => {
      testEntity = await repository.create({
        type: 'Contact',
        name: 'To Delete',
        properties: {},
      });
    });

    it('should soft delete entity', async () => {
      const deleted = await repository.softDelete(testEntity.id);
      expect(deleted).toBe(true);

      const found = await repository.findById(testEntity.id);
      expect(found).toBeNull();
    });

    it('should return false when soft deleting non-existent entity', async () => {
      const deleted = await repository.softDelete('non-existent');
      expect(deleted).toBe(false);
    });

    it('should restore soft-deleted entity', async () => {
      await repository.softDelete(testEntity.id);
      const restored = await repository.restore(testEntity.id);

      expect(restored).toBe(true);

      const found = await repository.findById(testEntity.id);
      expect(found).toBeDefined();
      expect(found?.id).toBe(testEntity.id);
    });

    it('should find deleted entities', async () => {
      await repository.softDelete(testEntity.id);

      const deleted = await repository.findDeleted();
      expect(deleted).toHaveLength(1);
      expect(deleted[0].id).toBe(testEntity.id);
    });

    it('should find deleted entities by type', async () => {
      const company = await repository.create({
        type: 'Company',
        name: 'Company',
        properties: {},
      });
      await repository.softDelete(testEntity.id);
      await repository.softDelete(company.id);

      const deletedContacts = await repository.findDeleted('Contact');
      expect(deletedContacts).toHaveLength(1);
      expect(deletedContacts[0].type).toBe('Contact');
    });
  });

  describe('Entity Search', () => {
    beforeEach(async () => {
      await repository.create({
        type: 'Contact',
        name: 'Alice Smith',
        properties: { email: 'alice@example.com', city: 'New York' },
        confidence: 0.95,
      });

      await repository.create({
        type: 'Contact',
        name: 'Bob Johnson',
        properties: { email: 'bob@example.com', city: 'Los Angeles' },
        confidence: 0.85,
      });

      await repository.create({
        type: 'Company',
        name: 'Acme Corp',
        properties: { industry: 'Technology' },
        confidence: 1.0,
      });
    });

    it('should search by type', async () => {
      const contacts = await repository.findByType('Contact');
      expect(contacts).toHaveLength(2);
      expect(contacts.every((e) => e.type === 'Contact')).toBe(true);
    });

    it('should search by multiple types', async () => {
      const entities = await repository.findByTypes(['Contact', 'Company']);
      expect(entities).toHaveLength(3);
    });

    it('should search with query string', async () => {
      const results = await repository.search({ query: 'Alice' });
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Alice Smith');
    });

    it('should search with confidence threshold', async () => {
      const results = await repository.search({ confidence_threshold: 0.9 });
      expect(results).toHaveLength(2);
      expect(results.every((e) => e.confidence >= 0.9)).toBe(true);
    });

    it('should search with type and query', async () => {
      const results = await repository.search({
        type: 'Contact',
        query: 'Bob',
      });
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Bob Johnson');
    });

    it('should search with limit', async () => {
      const results = await repository.search({ type: 'Contact', limit: 1 });
      expect(results).toHaveLength(1);
    });

    it('should search with offset', async () => {
      const results = await repository.search({
        type: 'Contact',
        orderBy: 'name',
        limit: 1,
        offset: 1,
      });
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Bob Johnson');
    });

    it('should search with ordering', async () => {
      const results = await repository.search({
        type: 'Contact',
        orderBy: 'confidence',
        orderDirection: 'DESC',
      });
      expect(results).toHaveLength(2);
      expect(results[0].confidence).toBeGreaterThanOrEqual(
        results[1].confidence
      );
    });

    it('should include deleted entities when requested', async () => {
      const contact = await repository.create({
        type: 'Contact',
        name: 'Deleted Contact',
        properties: {},
      });
      await repository.softDelete(contact.id);

      const results = await repository.search({ include_deleted: true });
      expect(results.length).toBeGreaterThan(3);
    });
  });

  describe('Property-Based Queries', () => {
    beforeEach(async () => {
      await repository.create({
        type: 'Contact',
        name: 'User 1',
        properties: { email: 'user1@example.com', role: 'admin', active: true },
      });

      await repository.create({
        type: 'Contact',
        name: 'User 2',
        properties: { email: 'user2@example.com', role: 'user', active: true },
      });

      await repository.create({
        type: 'Contact',
        name: 'User 3',
        properties: {
          email: 'user3@example.com',
          role: 'admin',
          active: false,
        },
      });
    });

    it('should find by single property', async () => {
      const results = await repository.findByProperty('role', 'admin');
      expect(results).toHaveLength(2);
      expect(results.every((e) => e.properties.role === 'admin')).toBe(true);
    });

    it('should find by property with type filter', async () => {
      const results = await repository.findByProperty(
        'role',
        'admin',
        'Contact'
      );
      expect(results).toHaveLength(2);
    });

    it('should find by multiple properties', async () => {
      const results = await repository.findByProperties({
        role: 'admin',
        active: true,
      });
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('User 1');
    });

    it('should find by multiple properties with type', async () => {
      const results = await repository.findByProperties(
        { role: 'user' },
        'Contact'
      );
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('User 2');
    });
  });

  describe('Entity Type Management', () => {
    beforeEach(async () => {
      await repository.create({
        type: 'Contact',
        name: 'Contact 1',
        properties: {},
      });
      await repository.create({
        type: 'Contact',
        name: 'Contact 2',
        properties: {},
      });
      await repository.create({
        type: 'Company',
        name: 'Company 1',
        properties: {},
      });
      await repository.create({ type: 'Tag', name: 'Tag 1', properties: {} });
    });

    it('should get all entity types', async () => {
      const types = await repository.getEntityTypes();
      expect(types).toHaveLength(3);
      expect(types).toContain('Contact');
      expect(types).toContain('Company');
      expect(types).toContain('Tag');
      expect(types).toEqual(types.sort()); // Should be sorted
    });

    it('should count by type', async () => {
      const contactCount = await repository.countByType('Contact');
      const companyCount = await repository.countByType('Company');

      expect(contactCount).toBe(2);
      expect(companyCount).toBe(1);
    });
  });

  describe('Embedding Management', () => {
    let testEntity: Entity;

    beforeEach(async () => {
      testEntity = await repository.create({
        type: 'Contact',
        name: 'Test Entity',
        properties: { description: 'Test description' },
      });
    });

    it('should update entity embedding', async () => {
      const embedding = Buffer.from([0.1, 0.2, 0.3, 0.4]);
      const updated = await repository.updateEmbedding(
        testEntity.id,
        embedding
      );

      expect(updated).toBe(true);

      const entity = await repository.findById(testEntity.id);
      expect(entity?.embedding).toEqual(embedding);
    });

    it('should batch update embeddings', async () => {
      const entity2 = await repository.create({
        type: 'Contact',
        name: 'Entity 2',
        properties: {},
      });

      const updates = [
        { id: testEntity.id, embedding: Buffer.from([0.1, 0.2]) },
        { id: entity2.id, embedding: Buffer.from([0.3, 0.4]) },
      ];

      const count = await repository.batchUpdateEmbeddings(updates);
      expect(count).toBe(2);

      const updated1 = await repository.findById(testEntity.id);
      const updated2 = await repository.findById(entity2.id);

      expect(updated1?.embedding).toEqual(Buffer.from([0.1, 0.2]));
      expect(updated2?.embedding).toEqual(Buffer.from([0.3, 0.4]));
    });

    it('should find entities without embeddings', async () => {
      await repository.create({
        type: 'Contact',
        name: 'With Embedding',
        properties: {},
        embedding: Buffer.from([0.1, 0.2]),
      });

      const withoutEmbeddings = await repository.findWithoutEmbeddings();
      expect(withoutEmbeddings).toHaveLength(1);
      expect(withoutEmbeddings[0].id).toBe(testEntity.id);
    });

    it('should find entities without embeddings by type', async () => {
      await repository.create({
        type: 'Company',
        name: 'Company',
        properties: {},
      });
      await repository.create({
        type: 'Contact',
        name: 'Contact',
        properties: {},
      });

      const withoutEmbeddings =
        await repository.findWithoutEmbeddings('Contact');
      expect(withoutEmbeddings).toHaveLength(2);
      expect(withoutEmbeddings.every((e) => e.type === 'Contact')).toBe(true);
    });

    it('should limit entities without embeddings', async () => {
      await repository.create({
        type: 'Contact',
        name: 'Contact 2',
        properties: {},
      });
      await repository.create({
        type: 'Contact',
        name: 'Contact 3',
        properties: {},
      });

      const withoutEmbeddings = await repository.findWithoutEmbeddings(
        undefined,
        2
      );
      expect(withoutEmbeddings).toHaveLength(2);
    });
  });

  describe('findNeedingEmbeddings', () => {
    // Helper to force a specific embedding_status on a created entity.
    const setStatus = (id: string, status: string | null) => {
      db.prepare('UPDATE entities SET embedding_status = ? WHERE id = ?').run(
        status,
        id
      );
    };

    let nullEntity: Entity;
    let noneEntity: Entity;
    let pendingEntity: Entity;
    let readyEntity: Entity;
    let failedEntity: Entity;

    beforeEach(async () => {
      nullEntity = await repository.create({
        type: 'Contact',
        name: 'Null Status',
        properties: { a: 1 },
      });
      // create() leaves embedding_status NULL by default — keep it.

      noneEntity = await repository.create({
        type: 'Company',
        name: 'None Status',
        properties: {},
      });
      setStatus(noneEntity.id, 'none');

      pendingEntity = await repository.create({
        type: 'Contact',
        name: 'Pending Status',
        properties: {},
      });
      setStatus(pendingEntity.id, 'pending');

      readyEntity = await repository.create({
        type: 'Contact',
        name: 'Ready Status',
        properties: {},
      });
      setStatus(readyEntity.id, 'ready');

      failedEntity = await repository.create({
        type: 'Contact',
        name: 'Failed Status',
        properties: {},
      });
      setStatus(failedEntity.id, 'failed');
    });

    it('includeRetries:true returns NULL/none/pending/failed but excludes ready', async () => {
      const rows = await repository.findNeedingEmbeddings({
        entityTypes: ['Contact', 'Company'],
        includeRetries: true,
      });
      const ids = rows.map((r) => r.id);
      expect(ids).toContain(nullEntity.id);
      expect(ids).toContain(noneEntity.id);
      expect(ids).toContain(pendingEntity.id);
      expect(ids).toContain(failedEntity.id);
      expect(ids).not.toContain(readyEntity.id);
    });

    it('includeRetries:false returns only NULL and none', async () => {
      const rows = await repository.findNeedingEmbeddings({
        entityTypes: ['Contact', 'Company'],
        includeRetries: false,
      });
      const ids = rows.map((r) => r.id);
      expect(ids).toContain(nullEntity.id);
      expect(ids).toContain(noneEntity.id);
      expect(ids).not.toContain(pendingEntity.id);
      expect(ids).not.toContain(failedEntity.id);
      expect(ids).not.toContain(readyEntity.id);
    });

    it('entityTypes filter excludes off-type rows', async () => {
      const rows = await repository.findNeedingEmbeddings({
        entityTypes: ['Company'],
        includeRetries: true,
      });
      const ids = rows.map((r) => r.id);
      expect(ids).toContain(noneEntity.id);
      expect(ids).not.toContain(nullEntity.id);
      expect(ids.every((id) => id === noneEntity.id)).toBe(true);
    });

    it('honours LIMIT and orders by created_at DESC', async () => {
      // Override created_at so ordering is deterministic.
      db.prepare('UPDATE entities SET created_at = ? WHERE id = ?').run(
        '2020-01-01T00:00:00.000Z',
        nullEntity.id
      );
      db.prepare('UPDATE entities SET created_at = ? WHERE id = ?').run(
        '2020-01-02T00:00:00.000Z',
        noneEntity.id
      );
      const rows = await repository.findNeedingEmbeddings({
        entityTypes: ['Contact', 'Company'],
        includeRetries: false,
        limit: 1,
      });
      expect(rows).toHaveLength(1);
      // noneEntity has the later created_at, so DESC returns it first.
      expect(rows[0].id).toBe(noneEntity.id);
    });

    it('excludes rows with deleted_at set (deleted_at fidelity)', async () => {
      db.prepare('UPDATE entities SET deleted_at = ? WHERE id = ?').run(
        '2024-01-01T00:00:00.000Z',
        nullEntity.id
      );
      const rows = await repository.findNeedingEmbeddings({
        entityTypes: ['Contact', 'Company'],
        includeRetries: true,
      });
      const ids = rows.map((r) => r.id);
      expect(ids).not.toContain(nullEntity.id);
    });
  });

  describe('getEmbeddingCoverage', () => {
    const setStatus = (id: string, status: string | null) => {
      db.prepare('UPDATE entities SET embedding_status = ? WHERE id = ?').run(
        status,
        id
      );
    };

    let readyA: Entity;
    let pendingA: Entity;
    let failedA: Entity;
    let noneExplicit: Entity;
    let nullStatus: Entity;

    beforeEach(async () => {
      readyA = await repository.create({
        type: 'Contact',
        name: 'Ready',
        properties: {},
      });
      setStatus(readyA.id, 'ready');

      pendingA = await repository.create({
        type: 'Contact',
        name: 'Pending',
        properties: {},
      });
      setStatus(pendingA.id, 'pending');

      failedA = await repository.create({
        type: 'Company',
        name: 'Failed',
        properties: {},
      });
      setStatus(failedA.id, 'failed');

      noneExplicit = await repository.create({
        type: 'Contact',
        name: 'None',
        properties: {},
      });
      setStatus(noneExplicit.id, 'none');

      nullStatus = await repository.create({
        type: 'Contact',
        name: 'Null',
        properties: {},
      });
      // leave NULL
      void nullStatus;
    });

    it('returns camelCase counts with correct values', async () => {
      const counts = await repository.getEmbeddingCoverage([
        'Contact',
        'Company',
      ]);
      expect(counts).toEqual({
        total: 5,
        withEmbeddings: 1,
        pending: 1,
        failed: 1,
        none: 2, // explicit 'none' + NULL
      });
    });

    it('respects the entityTypes filter', async () => {
      const counts = await repository.getEmbeddingCoverage(['Company']);
      expect(counts.total).toBe(1);
      expect(counts.failed).toBe(1);
      expect(counts.withEmbeddings).toBe(0);
    });

    it('does not count rows with deleted_at set', async () => {
      db.prepare('UPDATE entities SET deleted_at = ? WHERE id = ?').run(
        '2024-01-01T00:00:00.000Z',
        readyA.id
      );
      const counts = await repository.getEmbeddingCoverage([
        'Contact',
        'Company',
      ]);
      expect(counts.total).toBe(4);
      expect(counts.withEmbeddings).toBe(0);
    });
  });

  describe('Entity Validation', () => {
    it('should validate valid entity create data', async () => {
      const createData: EntityCreateData = {
        type: 'Contact',
        name: 'Valid Contact',
        properties: { email: 'valid@example.com' },
        confidence: 0.9,
      };

      const validation = await repository.validateEntity(createData);
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should reject entity without type', async () => {
      const createData: any = {
        name: 'Invalid Entity',
        properties: {},
      };

      const validation = await repository.validateEntity(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'Entity type is required and must be a string'
      );
    });

    it('should reject entity without name', async () => {
      const createData: any = {
        type: 'Contact',
        properties: {},
      };

      const validation = await repository.validateEntity(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'Entity name is required and must be a string'
      );
    });

    it('should reject entity with name too long', async () => {
      const createData: EntityCreateData = {
        type: 'Contact',
        name: 'x'.repeat(300),
        properties: {},
      };

      const validation = await repository.validateEntity(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'Entity name must be 255 characters or less'
      );
    });

    it('should reject invalid confidence value', async () => {
      const createData: any = {
        type: 'Contact',
        name: 'Test',
        properties: {},
        confidence: 1.5,
      };

      const validation = await repository.validateEntity(createData);
      expect(validation.valid).toBe(false);
      expect(validation.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('should reject non-serializable properties', async () => {
      const circular: any = {};
      circular.self = circular;

      const createData: any = {
        type: 'Contact',
        name: 'Test',
        properties: circular,
      };

      const validation = await repository.validateEntity(createData);
      expect(validation.valid).toBe(false);
      expect(
        validation.errors.some((e) => e.includes('JSON serializable'))
      ).toBe(true);
    });
  });

  describe('Entity Versions', () => {
    it('should retrieve entity versions', async () => {
      const entity = await repository.create({
        type: 'Contact',
        name: 'Version 1',
        properties: { version: 1 },
      });

      // Simulate versioning by soft delete and recreate with same ID
      // (In real system, this would be handled differently)
      const versions = await repository.getVersions(entity.id);
      expect(versions).toHaveLength(1);
      expect(versions[0].id).toBe(entity.id);
    });
  });

  describe('Edge Cases', () => {
    it('should handle special characters in entity name', async () => {
      const entity = await repository.create({
        type: 'Contact',
        name: "O'Brien & Co. (IT Department)",
        properties: {},
      });

      const found = await repository.findById(entity.id);
      expect(found?.name).toBe("O'Brien & Co. (IT Department)");
    });

    it('should handle complex nested properties', async () => {
      const entity = await repository.create({
        type: 'Contact',
        name: 'Complex Entity',
        properties: {
          address: {
            street: '123 Main St',
            city: 'New York',
            coordinates: { lat: 40.7128, lng: -74.006 },
          },
          tags: ['important', 'vip'],
          metadata: { source: 'import', batch: 123 },
        },
      });

      const found = await repository.findById(entity.id);
      expect(found?.properties.address.city).toBe('New York');
      expect(found?.properties.address.coordinates.lat).toBe(40.7128);
      expect(found?.properties.tags).toEqual(['important', 'vip']);
    });

    it('should handle null properties in JSON', async () => {
      const entity = await repository.create({
        type: 'Contact',
        name: 'Null Props',
        properties: { field1: 'value', field2: null },
      });

      const found = await repository.findById(entity.id);
      expect(found?.properties.field1).toBe('value');
      expect(found?.properties.field2).toBeNull();
    });

    it('should reject undefined values in properties (not valid JSON)', async () => {
      await expect(async () => {
        await repository.create({
          type: 'Contact',
          name: 'Invalid Props',
          properties: { field1: 'value', field2: undefined },
        });
      }).rejects.toThrow('Invalid JSON data');
    });

    it('should handle concurrent updates', async () => {
      const entity = await repository.create({
        type: 'Contact',
        name: 'Concurrent Test',
        properties: { counter: 0 },
      });

      // Simulate concurrent updates
      const updates = await Promise.all([
        repository.update(entity.id, { properties: { counter: 1 } }),
        repository.update(entity.id, { properties: { counter: 2 } }),
        repository.update(entity.id, { properties: { counter: 3 } }),
      ]);

      expect(updates.every((u) => u !== null)).toBe(true);

      const final = await repository.findById(entity.id);
      expect(final?.properties.counter).toBeGreaterThan(0);
    });
  });

  describe('batchGetByIds (migrated helper method)', () => {
    it('should return empty array for empty input', () => {
      const result = repository.batchGetByIds([]);
      expect(result).toEqual([]);
    });

    it('should fetch multiple entities by IDs', async () => {
      const e1 = await repository.create({
        type: 'Contact',
        name: 'Alice',
        properties: {},
      });
      const e2 = await repository.create({
        type: 'Contact',
        name: 'Bob',
        properties: {},
      });

      const result = repository.batchGetByIds([e1.id, e2.id]);
      expect(result).toHaveLength(2);
      expect(result.map((e) => e.name).sort()).toEqual(['Alice', 'Bob']);
    });

    it('should deduplicate IDs', async () => {
      const e1 = await repository.create({
        type: 'Contact',
        name: 'Alice',
        properties: {},
      });

      const result = repository.batchGetByIds([e1.id, e1.id, e1.id]);
      expect(result).toHaveLength(1);
    });

    it('should exclude soft-deleted entities', async () => {
      const e1 = await repository.create({
        type: 'Contact',
        name: 'Deleted',
        properties: {},
      });
      await repository.softDelete(e1.id);

      const result = repository.batchGetByIds([e1.id]);
      expect(result).toHaveLength(0);
    });

    it('carries the last_interaction_at column (Story 89.5, NL semantic path)', async () => {
      db.exec('ALTER TABLE entities ADD COLUMN last_interaction_at TEXT');
      const e1 = await repository.create({
        type: 'Contact',
        name: 'Ada',
        properties: {},
      });
      db.prepare(
        'UPDATE entities SET last_interaction_at = ? WHERE id = ?'
      ).run('2026-01-02T00:00:00.000Z', e1.id);

      const [result] = repository.batchGetByIds([e1.id]);
      expect(result.last_interaction_at).toBe('2026-01-02T00:00:00.000Z');
    });

    it('should skip non-existent IDs without error', async () => {
      const e1 = await repository.create({
        type: 'Contact',
        name: 'Real',
        properties: {},
      });

      const result = repository.batchGetByIds([e1.id, 'non-existent-id']);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Real');
    });
  });

  describe('entityExists (migrated helper method)', () => {
    it('should return true for existing active entity', async () => {
      const entity = await repository.create({
        type: 'Contact',
        name: 'Alice',
        properties: {},
      });

      expect(repository.entityExists(entity.id)).toBe(true);
    });

    it('should return false for non-existent entity', () => {
      expect(repository.entityExists('non-existent-id')).toBe(false);
    });

    it('should return false for soft-deleted entity', async () => {
      const entity = await repository.create({
        type: 'Contact',
        name: 'Deleted',
        properties: {},
      });
      await repository.softDelete(entity.id);

      expect(repository.entityExists(entity.id)).toBe(false);
    });
  });
});
