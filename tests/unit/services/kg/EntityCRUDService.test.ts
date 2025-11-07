import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityCRUDService } from '../../../../src/services/kg/EntityCRUDService';
import type { DatabaseService } from '../../../../src/types/services';

/**
 * EntityCRUDService - Core CRUD Operations
 *
 * SOLID Principle: Single Responsibility
 * This service ONLY handles Create, Read, Update, Delete operations
 * for entities. No querying, no batching, no caching logic.
 *
 * Extracted from EntityService.ts (lines 298-889)
 * Target: ~300 lines
 */

describe('EntityCRUDService - SOLID Decomposition', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let crudService: EntityCRUDService;

  beforeEach(() => {
    // Create in-memory SQLite database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Apply Knowledge Graph schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by TEXT,
        updated_by TEXT
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON DEFAULT '{}',
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        valid_to DATETIME,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Wrap in DatabaseService
    dbService = {
      db,
      query: (sql: string, params?: any[]) => db.prepare(sql).all(...(params || [])),
      get: (sql: string, params?: any[]) => db.prepare(sql).get(...(params || [])),
      run: (sql: string, params?: any[]) => db.prepare(sql).run(...(params || [])),
    } as DatabaseService;

    // Create EntityCRUDService (WILL FAIL - class doesn't exist yet)
    crudService = new EntityCRUDService(dbService);
  });

  afterEach(() => {
    db?.close();
  });

  describe('Create Operations', () => {
    it('should create a Contact entity', async () => {
      const result = await crudService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Contact');
      expect(result.data?.name).toBe('John Doe');
      expect(result.data?.properties.first_name).toBe('John');
      expect(result.data?.is_current).toBe(true);
    });

    it('should create a Company entity', async () => {
      const result = await crudService.createEntity({
        type: 'Company',
        data: {
          name: 'Acme Corp',
          domain: 'acme.com',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Company');
      expect(result.data?.name).toBe('Acme Corp');
    });

    it('should generate UUID for new entities', async () => {
      const result = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      expect(result.data?.id).toBeDefined();
      expect(result.data?.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      );
    });

    it('should set timestamps on creation', async () => {
      const before = new Date();

      const result = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      const after = new Date();

      expect(result.data?.created_at).toBeDefined();
      expect(result.data?.updated_at).toBeDefined();
      expect(result.data?.created_at).toBeInstanceOf(Date);
      expect(result.data?.created_at!.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(result.data?.created_at!.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('should track userId if provided', async () => {
      const result = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
        userId: 'user-123',
      });

      expect(result.data?.created_by).toBe('user-123');
      expect(result.data?.updated_by).toBe('user-123');
    });

    it('should create entity without userId (anonymous creation)', async () => {
      // CRITICAL: Tests fix for CodeRabbit issue - undefined audit fields
      // better-sqlite3 refuses undefined bindings, must convert to null
      const result = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'Anonymous', last_name: 'User' },
        // NO userId provided - this should work!
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.name).toBe('Anonymous User');

      // Verify audit fields are NULL in database (not undefined)
      const row = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.id) as any;

      expect(row.created_by).toBeNull(); // NULL (not undefined)
      expect(row.updated_by).toBeNull(); // NULL (not undefined)
    });

    it('should accept minimal Contact data (permissive validation)', async () => {
      // ValidationService is permissive - allows empty Contact data
      // Entity name will be auto-generated as "Unnamed Contact"
      const result = await crudService.createEntity({
        type: 'Contact',
        data: {}, // Minimal data - no required fields
      });

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Unnamed Contact'); // Auto-generated
      expect(result.data?.properties).toEqual({});
    });
  });

  describe('Read Operations', () => {
    it('should get entity by ID', async () => {
      // Create entity first
      const created = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      // Get it back
      const result = await crudService.getEntity(created.data!.id);

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe(created.data!.id);
      expect(result.data?.name).toBe('John Doe');
    });

    it('should return null for non-existent entity', async () => {
      const result = await crudService.getEntity('non-existent-id');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should NOT return deleted entities', async () => {
      // Create entity
      const created = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      // Delete it
      await crudService.deleteEntity(created.data!.id);

      // Try to get it
      const result = await crudService.getEntity(created.data!.id);

      expect(result.success).toBe(true);
      expect(result.data).toBeNull(); // Deleted entities not returned
    });
  });

  describe('Update Operations', () => {
    it('should update entity properties', async () => {
      // Create entity
      const created = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      // Update it
      const result = await crudService.updateEntity({
        id: created.data!.id,
        data: { first_name: 'Jane' },
      });

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('Jane');
      expect(result.data?.properties.last_name).toBe('Doe'); // Preserved
    });

    it('should update entity name', async () => {
      // Create entity
      const created = await crudService.createEntity({
        type: 'Company',
        data: { name: 'Old Name' },
      });

      // Update name explicitly
      const result = await crudService.updateEntity({
        id: created.data!.id,
        name: 'New Name',
      });

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('New Name');
    });

    it('should update timestamps on update', async () => {
      // Create entity
      const created = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      const originalUpdatedAt = created.data!.updated_at;

      // Wait 10ms
      await new Promise((resolve) => setTimeout(resolve, 10));

      // Update it
      const result = await crudService.updateEntity({
        id: created.data!.id,
        data: { first_name: 'Updated' },
      });

      expect(result.data?.updated_at).toBeDefined();
      expect(result.data?.updated_at!.getTime()).toBeGreaterThan(
        originalUpdatedAt!.getTime()
      );
    });

    it('should reject updates to non-existent entities', async () => {
      const result = await crudService.updateEntity({
        id: 'non-existent-id',
        data: { first_name: 'Test' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should deep merge nested properties', async () => {
      // Create entity with nested properties
      const created = await crudService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John',
          address: {
            street: '123 Main St',
            city: 'Boston',
          },
        },
      });

      // Update only city
      const result = await crudService.updateEntity({
        id: created.data!.id,
        data: {
          address: {
            city: 'New York',
          },
        },
      });

      expect(result.data?.properties.address).toEqual({
        street: '123 Main St',
        city: 'New York',
      });
    });
  });

  describe('Delete Operations', () => {
    it('should soft delete entity', async () => {
      // Create entity
      const created = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      // Delete it
      const result = await crudService.deleteEntity(created.data!.id);

      expect(result.success).toBe(true);

      // Verify it's soft deleted
      const row = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(created.data!.id) as any;

      expect(row).toBeDefined();
      expect(row.is_current).toBe(0); // Soft deleted
    });

    it('should cascade delete relations', async () => {
      // Create entities
      const contact = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      const company = await crudService.createEntity({
        type: 'Company',
        data: { name: 'Test Co' },
      });

      // Create relation using raw database (test isolation)
      const relationId = `rel-${contact.data!.id}`;
      const insertResult = db.prepare(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current, created_at)
        VALUES (?, ?, ?, 'works_at', 1, datetime('now'))
      `).run(relationId, contact.data!.id, company.data!.id);

      // Verify INSERT worked
      expect(insertResult.changes).toBe(1);

      // Delete contact (should cascade to relations)
      await crudService.deleteEntity(contact.data!.id);

      // Verify relation still exists but is soft-deleted
      const relation = db.prepare(
        'SELECT * FROM relations WHERE id = ?'
      ).get(relationId) as any;

      expect(relation).toBeDefined();
      expect(relation.is_current).toBe(0);
    });

    it('should track userId on delete', async () => {
      // Create entity
      const created = await crudService.createEntity({
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      // Delete with userId
      await crudService.deleteEntity(created.data!.id, 'user-456');

      // Check updated_by
      const row = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(created.data!.id) as any;

      expect(row.updated_by).toBe('user-456');
    });

    it('should reject deleting non-existent entity', async () => {
      const result = await crudService.deleteEntity('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('Service Isolation', () => {
    it('should NOT have query methods', () => {
      // EntityCRUDService should NOT have these methods:
      expect((crudService as any).queryEntities).toBeUndefined();
      expect((crudService as any).searchByName).toBeUndefined();
    });

    it('should NOT have batch methods', () => {
      // EntityCRUDService should NOT have these methods:
      expect((crudService as any).batchCreate).toBeUndefined();
      expect((crudService as any).batchUpdate).toBeUndefined();
    });

    it('should NOT have cache methods', () => {
      // EntityCRUDService should NOT have these methods:
      expect((crudService as any).clearCache).toBeUndefined();
      expect((crudService as any).getCacheStats).toBeUndefined();
    });

    it('should focus ONLY on CRUD operations', () => {
      // EntityCRUDService should ONLY have:
      expect(typeof crudService.createEntity).toBe('function');
      expect(typeof crudService.getEntity).toBe('function');
      expect(typeof crudService.updateEntity).toBe('function');
      expect(typeof crudService.deleteEntity).toBe('function');
    });
  });
});
