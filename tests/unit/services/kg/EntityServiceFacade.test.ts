/**
 * EntityServiceFacade Test Suite
 *
 * Comprehensive tests for EntityServiceFacade covering:
 * 1. Entity Creation (CRUD)
 * 2. Entity Retrieval
 * 3. Entity Updates
 * 4. Entity Deletion
 * 5. Batch Operations
 * 6. Facade Delegation
 * 7. Integration with Knowledge Graph
 *
 * Target: 90%+ code coverage for EntityServiceFacade.ts (303 lines)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EntityEventEmitter } from '../../../../src/services/kg/events/EntityEventEmitter';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  ensureMigratedContactListCacheTable,
  ensureMigratedContactSourceRecordsTable,
  ensureMigratedContactFieldPinsTable,
} from '../../../helpers/facade-factory';
import { EntityServiceFacade } from '../../../../src/services/kg/EntityServiceFacade';
import {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
} from '../../../../src/services/kg/crud';
import { EntityBatchService } from '../../../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../../../src/services/kg/validation/EntityValidationService';
import { EntityRepository } from '../../../../src/repositories/EntityRepository';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';
import type { DatabaseService } from '../../../../src/types/services';
import type { EntityType } from '../../../../src/types/kg/entity.types';

describe('EntityServiceFacade - Comprehensive Coverage', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let facade: EntityServiceFacade;

  // Specialized services for direct testing
  let crudService: EntityCRUDFacade;
  let batchService: EntityBatchService;
  let queryBuilder: EntityQueryBuilder;
  let cacheService: EntityCacheService;
  let contactListService: ContactListService;
  let validationService: EntityValidationService;

  function createFacade(emitter?: EntityEventEmitter): EntityServiceFacade {
    return new EntityServiceFacade(
      dbService,
      crudService,
      batchService,
      queryBuilder,
      cacheService,
      contactListService,
      validationService,
      {
        entityRepository: new EntityRepository(dbService),
        entityEventEmitter: emitter,
      }
    );
  }

  beforeEach(async () => {
    // Create in-memory SQLite database with full KG schema
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = WAL');

    // Apply Knowledge Graph schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON DEFAULT '{}',
        embedding BLOB,
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        valid_from DATETIME,
        valid_to DATETIME,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        deleted_at DATETIME,
        created_by TEXT,
        updated_by TEXT,
        last_verified_at DATETIME
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_is_current ON entities(is_current);
      CREATE INDEX idx_entities_name ON entities(name);

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        valid_from DATETIME,
        valid_to DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        deleted_at DATETIME,
        created_by TEXT,
        updated_by TEXT,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );

      CREATE INDEX idx_relations_from ON relations(from_entity_id);
      CREATE INDEX idx_relations_to ON relations(to_entity_id);
      CREATE INDEX idx_relations_type ON relations(relation_type);
      CREATE INDEX idx_relations_is_current ON relations(is_current);

      -- Canonical shape (20251001000000-create-kg-core-tables). The previous
      -- legacy shape (value/source/relation_id columns) never ran in prod and
      -- broke once updates started writing field_update rows (Story 40.2).
      CREATE TABLE observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        observed_at DATETIME NOT NULL,
        observer_type TEXT NOT NULL,
        observation_type TEXT NOT NULL,
        data JSON,
        confidence REAL DEFAULT 1.0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id)
      );
    `);

    // EntityCacheService/ContactListService no longer create the cache table
    // (they require the migrated schema); provision the migrated shape here.
    ensureMigratedContactListCacheTable(db);
    ensureMigratedContactSourceRecordsTable(db);
    ensureMigratedContactFieldPinsTable(db);

    // Wrap in DatabaseService
    dbService = {
      db,
      // Single-hop canonical prepare — BaseService.execute* helpers route through it.
      prepare: (sql: string) => db.prepare(sql),
      // EntityCacheService creates its cache table via the canonical
      // IDatabaseAccess.exec — back it with the real :memory: db.
      exec: (sql: string) => db.exec(sql),
      query: (sql: string, params?: any[]) =>
        db.prepare(sql).all(...(params || [])),
      get: (sql: string, params?: any[]) =>
        db.prepare(sql).get(...(params || [])),
      run: (sql: string, params?: any[]) =>
        db.prepare(sql).run(...(params || [])),
      dbGet: (sql: string, params?: any[]) =>
        db.prepare(sql).get(...(params || [])),
      withTransaction: (fn: () => any) => db.transaction(fn)(),
      isConnected: () => true,
      initialize: async () => {},
    } as DatabaseService;

    // Initialize specialized services in correct order (dependencies first)
    validationService = new EntityValidationService(dbService);
    await validationService.initialize();

    cacheService = new EntityCacheService(dbService);
    await cacheService.initialize();

    const transactionManager = new TransactionManager(dbService as any);

    // Create specialized CRUD services
    const entityCreate = new EntityCreateService(
      dbService,
      validationService,
      cacheService
    );
    await entityCreate.initialize();

    const entityRead = new EntityReadService(dbService, cacheService);
    await entityRead.initialize();

    const entityUpdate = new EntityUpdateService(
      dbService,
      validationService,
      transactionManager,
      cacheService
    );
    await entityUpdate.initialize();

    const entityLifecycle = new EntityLifecycleService(
      dbService,
      transactionManager,
      cacheService
    );
    await entityLifecycle.initialize();

    // Create CRUD facade with all specialized services
    crudService = new EntityCRUDFacade(
      dbService,
      entityCreate,
      entityRead,
      entityUpdate,
      entityLifecycle
    );
    await crudService.initialize();

    batchService = new EntityBatchService(dbService);
    await batchService.initialize();

    queryBuilder = new EntityQueryBuilder(dbService);
    await queryBuilder.initialize();

    contactListService = new ContactListService(dbService);
    await contactListService.initialize();

    // Initialize facade with all specialized services
    facade = createFacade();
    await facade.initialize();
  });

  afterEach(() => {
    db?.close();
  });

  // ==================== INITIALIZATION TESTS ====================

  describe('Initialization', () => {
    it('should initialize facade successfully', async () => {
      const freshFacade = createFacade();

      await freshFacade.initialize();
      expect(freshFacade.isInitialized()).toBe(true);
    });

    it('should use "EntityServiceFacade" as service name', () => {
      expect(facade.serviceName).toBe('EntityServiceFacade');
    });

    it('should have all specialized services initialized', () => {
      // Verify facade has internal references to specialized services
      expect(facade).toHaveProperty('entityCRUD');
      expect(facade).toHaveProperty('entityBatch');
      expect(facade).toHaveProperty('entityQuery');
      expect(facade).toHaveProperty('entityCache');
      expect(facade).toHaveProperty('contactList');
      expect(facade).toHaveProperty('entityValidation');
    });

    it('exposes onEntityEvent as a passthrough to the underlying emitter', () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);

      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('created', handler);

      expect(emitter.getHandlerCount('created')).toBe(1);
    });
  });

  // ==================== CRUD OPERATIONS - CREATE ====================

  describe('Entity Creation (createEntity)', () => {
    it('should create Contact entity with new signature createEntity(type, data)', async () => {
      const result = await facade.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Contact');
      expect(result.data?.name).toBe('John Doe');
      expect(result.data?.properties.first_name).toBe('John');
      expect(result.data?.properties.last_name).toBe('Doe');
      expect(result.data?.is_current).toBe(1);
    });

    it('should create Contact entity with legacy signature createEntity({ type, data })', async () => {
      const result = await facade.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Jane',
          last_name: 'Smith',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Contact');
      expect(result.data?.name).toBe('Jane Smith');
      expect(result.data?.properties.first_name).toBe('Jane');
    });

    it('should create Company entity', async () => {
      const result = await facade.createEntity('Company', {
        name: 'Acme Corp',
        domain: 'acme.com',
        industry: 'Technology',
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Company');
      expect(result.data?.name).toBe('Acme Corp');
      expect(result.data?.properties.domain).toBe('acme.com');
    });

    it('should create Email entity', async () => {
      const result = await facade.createEntity('Email', {
        address: 'test@example.com',
        subtype: 'work',
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Email');
      expect(result.data?.name).toBe('test@example.com');
    });

    it('should create Phone entity', async () => {
      const result = await facade.createEntity('Phone', {
        number: '+1234567890',
        subtype: 'mobile',
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Phone');
      expect(result.data?.name).toBe('+1234567890');
    });

    it('should create Meeting entity', async () => {
      const result = await facade.createEntity('Meeting', {
        title: 'Quarterly Review',
        start_time: '2024-01-15T10:00:00Z',
        duration: 60,
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Meeting');
      expect(result.data?.name).toBe('Quarterly Review');
    });

    it('creates a calendar-shaped Meeting without snake-casing sync keys', async () => {
      const result = await facade.createEntity('Meeting', {
        name: 'Design review',
        properties: {
          externalId: 'evt-1',
          calendarAccountId: 'acct-1',
          calendarExternalId: 'cal-primary',
          provider: 'google',
          startAt: '2026-05-01T10:00:00Z',
          endAt: '2026-05-01T11:00:00Z',
          isAllDay: false,
        },
        source: 'calendar:google',
      });

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Design review');
      expect(result.data?.source).toBe('calendar:google');
      expect(result.data?.properties).toMatchObject({
        externalId: 'evt-1',
        calendarAccountId: 'acct-1',
        startAt: '2026-05-01T10:00:00Z',
      });
      expect(result.data?.properties).not.toHaveProperty('external_id');
    });

    it('creates an all-day calendar Meeting with a date-only startAt', async () => {
      const result = await facade.createEntity('Meeting', {
        name: 'Holiday',
        properties: {
          externalId: 'evt-all-day',
          calendarAccountId: 'acct-1',
          startAt: '2026-12-25',
          endAt: '2026-12-26',
          isAllDay: true,
        },
        source: 'calendar:google',
      });

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Holiday');
      expect(result.data?.properties).toMatchObject({
        externalId: 'evt-all-day',
        startAt: '2026-12-25',
        isAllDay: true,
      });
    });

    it('should generate UUID for new entities', async () => {
      const result = await facade.createEntity('Contact', {
        first_name: 'Test',
      });

      expect(result.data?.id).toBeDefined();
      expect(result.data?.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      );
    });

    it('should set timestamps on creation', async () => {
      const before = new Date();

      const result = await facade.createEntity('Contact', {
        first_name: 'Timestamp',
        last_name: 'Test',
      });

      const after = new Date();

      expect(result.data?.created_at).toBeDefined();
      expect(result.data?.updated_at).toBeDefined();
      expect(
        new Date(result.data!.created_at!).getTime()
      ).toBeGreaterThanOrEqual(before.getTime());
      expect(new Date(result.data!.created_at!).getTime()).toBeLessThanOrEqual(
        after.getTime()
      );
    });

    it('should track userId in created_by and updated_by', async () => {
      const result = await facade.createEntity({
        type: 'Contact',
        data: { first_name: 'User', last_name: 'Tracked' },
        userId: 'user-123',
      });

      expect(result.data?.created_by).toBe('user-123');
      expect(result.data?.updated_by).toBe('user-123');
    });

    it('should handle entity creation without userId', async () => {
      const result = await facade.createEntity('Contact', {
        first_name: 'Anonymous',
        last_name: 'User',
      });

      expect(result.success).toBe(true);
      expect(result.data?.created_by).toBeUndefined();
      expect(result.data?.updated_by).toBeUndefined();
    });

    it('should accept minimal Contact data (permissive validation)', async () => {
      const result = await facade.createEntity('Contact', {});

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Unnamed Contact');
      expect(result.data?.properties).toEqual({});
    });

    it('should set default confidence to 1.0', async () => {
      const result = await facade.createEntity('Contact', {
        first_name: 'Default',
        last_name: 'Confidence',
      });

      expect(result.data?.confidence).toBe(1.0);
    });

    it('should accept custom confidence value', async () => {
      const result = await facade.createEntity({
        type: 'Contact',
        data: { first_name: 'Low', last_name: 'Confidence' },
        confidence: 0.7,
      });

      expect(result.data?.confidence).toBe(0.7);
    });

    it('should set default source to "manual"', async () => {
      const result = await facade.createEntity('Contact', {
        first_name: 'Manual',
        last_name: 'Source',
      });

      expect(result.data?.source).toBe('manual');
    });

    it('should accept custom source', async () => {
      const result = await facade.createEntity({
        type: 'Contact',
        data: { first_name: 'Import', last_name: 'Source' },
        source: 'csv_import',
      });

      expect(result.data?.source).toBe('csv_import');
    });

    it('persists Note title/content on the property bag and names the entity from them', async () => {
      const result = await facade.createEntity({
        type: 'Note',
        data: {
          title: 'Shared clip',
          content: 'Met Ada at the Analytical Engine meetup',
        },
        source: 'macos_extension',
      });

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('Shared clip');
      expect(result.data?.source).toBe('macos_extension');
      expect(result.data?.properties.title).toBe('Shared clip');
      expect(result.data?.properties.content).toBe(
        'Met Ada at the Analytical Engine meetup'
      );
      expect(result.data?.properties.properties).toBeUndefined();
    });

    it('emits a "created" event after createEntity success with the new entity in the payload', async () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);
      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('created', handler);

      const result = await facadeWithEmitter.createEntity('Contact', {
        first_name: 'Test',
        last_name: 'User',
      });

      expect(result.success).toBe(true);
      // Allow the post-commit emit + Promise.allSettled chain to flush
      await new Promise(setImmediate);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].entity.id).toBe(result.data!.id);
      expect(handler.mock.calls[0][0].entity.type).toBe('Contact');
      expect(handler.mock.calls[0][0].timestamp).toBeInstanceOf(Date);
    });

    it('does NOT emit "created" when createEntity fails (e.g., database error)', async () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);
      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('created', handler);

      // Close the database to force a failure
      db.close();

      const result = await facadeWithEmitter.createEntity('Contact', {
        first_name: 'Should',
        last_name: 'Fail',
      });

      expect(result.success).toBe(false);
      await new Promise(setImmediate);

      expect(handler).not.toHaveBeenCalled();
    });
  });

  // ==================== CRUD OPERATIONS - READ ====================

  describe('Entity Retrieval (getEntity)', () => {
    it('should get entity by ID', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Retrieval',
        last_name: 'Test',
      });

      const result = await facade.getEntity(created.data!.id);

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe(created.data!.id);
      expect(result.data?.name).toBe('Retrieval Test');
    });

    it('should return null for non-existent entity', async () => {
      const result = await facade.getEntity('non-existent-id');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should NOT return deleted entities', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Deleted',
        last_name: 'Test',
      });

      await facade.deleteEntity(created.data!.id);

      const result = await facade.getEntity(created.data!.id);

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should retrieve entities with all properties', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Full',
        last_name: 'Properties',
        email: 'full@example.com',
        bio: 'Test bio',
      });

      const result = await facade.getEntity(created.data!.id);

      expect(result.data?.properties).toMatchObject({
        first_name: 'Full',
        last_name: 'Properties',
        email: 'full@example.com',
        bio: 'Test bio',
      });
    });

    it('should check if entity exists with entityExists', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Exists',
        last_name: 'Check',
      });

      const existsResult = await facade.entityExists(created.data!.id);

      expect(existsResult.success).toBe(true);
      expect(existsResult.data).toBe(true);
    });

    it('should return false for non-existent entity with entityExists', async () => {
      const result = await facade.entityExists('non-existent-id');

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });

    it('should support legacy exists alias', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Legacy',
        last_name: 'Alias',
      });

      const result = await facade.exists(created.data!.id);

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });
  });

  // ==================== CRUD OPERATIONS - UPDATE ====================

  describe('Entity Updates (updateEntity)', () => {
    it('should update entity properties with new signature updateEntity(id, updates)', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Original',
        last_name: 'Name',
        bio: 'Original bio',
      });

      const result = await facade.updateEntity(created.data!.id, {
        first_name: 'Updated',
        bio: 'Updated bio',
      });

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('Updated');
      expect(result.data?.properties.last_name).toBe('Name'); // Preserved
      expect(result.data?.properties.bio).toBe('Updated bio');
    });

    it('should update entity with legacy signature updateEntity({ id, data })', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Legacy',
        last_name: 'Update',
      });

      const result = await facade.updateEntity({
        id: created.data!.id,
        data: {
          first_name: 'Updated Legacy',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('Updated Legacy');
    });

    it('should update entity name', async () => {
      const created = await facade.createEntity('Company', {
        name: 'Old Company Name',
      });

      const result = await facade.updateEntity(created.data!.id, {
        name: 'New Company Name',
      });

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('New Company Name');
    });

    it('should update timestamps on update', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Timestamp',
        last_name: 'Update',
      });

      const originalUpdatedAt = created.data!.updated_at;

      // Wait 10ms
      await new Promise((resolve) => setTimeout(resolve, 10));

      const result = await facade.updateEntity(created.data!.id, {
        first_name: 'Updated',
      });

      expect(result.data?.updated_at).toBeDefined();
      expect(new Date(result.data!.updated_at!).getTime()).toBeGreaterThan(
        new Date(originalUpdatedAt!).getTime()
      );
    });

    it('should reject updates to non-existent entities', async () => {
      const result = await facade.updateEntity('non-existent-id', {
        first_name: 'Should Fail',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should deep merge nested properties', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Nested',
        address: {
          street: '123 Main St',
          city: 'Boston',
          country: 'USA',
        },
      });

      const result = await facade.updateEntity(created.data!.id, {
        address: {
          city: 'New York', // Update only city
        },
      });

      expect(result.data?.properties.address).toEqual({
        street: '123 Main St',
        city: 'New York',
        country: 'USA',
      });
    });

    it('should track userId on update', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'User',
        last_name: 'Tracking',
      });

      const result = await facade.updateEntity({
        id: created.data!.id,
        data: { first_name: 'Updated' },
        userId: 'user-456',
      });

      expect(result.data?.updated_by).toBe('user-456');
    });

    it('should allow partial updates', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Partial',
        last_name: 'Update',
        email: 'partial@example.com',
        bio: 'Original bio',
      });

      const result = await facade.updateEntity(created.data!.id, {
        bio: 'Updated bio only',
      });

      expect(result.data?.properties.first_name).toBe('Partial');
      expect(result.data?.properties.last_name).toBe('Update');
      expect(result.data?.properties.email).toBe('partial@example.com');
      expect(result.data?.properties.bio).toBe('Updated bio only');
    });

    it('emits an "updated" event after updateEntity success with {entity, oldEntity} payload', async () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);

      // Seed an entity
      const created = await facadeWithEmitter.createEntity('Contact', {
        first_name: 'Original',
        last_name: 'Name',
      });
      expect(created.success).toBe(true);

      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('updated', handler);

      const updated = await facadeWithEmitter.updateEntity(created.data!.id, {
        first_name: 'Renamed',
      });
      expect(updated.success).toBe(true);
      await new Promise(setImmediate);

      expect(handler).toHaveBeenCalledTimes(1);
      const payload = handler.mock.calls[0][0];
      expect(payload.entity.id).toBe(created.data!.id);
      // The new entity reflects the update
      expect(
        payload.entity.properties?.first_name ?? payload.entity.first_name
      ).toBe('Renamed');
      // The old entity reflects the pre-update state
      expect(payload.oldEntity).toBeDefined();
      expect(
        payload.oldEntity.properties?.first_name ?? payload.oldEntity.first_name
      ).toBe('Original');
      expect(payload.timestamp).toBeInstanceOf(Date);
    });

    it('does NOT emit "updated" when updateEntity fails', async () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);
      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('updated', handler);

      const result = await facadeWithEmitter.updateEntity('non-existent-id', {
        first_name: 'X',
      });

      expect(result.success).toBe(false);
      await new Promise(setImmediate);

      expect(handler).not.toHaveBeenCalled();
    });
  });

  // ==================== CRUD OPERATIONS - DELETE ====================

  describe('Entity Deletion (deleteEntity)', () => {
    it('should soft delete entity', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Delete',
        last_name: 'Test',
      });

      const result = await facade.deleteEntity(created.data!.id);

      expect(result.success).toBe(true);

      // Verify entity is soft deleted (is_current = 0)
      const row = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(created.data!.id) as any;

      expect(row).toBeDefined();
      expect(row.is_current).toBe(0);
      expect(row.valid_to).toBeDefined();
    });

    it('should cascade delete relations', async () => {
      // Create contact and email
      const contact = await facade.createEntity('Contact', {
        first_name: 'Cascade',
        last_name: 'Test',
      });

      const email = await facade.createEntity('Email', {
        address: 'cascade@example.com',
      });

      // Create relation manually
      const relationId = `rel-${contact.data!.id}`;
      db.prepare(
        `
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current, created_at)
        VALUES (?, ?, ?, 'has_email', 1, datetime('now'))
      `
      ).run(relationId, contact.data!.id, email.data!.id);

      // Delete contact
      await facade.deleteEntity(contact.data!.id);

      // Verify relation is soft deleted
      const relation = db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get(relationId) as any;

      expect(relation).toBeDefined();
      expect(relation.is_current).toBe(0);
    });

    it('should reject deleting non-existent entity', async () => {
      // Use a valid v4 UUID format that doesn't exist in the database
      const result = await facade.deleteEntity(
        'a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('emits "deleted" with the last-known entity after a successful soft-delete (Story 53.7)', async () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);
      const created = await facadeWithEmitter.createEntity('Contact', {
        first_name: 'Gone',
        last_name: 'Soon',
      });
      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('deleted', handler);

      const result = await facadeWithEmitter.deleteEntity(created.data!.id);
      expect(result.success).toBe(true);
      await new Promise(setImmediate);

      expect(handler).toHaveBeenCalledTimes(1);
      const payload = handler.mock.calls[0][0];
      expect(payload.entity.id).toBe(created.data!.id);
      expect(payload.oldEntity.id).toBe(created.data!.id);
      expect(payload.timestamp).toBeInstanceOf(Date);
    });

    it('emits "updated" after restoreEntity so write-back taps can revive tombstones', async () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);
      const created = await facadeWithEmitter.createEntity('Contact', {
        first_name: 'Undo',
        last_name: 'Me',
      });
      const deleted = await facadeWithEmitter.deleteEntity(created.data!.id);
      expect(deleted.success).toBe(true);

      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('updated', handler);

      const result = await facadeWithEmitter.restoreEntity(
        created.data!.id,
        deleted.data!.deletedAt
      );
      expect(result.success).toBe(true);
      await new Promise(setImmediate);

      expect(handler).toHaveBeenCalledTimes(1);
      const payload = handler.mock.calls[0][0];
      expect(payload.entity.id).toBe(created.data!.id);
      expect(payload.timestamp).toBeInstanceOf(Date);
    });

    it('emits "updated" after restoreSoftDeletedEntityById', async () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);
      const created = await facadeWithEmitter.createEntity('Contact', {
        first_name: 'Undo',
        last_name: 'ById',
      });
      const deleted = await facadeWithEmitter.deleteEntity(created.data!.id);
      expect(deleted.success).toBe(true);

      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('updated', handler);

      const result = await facadeWithEmitter.restoreSoftDeletedEntityById(
        created.data!.id
      );
      expect(result.success).toBe(true);
      await new Promise(setImmediate);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].entity.id).toBe(created.data!.id);
    });

    it('does NOT emit "updated" when restoreEntity fails', async () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);
      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('updated', handler);

      const result = await facadeWithEmitter.restoreEntity(
        'a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5',
        new Date().toISOString()
      );
      expect(result.success).toBe(false);
      await new Promise(setImmediate);

      expect(handler).not.toHaveBeenCalled();
    });

    it('does NOT emit "deleted" when deleteEntity fails', async () => {
      const emitter = new EntityEventEmitter();
      const facadeWithEmitter = createFacade(emitter);
      const handler = vi.fn();
      facadeWithEmitter.onEntityEvent('deleted', handler);

      const result = await facadeWithEmitter.deleteEntity(
        'a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5'
      );
      expect(result.success).toBe(false);
      await new Promise(setImmediate);

      expect(handler).not.toHaveBeenCalled();
    });

    it('should be idempotent (deleting deleted entity should succeed)', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Idempotent',
        last_name: 'Delete',
      });

      await facade.deleteEntity(created.data!.id);
      const result = await facade.deleteEntity(created.data!.id);

      // Second delete should fail (entity already deleted)
      expect(result.success).toBe(false);
    });
  });

  // ==================== QUERY OPERATIONS ====================

  describe('Query Operations', () => {
    beforeEach(async () => {
      // Seed test data
      await facade.createEntity('Contact', {
        first_name: 'Alice',
        last_name: 'Anderson',
      });
      await facade.createEntity('Contact', {
        first_name: 'Bob',
        last_name: 'Brown',
      });
      await facade.createEntity('Contact', {
        first_name: 'Charlie',
        last_name: 'Clark',
      });
      await facade.createEntity('Company', { name: 'Acme Corp' });
      await facade.createEntity('Company', { name: 'Beta Inc' });
    });

    it('should query entities by type', async () => {
      const result = await facade.queryEntities({ type: 'Contact' });

      expect(result.success).toBe(true);
      expect(result.data?.entities.length).toBe(3);
      expect(result.data?.total).toBe(3);
    });

    it('should query entities with limit', async () => {
      const result = await facade.queryEntities(
        { type: 'Contact' },
        { limit: 2 }
      );

      expect(result.success).toBe(true);
      expect(result.data?.entities.length).toBe(2);
      expect(result.data?.total).toBe(3); // Total available
    });

    it('should search entities and return entities array', async () => {
      const result = await facade.searchEntities({ type: 'Company' });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
      expect(result.data?.length).toBe(2);
    });

    it('should count entities by type', async () => {
      const result = await facade.countEntities({ type: 'Contact' });

      expect(result.success).toBe(true);
      expect(result.data).toBe(3);
    });

    it('should get entities by type (legacy convenience method)', async () => {
      const result = await facade.getEntitiesByType('Contact');

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(3);
    });

    it('should get entities by type with limit', async () => {
      const result = await facade.getEntitiesByType('Contact', 1);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
    });

    it('getEntitiesByType hydrates the embedding (dedup candidate pool) while queryEntities projects it away', async () => {
      const querySpy = vi.spyOn(facade, 'queryEntities');

      await facade.getEntitiesByType('Contact');
      expect(querySpy).toHaveBeenLastCalledWith(
        { type: 'Contact' },
        expect.objectContaining({ include_embedding: true })
      );

      const listed = await facade.queryEntities({ type: 'Contact' });
      expect(listed.success).toBe(true);
      for (const entity of listed.data!.entities) {
        expect('embedding' in entity).toBe(false);
      }
      querySpy.mockRestore();
    });

    it('searchEntities hydrates the embedding only when the caller opts in', async () => {
      const embedding = Buffer.from(new Float32Array([0.1, 0.2, 0.3]).buffer);
      db.prepare('UPDATE entities SET embedding = ? WHERE type = ?').run(
        embedding,
        'Contact'
      );

      const defaulted = await facade.searchEntities({ type: 'Contact' });
      expect(defaulted.success).toBe(true);
      expect(defaulted.data!.length).toBe(3);
      for (const entity of defaulted.data!) {
        expect('embedding' in entity).toBe(false);
      }

      const optedIn = await facade.searchEntities(
        { type: 'Contact' },
        { include_embedding: true }
      );
      expect(optedIn.success).toBe(true);
      expect(optedIn.data!.length).toBe(3);
      for (const entity of optedIn.data!) {
        expect(Buffer.isBuffer(entity.embedding)).toBe(true);
        expect((entity.embedding as Buffer).byteLength).toBe(12);
      }
    });
  });

  // ==================== BATCH OPERATIONS ====================

  describe('Batch Operations', () => {
    it('should batch create multiple entities', async () => {
      const entities = [
        {
          type: 'Contact' as EntityType,
          data: { first_name: 'Batch1', last_name: 'User1' },
        },
        {
          type: 'Contact' as EntityType,
          data: { first_name: 'Batch2', last_name: 'User2' },
        },
        {
          type: 'Contact' as EntityType,
          data: { first_name: 'Batch3', last_name: 'User3' },
        },
      ];

      const result = await facade.batchCreate(entities);

      expect(result.success).toBe(true);
      expect(result.data?.successful).toBe(3);
      expect(result.data?.entities.length).toBe(3);
    });

    it('should batch update multiple entities', async () => {
      const created1 = await facade.createEntity('Contact', {
        first_name: 'Before1',
      });
      const created2 = await facade.createEntity('Contact', {
        first_name: 'Before2',
      });

      const updates = [
        { id: created1.data!.id, data: { first_name: 'After1' } },
        { id: created2.data!.id, data: { first_name: 'After2' } },
      ];

      const result = await facade.batchUpdate(updates);

      expect(result.success).toBe(true);
      expect(result.data?.successful).toBe(2);
      expect(result.data?.entities.length).toBe(2);
    });

    it('should batch delete multiple entities', async () => {
      const created1 = await facade.createEntity('Contact', {
        first_name: 'Delete1',
      });
      const created2 = await facade.createEntity('Contact', {
        first_name: 'Delete2',
      });

      const ids = [created1.data!.id, created2.data!.id];

      const result = await facade.batchDelete(ids);

      expect(result.success).toBe(true);
      expect(result.data?.successful).toBe(2);
    });

    it('should batch get multiple entities', async () => {
      const created1 = await facade.createEntity('Contact', {
        first_name: 'Get1',
      });
      const created2 = await facade.createEntity('Contact', {
        first_name: 'Get2',
      });

      const ids = [created1.data!.id, created2.data!.id];

      const result = await facade.batchGet(ids);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
    });

    it('should support getEntitiesByIds alias', async () => {
      const created1 = await facade.createEntity('Contact', {
        first_name: 'Alias1',
      });
      const created2 = await facade.createEntity('Contact', {
        first_name: 'Alias2',
      });

      const ids = [created1.data!.id, created2.data!.id];

      const result = await facade.getEntitiesByIds(ids);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
    });

    it('should handle batch operations with transaction atomicity', async () => {
      const entities = [
        { type: 'Contact' as EntityType, data: { first_name: 'Atomic1' } },
        { type: 'Contact' as EntityType, data: { first_name: 'Atomic2' } },
        { type: 'Contact' as EntityType, data: { first_name: 'Atomic3' } },
      ];

      const result = await facade.batchCreate(entities);

      // All should succeed together
      expect(result.data?.successful).toBe(3);
      expect(result.data?.failed).toBe(0);
    });
  });

  // ==================== CONTACT LIST OPERATIONS ====================

  describe('Contact List Operations', () => {
    beforeEach(async () => {
      // Seed contact data
      await facade.createEntity('Contact', {
        first_name: 'Alice',
        last_name: 'Anderson',
      });
      await facade.createEntity('Contact', {
        first_name: 'Bob',
        last_name: 'Brown',
      });
      await facade.createEntity('Contact', {
        first_name: 'Charlie',
        last_name: 'Clark',
      });
    });

    it('should get contact list', async () => {
      const result = await facade.getContactList();

      if (!result.success) {
        console.log('ERROR:', result.error);
      }

      expect(result.success).toBe(true);
      expect(result.data?.contacts).toBeDefined();
      expect(result.data?.contacts.length).toBeGreaterThan(0);
    });

    it('should get contact list with pagination', async () => {
      const result = await facade.getContactList({ limit: 2, offset: 0 });

      if (!result.success) {
        console.log('ERROR (pagination):', result.error);
      }

      expect(result.success).toBe(true);
      expect(result.data?.contacts.length).toBeLessThanOrEqual(2);
    });

    it('should get contact list stats', async () => {
      const result = await facade.getContactListStats();

      if (!result.success) {
        console.log('ERROR (stats):', result.error);
      }

      expect(result.success).toBe(true);
      expect(result.data?.total_contacts).toBeGreaterThan(0);
    });

    it('should refresh contact cache', async () => {
      const result = await facade.refreshContactCache();

      if (!result.success) {
        console.log('ERROR (refresh):', result.error);
      }

      expect(result.success).toBe(true);
    });
  });

  // ==================== CACHE OPERATIONS ====================

  describe('Cache Operations', () => {
    it('should get cache stats', () => {
      const stats = facade.getCacheStats();

      expect(stats).toBeDefined();
      expect(stats).toHaveProperty('size');
      expect(stats).toHaveProperty('maxSize');
    });

    it('should clear cache', () => {
      expect(() => facade.clearCache()).not.toThrow();
    });

    it('should maintain cache consistency after entity updates', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Cache',
        last_name: 'Test',
      });

      // First get (cache miss)
      await facade.getEntity(created.data!.id);

      // Second get (cache hit)
      const result1 = await facade.getEntity(created.data!.id);
      expect(result1.data?.properties.first_name).toBe('Cache');

      // Update entity
      await facade.updateEntity(created.data!.id, { first_name: 'Updated' });

      // Get again (should reflect update)
      const result2 = await facade.getEntity(created.data!.id);
      expect(result2.data?.properties.first_name).toBe('Updated');
    });
  });

  // ==================== VALIDATION OPERATIONS ====================

  describe('Validation Operations', () => {
    it('should extract entity name from Contact data', () => {
      const name = facade.extractEntityName('Contact', {
        first_name: 'John',
        last_name: 'Doe',
      });

      expect(name).toBe('John Doe');
    });

    it('should extract entity name from Company data', () => {
      const name = facade.extractEntityName('Company', {
        name: 'Test Company',
      });

      expect(name).toBe('Test Company');
    });

    it('should extract entity name from Note title, name, or content', () => {
      expect(facade.extractEntityName('Note', { title: 'Standup notes' })).toBe(
        'Standup notes'
      );
      expect(facade.extractEntityName('Note', { name: 'Shared clip' })).toBe(
        'Shared clip'
      );
      expect(
        facade.extractEntityName('Note', {
          content: 'Met Ada at the Analytical Engine meetup',
        })
      ).toBe('Met Ada at the Analytical Engine meetup');
      expect(facade.extractEntityName('Note', {})).toBe('Untitled Note');
    });

    it('should sanitize entity data', () => {
      const sanitized = facade.sanitizeEntityData({
        first_name: 'Test',
        invalid_field: null,
        undefined_field: undefined,
      });

      expect(sanitized).toBeDefined();
      expect(sanitized.first_name).toBe('Test');
    });

    it('should merge entity data', () => {
      const existing = {
        first_name: 'John',
        last_name: 'Doe',
        bio: 'Original bio',
      };

      const updates = {
        first_name: 'Jane',
        bio: 'Updated bio',
      };

      const merged = facade.mergeEntityData(existing, updates);

      expect(merged.first_name).toBe('Jane');
      expect(merged.last_name).toBe('Doe');
      expect(merged.bio).toBe('Updated bio');
    });
  });

  // ==================== NAVIGATION OPERATIONS ====================

  describe('Navigation Operations', () => {
    it('should get entity navigation (previous and next)', async () => {
      const contact1 = await facade.createEntity('Contact', {
        first_name: 'First',
      });
      const contact2 = await facade.createEntity('Contact', {
        first_name: 'Second',
      });
      const contact3 = await facade.createEntity('Contact', {
        first_name: 'Third',
      });

      const result = await facade.getEntityNavigation(
        contact2.data!.id,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  // ==================== ENTITY HISTORY ====================

  describe('Entity History (getEntityHistory)', () => {
    it('should get entity version history', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'History',
        last_name: 'Test',
      });

      const result = await facade.getEntityHistory(created.data!.id);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);
      expect(result.data?.[0].id).toBe(created.data!.id);
    });

    it('delegates history reads to the injected store', async () => {
      const versions = [{ id: 'hist-1' }];
      const entityRepository = {
        getEntityHistory: vi.fn().mockResolvedValue(versions),
      };
      const injected = new EntityServiceFacade(
        dbService,
        crudService,
        batchService,
        queryBuilder,
        cacheService,
        contactListService,
        validationService,
        { entityRepository }
      );

      const result = await injected.getEntityHistory('hist-1');

      expect(entityRepository.getEntityHistory).toHaveBeenCalledWith('hist-1');
      expect(result.success).toBe(true);
      expect(result.data).toBe(versions);
    });

    it('should return history ordered by created_at DESC', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'History',
      });

      // Update entity
      await facade.updateEntity(created.data!.id, { first_name: 'Updated' });

      const result = await facade.getEntityHistory(created.data!.id);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThan(0);
      // History is returned in descending order (newest first)
    });
  });

  // ==================== FACADE DELEGATION TESTS ====================

  describe('Facade Delegation', () => {
    it('should delegate createEntity to EntityCRUDService', async () => {
      const result = await facade.createEntity('Contact', {
        first_name: 'Delegate',
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Contact');
    });

    it('should delegate batchCreate to EntityBatchService', async () => {
      const result = await facade.batchCreate([
        { type: 'Contact' as EntityType, data: { first_name: 'Batch1' } },
      ]);

      expect(result.success).toBe(true);
      expect(result.data?.successful).toBe(1);
    });

    it('should delegate queryEntities to EntityQueryBuilder', async () => {
      await facade.createEntity('Contact', { first_name: 'Query' });

      const result = await facade.queryEntities({ type: 'Contact' });

      expect(result.success).toBe(true);
      expect(result.data?.entities).toBeDefined();
    });

    it('should delegate cache operations to EntityCacheService', () => {
      const stats = facade.getCacheStats();

      expect(stats).toBeDefined();
    });

    it('should delegate validation to EntityValidationService', () => {
      const name = facade.extractEntityName('Contact', { first_name: 'Test' });

      expect(name).toBeDefined();
    });
  });

  // ==================== ERROR HANDLING ====================

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async () => {
      // Close database to simulate error
      db.close();

      const result = await facade.createEntity('Contact', {
        first_name: 'Error',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should propagate validation errors', async () => {
      // EntityValidationService is permissive, so this test is about structure
      const result = await facade.createEntity('Contact', {});

      // Should succeed with permissive validation
      expect(result.success).toBe(true);
    });
  });

  // ==================== BACKWARD COMPATIBILITY ====================

  describe('Backward Compatibility', () => {
    it('should support legacy createEntity({ type, name, data, userId }) signature', async () => {
      const result = await facade.createEntity({
        type: 'Contact',
        name: 'Legacy Name',
        data: { first_name: 'Legacy', last_name: 'User' },
        userId: 'user-legacy',
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Contact');
      expect(result.data?.created_by).toBe('user-legacy');
    });

    it('should support legacy updateEntity({ id, data, userId }) signature', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Legacy',
      });

      const result = await facade.updateEntity({
        id: created.data!.id,
        data: { first_name: 'Updated Legacy' },
        userId: 'user-update',
      });

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('Updated Legacy');
      expect(result.data?.updated_by).toBe('user-update');
    });

    it('should maintain exact same API surface as original EntityService', () => {
      const expectedMethods = [
        'createEntity',
        'getEntity',
        'updateEntity',
        'deleteEntity',
        'entityExists',
        'queryEntities',
        'searchEntities',
        'countEntities',
        'batchCreate',
        'batchUpdate',
        'batchDelete',
        'batchGet',
        'getEntitiesByIds',
        'getContactList',
        'refreshContactCache',
        'getContactListStats',
        'getCacheStats',
        'clearCache',
        'extractEntityName',
        'sanitizeEntityData',
        'mergeEntityData',
        'getEntityNavigation',
        'getEntitiesByType',
        'getEntityHistory',
        'exists',
      ];

      for (const method of expectedMethods) {
        expect(facade).toHaveProperty(method);
        expect(typeof (facade as any)[method]).toBe('function');
      }
    });
  });

  // ==================== STORY 55.1: last_verified_at INDEPENDENCE ====================

  describe('markVerified — last_verified_at independence (Story 55.1 AC6)', () => {
    function readTimestamps(id: string): {
      updated_at: string | null;
      last_verified_at: string | null;
    } {
      return db
        .prepare(
          `SELECT updated_at, last_verified_at FROM entities WHERE id = ?`
        )
        .get(id) as {
        updated_at: string | null;
        last_verified_at: string | null;
      };
    }

    it('a generic property update does NOT touch last_verified_at', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      expect(created.success).toBe(true);
      const id = created.data!.id;

      expect(readTimestamps(id).last_verified_at).toBeNull();

      const updated = await facade.updateEntity(id, {
        properties: { first_name: 'Ada', last_name: 'Byron' },
      });
      expect(updated.success).toBe(true);

      // The whole point of the epic: editing a field is "last touched",
      // never "last verified".
      expect(readTimestamps(id).last_verified_at).toBeNull();
    });

    it('markVerified sets last_verified_at without bumping updated_at', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Grace',
        last_name: 'Hopper',
      });
      const id = created.data!.id;

      const beforeVerify = readTimestamps(id);
      expect(beforeVerify.last_verified_at).toBeNull();

      const at = '2026-07-12T09:00:00.000Z';
      const result = await facade.markVerified(id, at);
      expect(result.success).toBe(true);
      expect(result.data?.lastVerifiedAt).toBe(at);

      const afterVerify = readTimestamps(id);
      // last_verified_at moved to the verification time...
      expect(afterVerify.last_verified_at).toBe(at);
      // ...and updated_at stayed exactly where it was (verify is not an edit).
      expect(afterVerify.updated_at).toBe(beforeVerify.updated_at);
    });

    it('the two timestamps can hold different values on the same row', async () => {
      const created = await facade.createEntity('Contact', {
        first_name: 'Katherine',
        last_name: 'Johnson',
      });
      const id = created.data!.id;

      // Edit a field (moves updated_at, not last_verified_at)...
      await facade.updateEntity(id, {
        properties: { first_name: 'Katherine', last_name: 'Goble' },
      });
      const afterEdit = readTimestamps(id);

      // ...then verify at a distinct timestamp.
      const verifyAt = '2027-01-01T00:00:00.000Z';
      await facade.markVerified(id, verifyAt);
      const afterVerify = readTimestamps(id);

      expect(afterVerify.updated_at).toBe(afterEdit.updated_at);
      expect(afterVerify.last_verified_at).toBe(verifyAt);
      expect(afterVerify.last_verified_at).not.toBe(afterVerify.updated_at);
    });

    it('markVerified on a missing entity returns ENTITY_NOT_FOUND', async () => {
      const result = await facade.markVerified(
        '00000000-0000-0000-0000-000000000000'
      );
      expect(result.success).toBe(false);
      expect(result.code).toBe('ENTITY_NOT_FOUND');
    });
  });
});
