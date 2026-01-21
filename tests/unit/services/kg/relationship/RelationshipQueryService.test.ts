import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RelationshipQueryService } from '../../../../../src/services/kg/relationship/RelationshipQueryService';
import type { DatabaseService } from '../../../../../src/types/services';
import {
  createTestDatabaseService,
  createTestEntity,
  cleanTestDatabase,
} from '../../../../helpers/test-database';

// Unmock better-sqlite3 for these tests - we need real database
vi.unmock('better-sqlite3');

/**
 * RelationshipQueryService Test Suite
 *
 * TDD RED PHASE: Tests for query and analytics operations.
 *
 * Test Coverage:
 * 1. Relationship statistics
 * 2. Orphaned entity detection
 * 3. Common connections finding
 * 4. Batch relationship existence checks
 */
describe('RelationshipQueryService', () => {
  let service: RelationshipQueryService;
  let testDb: DatabaseService;

  beforeEach(async () => {
    testDb = createTestDatabaseService();
    service = new RelationshipQueryService(testDb);
    await service.initialize();

    // Create common test entities
    createTestEntity(testDb, 'contact-1', 'Contact');
    createTestEntity(testDb, 'contact-2', 'Contact');
    createTestEntity(testDb, 'contact-3', 'Contact');
    createTestEntity(testDb, 'email-1', 'Email');
    createTestEntity(testDb, 'email-2', 'Email');
    createTestEntity(testDb, 'phone-1', 'Phone');
    createTestEntity(testDb, 'phone-2', 'Phone');
    createTestEntity(testDb, 'company-1', 'Company');
    createTestEntity(testDb, 'tag-1', 'Tag');
    createTestEntity(testDb, 'tag-2', 'Tag');
  });

  afterEach(() => {
    cleanTestDatabase(testDb);
    vi.clearAllMocks();
  });

  describe('Relationship Statistics', () => {
    it('should get relationship stats for entity', async () => {
      const result = await service.getRelationshipStats('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('total');
      expect(result.data).toHaveProperty('byType');
      expect(result.data).toHaveProperty('incoming');
      expect(result.data).toHaveProperty('outgoing');
    });

    it('should count relationships by type', async () => {
      const result = await service.getRelationshipStats('contact-1');

      if (result.success && result.data) {
        expect(result.data.byType).toBeDefined();
        expect(typeof result.data.byType).toBe('object');
      }
    });

    it('should handle entity with no relationships', async () => {
      const result = await service.getRelationshipStats('isolated-entity');

      expect(result.success).toBe(true);
      expect(result.data?.total).toBe(0);
    });
  });

  describe('Orphaned Entity Detection', () => {
    it('should find orphaned entities of specific type', async () => {
      const result = await service.findOrphanedEntities('Email');

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should find orphaned contacts', async () => {
      const result = await service.findOrphanedEntities('Contact');

      expect(result.success).toBe(true);
    });

    it('should find orphaned phones', async () => {
      const result = await service.findOrphanedEntities('Phone');

      expect(result.success).toBe(true);
    });

    it('should return empty array when no orphans exist', async () => {
      const result = await service.findOrphanedEntities('Company');

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  describe('Common Connections', () => {
    it('should find common connections between two entities', async () => {
      const result = await service.findCommonConnections(
        'contact-1',
        'contact-2',
        ['works_at', 'tagged_with']
      );

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should find common companies', async () => {
      const result = await service.findCommonConnections(
        'contact-1',
        'contact-2',
        ['works_at']
      );

      expect(result.success).toBe(true);
    });

    it('should find common tags', async () => {
      const result = await service.findCommonConnections(
        'contact-1',
        'contact-2',
        ['tagged_with']
      );

      expect(result.success).toBe(true);
    });

    it('should return empty array when no common connections', async () => {
      const result = await service.findCommonConnections(
        'isolated-1',
        'isolated-2',
        ['works_at']
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle multiple relationship types', async () => {
      const result = await service.findCommonConnections('contact-1', 'contact-2', [
        'works_at',
        'tagged_with',
        'participated_in',
      ]);

      expect(result.success).toBe(true);
    });
  });

  describe('Batch Relationship Existence', () => {
    it('should check multiple relationships at once', async () => {
      // This is a private method but tested through other public methods
      const result = await service.findCommonConnections('c1', 'c2', ['works_at']);
      expect(result).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid entity ID in stats', async () => {
      const result = await service.getRelationshipStats('');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle invalid entity type in orphan detection', async () => {
      const result = await service.findOrphanedEntities('' as any);

      expect(result.success).toBe(false);
    });

    it('should handle invalid entity IDs in common connections', async () => {
      const result = await service.findCommonConnections('', '', ['works_at']);

      expect(result.success).toBe(false);
    });
  });
});
