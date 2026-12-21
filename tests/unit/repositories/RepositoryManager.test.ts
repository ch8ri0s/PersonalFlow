/**
 * RepositoryManager Unit Tests
 * Tests for the centralized repository access manager covering:
 * - Initialization and lifecycle
 * - Repository retrieval
 * - Performance metrics aggregation
 * - Error handling
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { RepositoryManager } from '../../../src/repositories/RepositoryManager';
import type { DatabaseService } from '../../../src/types/services';

describe('RepositoryManager', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let manager: RepositoryManager;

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
        embedding BLOB,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_is_current ON entities(is_current);
    `);

    // Create relations table
    db.exec(`
      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT '',
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );

      CREATE INDEX idx_relations_from_entity ON relations(from_entity_id);
      CREATE INDEX idx_relations_to_entity ON relations(to_entity_id);
    `);

    // Create database service wrapper
    let isConnected = true;
    dbService = {
      db,
      isConnected: () => isConnected,
      initialize: async () => {
        isConnected = true;
      },
      shutdown: async () => {
        isConnected = false;
      },
      withTransaction: <T>(callback: () => T): T => {
        const transaction = db.transaction(() => callback());
        return transaction();
      },
    } as DatabaseService;

    // Create repository manager instance
    manager = new RepositoryManager(dbService);
  });

  afterEach(async () => {
    try {
      await manager.shutdown();
      db.close();
    } catch (error) {
      // Database might already be closed
    }
  });

  describe('Initialization', () => {
    it('should not be initialized by default', () => {
      expect(manager.isInitialized()).toBe(false);
    });

    it('should initialize successfully', async () => {
      await manager.initialize();

      expect(manager.isInitialized()).toBe(true);
    });

    it('should only initialize once', async () => {
      await manager.initialize();
      await manager.initialize(); // Second call should be no-op

      expect(manager.isInitialized()).toBe(true);
    });

    it('should initialize database if not connected', async () => {
      // Create a new manager with a disconnected database
      const disconnectedDbService = {
        ...dbService,
        isConnected: () => false,
        initialize: vi.fn().mockImplementation(async () => {}),
      } as unknown as DatabaseService;

      const newManager = new RepositoryManager(disconnectedDbService);
      await newManager.initialize();

      expect(disconnectedDbService.initialize).toHaveBeenCalled();
      expect(newManager.isInitialized()).toBe(true);
    });
  });

  describe('Repository Retrieval', () => {
    beforeEach(async () => {
      await manager.initialize();
    });

    it('should get entity repository', () => {
      const entityRepo = manager.getEntityRepository();

      expect(entityRepo).toBeDefined();
      expect(entityRepo.create).toBeDefined();
      expect(entityRepo.findById).toBeDefined();
    });

    it('should get relation repository', () => {
      const relationRepo = manager.getRelationRepository();

      expect(relationRepo).toBeDefined();
      expect(relationRepo.create).toBeDefined();
      expect(relationRepo.findById).toBeDefined();
    });

    it('should get the agent scope repository, one instance per manager', () => {
      const scopeRepo = manager.getAgentScopeRepository();

      expect(typeof scopeRepo.isRelationInScope).toBe('function');
      expect(manager.getAgentScopeRepository()).toBe(scopeRepo);
    });

    it('should get the agent activity repository, one instance per manager (Story 71.6)', () => {
      const activityRepo = manager.getAgentActivityRepository();

      expect(typeof activityRepo.listAgentCalls).toBe('function');
      expect(manager.getAgentActivityRepository()).toBe(activityRepo);
    });

    it('should return null for vector repository when not configured', () => {
      const vectorRepo = manager.getVectorRepository();

      expect(vectorRepo).toBeNull();
    });

    it('should throw error when getting entity repository before initialization', () => {
      const uninitializedManager = new RepositoryManager(dbService);

      expect(() => uninitializedManager.getEntityRepository()).toThrow(
        'RepositoryManager not initialized'
      );
    });

    it('should throw error when getting relation repository before initialization', () => {
      const uninitializedManager = new RepositoryManager(dbService);

      expect(() => uninitializedManager.getRelationRepository()).toThrow(
        'RepositoryManager not initialized'
      );
    });

    it('should throw error when getting vector repository before initialization', () => {
      const uninitializedManager = new RepositoryManager(dbService);

      expect(() => uninitializedManager.getVectorRepository()).toThrow(
        'RepositoryManager not initialized'
      );
    });
  });

  describe('Repository Usage', () => {
    beforeEach(async () => {
      await manager.initialize();
    });

    it('should create entities through entity repository', async () => {
      const entityRepo = manager.getEntityRepository();

      const entity = await entityRepo.create({
        type: 'Contact',
        name: 'Test Contact',
        properties: { email: 'test@example.com' },
      });

      expect(entity.id).toBeDefined();
      expect(entity.name).toBe('Test Contact');
    });

    it('should create relations through relation repository', async () => {
      const entityRepo = manager.getEntityRepository();
      const relationRepo = manager.getRelationRepository();

      const contact = await entityRepo.create({
        type: 'Contact',
        name: 'John Doe',
        properties: {},
      });

      const email = await entityRepo.create({
        type: 'Email',
        name: 'john@example.com',
        properties: {},
      });

      const relation = await relationRepo.create({
        from_entity_id: contact.id,
        to_entity_id: email.id,
        relation_type: 'has_email',
      });

      expect(relation.id).toBeDefined();
      expect(relation.from_entity_id).toBe(contact.id);
      expect(relation.to_entity_id).toBe(email.id);
    });

    it('should return consistent repository instances', () => {
      const entityRepo1 = manager.getEntityRepository();
      const entityRepo2 = manager.getEntityRepository();

      expect(entityRepo1).toBe(entityRepo2);
    });

    it('should lazy-construct handler repositories as singletons', () => {
      const first = manager.getObservationRepository();
      const second = manager.getObservationRepository();
      expect(first).toBe(second);
      expect(manager.getContactSourceRecordRepository()).toBe(
        manager.getContactSourceRecordRepository()
      );
      expect(manager.getFieldPinRepository()).toBe(
        manager.getFieldPinRepository()
      );
      expect(manager.getGapRollupRepository()).toBe(
        manager.getGapRollupRepository()
      );
      expect(manager.getCrmSummaryRepository()).toBe(
        manager.getCrmSummaryRepository()
      );
      expect(manager.getContactPhoneRepository()).toBe(
        manager.getContactPhoneRepository()
      );
      expect(manager.getContactEmailRepository()).toBe(
        manager.getContactEmailRepository()
      );
      expect(manager.getRelationshipScoreRepository()).toBe(
        manager.getRelationshipScoreRepository()
      );
      expect(manager.getDuplicateGroupRepository()).toBe(
        manager.getDuplicateGroupRepository()
      );
      expect(manager.getChatMessageRepository()).toBe(
        manager.getChatMessageRepository()
      );
      expect(manager.getSyncConflictRepository()).toBe(
        manager.getSyncConflictRepository()
      );
      expect(manager.getSyncStatusRepository()).toBe(
        manager.getSyncStatusRepository()
      );
    });

    it('should throw when getting handler repositories before initialization', () => {
      const uninitializedManager = new RepositoryManager(dbService);

      expect(() => uninitializedManager.getObservationRepository()).toThrow(
        'RepositoryManager not initialized'
      );
    });
  });

  describe('Performance Metrics', () => {
    beforeEach(async () => {
      await manager.initialize();
    });

    it('should get all performance metrics', async () => {
      const entityRepo = manager.getEntityRepository();

      // Perform some operations to generate metrics
      await entityRepo.create({
        type: 'Contact',
        name: 'Test',
        properties: {},
      });

      const metrics = manager.getAllPerformanceMetrics();

      expect(metrics).toBeDefined();
      expect(metrics.entity).toBeDefined();
      expect(metrics.relation).toBeDefined();
    });

    it('should reset all performance metrics', async () => {
      const entityRepo = manager.getEntityRepository();

      // Perform some operations
      await entityRepo.create({
        type: 'Contact',
        name: 'Test',
        properties: {},
      });

      // Reset metrics
      manager.resetAllPerformanceMetrics();

      const metrics = manager.getAllPerformanceMetrics();
      expect(metrics).toBeDefined();
    });

    it('should handle metrics when repositories are not initialized', () => {
      const uninitializedManager = new RepositoryManager(dbService);

      // This should not throw
      const metrics = uninitializedManager.getAllPerformanceMetrics();
      expect(metrics).toEqual({});
    });
  });

  describe('Shutdown', () => {
    it('should shutdown successfully', async () => {
      await manager.initialize();
      expect(manager.isInitialized()).toBe(true);

      await manager.shutdown();
      expect(manager.isInitialized()).toBe(false);
    });

    it('should allow re-initialization after shutdown', async () => {
      await manager.initialize();
      await manager.shutdown();
      await manager.initialize();

      expect(manager.isInitialized()).toBe(true);
    });

    it('should throw error when accessing repositories after shutdown', async () => {
      await manager.initialize();
      await manager.shutdown();

      expect(() => manager.getEntityRepository()).toThrow(
        'RepositoryManager not initialized'
      );
    });
  });

  describe('Error Handling', () => {
    it('should propagate database initialization errors', async () => {
      const errorDbService = {
        ...dbService,
        isConnected: () => false,
        initialize: vi
          .fn()
          .mockRejectedValue(new Error('Database connection failed')),
      } as unknown as DatabaseService;

      const errorManager = new RepositoryManager(errorDbService);

      await expect(errorManager.initialize()).rejects.toThrow(
        'Database connection failed'
      );
      expect(errorManager.isInitialized()).toBe(false);
    });
  });
});
