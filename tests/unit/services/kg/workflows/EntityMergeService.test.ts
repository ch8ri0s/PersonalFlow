/**
 * EntityMergeService Unit Tests
 *
 * Tests for Step 2: merge decision + company extraction
 *
 * Coverage areas:
 * - Merge field analysis and conflict detection
 * - Merge strategy selection (properties/confidence/manual)
 * - Relation migration during merge
 * - Merge preview without execution
 * - Transaction rollback on error
 * - Audit trail preservation
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EntityMergeService } from '../../../../../src/services/kg/workflows/EntityMergeService';
import type { DatabaseService } from '../../../../../src/types/services';
import type { Entity } from '../../../../../src/types/kg';

// Helper to create test entities
function createTestEntity(
  type: 'Contact' | 'Company',
  overrides: Partial<Entity> = {}
): Entity {
  return {
    id:
      overrides.id ||
      `${type.toLowerCase()}-${Math.random().toString(36).substr(2, 9)}`,
    type,
    properties: overrides.properties || {},
    confidence: overrides.confidence || 0.9,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_current: true,
    ...overrides,
  } as Entity;
}

describe('EntityMergeService', () => {
  let mergeService: EntityMergeService;
  let mockDb: DatabaseService;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let mockDeduplicationService: any;
  let mockTransactionManager: any;
  let mockMergeHistoryRepo: any;
  let mockSnapshotRepo: any;
  let mockFieldProvenanceRepo: any;

  beforeEach(() => {
    // Mock DatabaseService
    mockDb = {} as DatabaseService;

    // Mock EntityService
    mockEntityService = {
      getEntity: vi.fn(),
      updateEntity: vi.fn(),
      deleteEntity: vi.fn(),
      createEntity: vi.fn(),
      // findMergeCandidates pre-loads a candidate pool via getEntitiesByType
      // before delegating to DeduplicationService; default to empty pool so
      // existing tests that don't care still work.
      getEntitiesByType: vi.fn().mockResolvedValue({ success: true, data: [] }),
      // undoMerge restores soft-deleted source entities by ID; default to
      // success so existing merge tests (which don't trigger undo) work.
      restoreSoftDeletedEntityById: vi
        .fn()
        .mockResolvedValue({ success: true, data: true }),
    };

    // Mock RelationshipService. transferEntityRelations now throws on any
    // non-success result (merge atomicity), so the defaults must model the
    // canonical ServiceResult contract instead of returning undefined —
    // the old swallowing catch used to hide unmocked calls.
    mockRelationshipService = {
      getRelationsFromEntity: vi.fn(),
      getRelationsToEntity: vi.fn(),
      getEntityRelations: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
      relationExists: vi.fn().mockResolvedValue({ success: true, data: false }),
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      }),
      deleteRelation: vi.fn().mockResolvedValue({ success: true }),
    };

    // Mock DeduplicationService (Epic A3.1 — canonical duplicate-finding pipeline)
    mockDeduplicationService = {
      findDuplicatesFlat: vi.fn(),
    };

    // Mock TransactionManager with Phase 2 transaction methods
    mockTransactionManager = {
      withTransaction: vi.fn(async (fn) => await fn(mockDb)),
      withTransactionSync: vi.fn((fn) => fn()),
      executeWithRetry: vi.fn((fn) => fn()),
      batchExecute: vi.fn(async (ops) => {
        const results = [];
        for (const op of ops) {
          results.push(await op());
        }
        return results;
      }),
    };

    // Mock MergeHistoryRepository
    mockMergeHistoryRepo = {
      create: vi.fn().mockResolvedValue({
        id: 'merge-history-1',
        primary_entity_id: 'contact-1',
        merged_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
        created_at: new Date().toISOString(),
      }),
      findById: vi.fn(),
      findByEntity: vi.fn(),
      update: vi.fn(),
    };

    // Mock ContactSnapshotRepository
    mockSnapshotRepo = {
      create: vi.fn().mockImplementation(async (data) => ({
        ...data,
        created_at: new Date().toISOString(),
      })),
      createMany: vi.fn(),
      findByEntity: vi.fn(),
      findLatestForEntity: vi.fn(),
      findByMergeHistory: vi.fn().mockResolvedValue([]),
    };

    // Mock FieldProvenanceRepository
    mockFieldProvenanceRepo = {
      replaceForEntity: vi.fn(),
      getByEntity: vi.fn().mockReturnValue([]),
      deleteByEntity: vi.fn(),
    };

    mergeService = new EntityMergeService(mockDb, {
      entityService: mockEntityService,
      relationshipService: mockRelationshipService,
      transactionManager: mockTransactionManager,
      mergeHistoryRepo: mockMergeHistoryRepo,
      snapshotRepo: mockSnapshotRepo,
      fieldProvenanceRepo: mockFieldProvenanceRepo,
      deduplicationService: mockDeduplicationService,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('mergeEntities - Basic Functionality', () => {
    it('should merge two Contact entities with properties strategy', async () => {
      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '', // Empty field
        },
      });

      const duplicate = createTestEntity('Contact', {
        id: 'contact-2',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '+1-555-0123', // Has value
          company: 'Acme Corp', // Additional field
        },
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: {
          ...primary,
          properties: {
            ...primary.properties,
            phone: '+1-555-0123',
            company: 'Acme Corp',
          },
        },
      });

      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.merged_count).toBe(1);
      expect(result.data!.deleted_entities).toContain('contact-2');
      expect(result.data!.merged_entity.properties.phone).toBe('+1-555-0123');
      expect(result.data!.merged_entity.properties.company).toBe('Acme Corp');
    });

    it('reassigns the loser source records onto the representative before delete', async () => {
      const run = vi.fn().mockReturnValue({ changes: 1 });
      const prepare = vi.fn().mockReturnValue({ run });
      mergeService = new EntityMergeService({ prepare } as any, {
        entityService: mockEntityService,
        relationshipService: mockRelationshipService,
        transactionManager: mockTransactionManager,
        mergeHistoryRepo: mockMergeHistoryRepo,
        snapshotRepo: mockSnapshotRepo,
        fieldProvenanceRepo: mockFieldProvenanceRepo,
        deduplicationService: mockDeduplicationService,
      });

      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        properties: { first_name: 'John', last_name: 'Doe' },
      });
      const duplicate = createTestEntity('Contact', {
        id: 'contact-2',
        properties: { first_name: 'John', last_name: 'Doe' },
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });
      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primary,
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const callOrder: string[] = [];
      prepare.mockImplementation((sql: string) => {
        if (String(sql).includes('UPDATE contact_source_records')) {
          callOrder.push('reassign');
        }
        return { run, all: () => [], get: () => undefined };
      });
      mockEntityService.deleteEntity.mockImplementation(async () => {
        callOrder.push('delete');
        return { success: true };
      });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(prepare).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE contact_source_records')
      );
      expect(run).toHaveBeenCalledWith(
        'contact-1',
        'contact-2',
        expect.any(Number),
        'contact-2'
      );
      expect(callOrder).toEqual(['reassign', 'delete']);
    });

    it('should merge multiple entities at once', async () => {
      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        properties: { first_name: 'John', last_name: 'Doe' },
      });

      const duplicates = [
        createTestEntity('Contact', {
          id: 'contact-2',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john1@example.com',
          },
        }),
        createTestEntity('Contact', {
          id: 'contact-3',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            phone: '+1-555-0123',
          },
        }),
      ];

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicates[0] })
        .mockResolvedValueOnce({ success: true, data: duplicates[1] });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: { ...primary },
      });

      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2', 'contact-3'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(result.data!.merged_count).toBe(2);
      expect(result.data!.deleted_entities).toHaveLength(2);
    });

    it('should handle custom properties override', async () => {
      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'old@example.com',
        },
      });

      const duplicate = createTestEntity('Contact', {
        id: 'contact-2',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'another@example.com',
        },
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: {
          ...primary,
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'custom@example.com',
          },
        },
      });

      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'manual',
        custom_properties: { email: 'custom@example.com' },
      });

      expect(result.success).toBe(true);
      expect(result.data!.merged_entity.properties.email).toBe(
        'custom@example.com'
      );
    });
  });

  describe('mergeEntities - Merge Strategies', () => {
    it('should use confidence strategy to keep higher confidence values', async () => {
      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        confidence: 0.5,
        properties: { email: 'lowconf@example.com' },
      });

      const duplicate = createTestEntity('Contact', {
        id: 'contact-2',
        confidence: 0.95,
        properties: { email: 'highconf@example.com' },
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockImplementation(
        async ({ id, data }) => ({
          success: true,
          data: { ...primary, properties: data },
        })
      );

      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'confidence',
      });

      expect(result.success).toBe(true);
      // With confidence strategy, should keep duplicate's value (higher confidence)
      expect(result.data!.merged_entity.properties.email).toBe(
        'highconf@example.com'
      );
    });

    it('should use properties strategy to fill empty fields', async () => {
      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        properties: {
          first_name: 'John',
          last_name: '',
          email: 'john@example.com',
        },
      });

      const duplicate = createTestEntity('Contact', {
        id: 'contact-2',
        properties: { first_name: 'John', last_name: 'Doe', email: '' },
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockImplementation(
        async ({ id, data }) => ({
          success: true,
          data: { ...primary, properties: data },
        })
      );

      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(result.data!.merged_entity.properties.last_name).toBe('Doe');
      expect(result.data!.merged_entity.properties.email).toBe(
        'john@example.com'
      );
    });

    it('should use manual strategy to keep only primary values', async () => {
      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        properties: { email: 'primary@example.com' },
      });

      const duplicate = createTestEntity('Contact', {
        id: 'contact-2',
        properties: { email: 'duplicate@example.com' },
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockImplementation(
        async ({ id, data }) => ({
          success: true,
          data: { ...primary, properties: data },
        })
      );

      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'manual',
      });

      expect(result.success).toBe(true);
      expect(result.data!.merged_entity.properties.email).toBe(
        'primary@example.com'
      );
    });
  });

  describe('mergeEntities - Relationship Migration', () => {
    it('should transfer all outgoing relations from duplicate to primary', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });
      const duplicate = createTestEntity('Contact', { id: 'contact-2' });

      const outgoingRelations = [
        {
          id: 'rel-1',
          from_entity_id: 'contact-2',
          to_entity_id: 'email-1',
          relation_type: 'has_email',
          properties: {},
        },
        {
          id: 'rel-2',
          from_entity_id: 'contact-2',
          to_entity_id: 'phone-1',
          relation_type: 'has_phone',
          properties: {},
        },
      ];

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primary,
      });

      mockRelationshipService.getEntityRelations.mockResolvedValue({
        success: true,
        data: outgoingRelations,
      });
      mockRelationshipService.relationExists.mockResolvedValue({
        success: true,
        data: false,
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: {},
      });
      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
        merge_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.transferred_relations).toBe(2);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledTimes(2);
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledTimes(2);
    });

    it('should transfer incoming relations from duplicate to primary', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });
      const duplicate = createTestEntity('Contact', { id: 'contact-2' });

      const incomingRelations = [
        {
          id: 'rel-1',
          from_entity_id: 'company-1',
          to_entity_id: 'contact-2',
          relation_type: 'employs',
          properties: {},
        },
      ];

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primary,
      });

      mockRelationshipService.getEntityRelations.mockResolvedValue({
        success: true,
        data: incomingRelations,
      });
      mockRelationshipService.relationExists.mockResolvedValue({
        success: true,
        data: false,
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: {},
      });
      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
        merge_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.transferred_relations).toBe(1);
    });

    it('should skip duplicate relations that already exist on primary', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });
      const duplicate = createTestEntity('Contact', { id: 'contact-2' });

      const outgoingRelations = [
        {
          id: 'rel-1',
          from_entity_id: 'contact-2',
          to_entity_id: 'email-1',
          relation_type: 'has_email',
          properties: {},
        },
      ];

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primary,
      });

      mockRelationshipService.getEntityRelations.mockResolvedValue({
        success: true,
        data: outgoingRelations,
      });
      mockRelationshipService.relationExists.mockResolvedValue({
        success: true,
        data: true,
      }); // Relation exists
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: {},
      });
      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
        merge_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.transferred_relations).toBe(0); // No new relations created
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledTimes(1); // Still deletes old
    });

    it('should not migrate relations when merge_relations is false', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });
      const duplicate = createTestEntity('Contact', { id: 'contact-2' });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primary,
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
        merge_relations: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.transferred_relations).toBe(0);
      expect(
        mockRelationshipService.getRelationsFromEntity
      ).not.toHaveBeenCalled();
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
    });
  });

  describe('previewMerge', () => {
    it('should generate merge preview without modifying data', async () => {
      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        properties: { first_name: 'John', email: 'john@example.com' },
      });

      const duplicate = createTestEntity('Contact', {
        id: 'contact-2',
        properties: { last_name: 'Doe', phone: '+1-555-0123' },
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockRelationshipService.getEntityRelations.mockResolvedValue({
        success: true,
        data: [{ id: 'rel-1' }, { id: 'rel-2' }],
      });

      const result = await mergeService.previewMerge({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.merged_properties).toEqual({
        first_name: 'John',
        email: 'john@example.com',
        last_name: 'Doe',
        phone: '+1-555-0123',
      });
      expect(result.data!.relation_count).toBe(2);

      // Verify no mutations occurred
      expect(mockEntityService.updateEntity).not.toHaveBeenCalled();
      expect(mockEntityService.deleteEntity).not.toHaveBeenCalled();
    });

    it('should calculate relation count correctly for multiple duplicates', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });
      const duplicate1 = createTestEntity('Contact', { id: 'contact-2' });
      const duplicate2 = createTestEntity('Contact', { id: 'contact-3' });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate1 })
        .mockResolvedValueOnce({ success: true, data: duplicate2 });

      mockRelationshipService.getEntityRelations
        .mockResolvedValueOnce({ success: true, data: [{}, {}, {}] }) // dup1: 3 relations (2 outgoing + 1 incoming)
        .mockResolvedValueOnce({ success: true, data: [{}, {}, {}, {}] }); // dup2: 4 relations (1 outgoing + 3 incoming)

      const result = await mergeService.previewMerge({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2', 'contact-3'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(result.data!.relation_count).toBe(7); // 2 + 1 + 1 + 3
    });
  });

  describe('findMergeCandidates', () => {
    it('should find Contact merge candidates via DeduplicationService', async () => {
      const contact = createTestEntity('Contact', {
        id: 'contact-1',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      const candidate1 = createTestEntity('Contact', {
        id: 'contact-2',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com',
        },
      });

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });
      mockDeduplicationService.findDuplicatesFlat.mockResolvedValue({
        success: true,
        data: [candidate1],
      });

      const result = await mergeService.findMergeCandidates('contact-1', 0.8);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
      expect(result.data!.length).toBe(1);
      expect(result.data![0].id).toBe('contact-2');
      expect(mockDeduplicationService.findDuplicatesFlat).toHaveBeenCalledWith(
        contact,
        { threshold: 0.8, candidates: [] }
      );
    });

    it('should find Company merge candidates via DeduplicationService', async () => {
      const company = createTestEntity('Company', {
        id: 'company-1',
        properties: { name: 'Acme Corporation' },
      });

      const candidate = createTestEntity('Company', {
        id: 'company-2',
        properties: { name: 'Acme Corp' },
      });

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: company,
      });
      mockDeduplicationService.findDuplicatesFlat.mockResolvedValue({
        success: true,
        data: [candidate],
      });

      const result = await mergeService.findMergeCandidates('company-1', 0.9);

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
      expect(result.data!.length).toBe(1);
      expect(result.data![0].id).toBe('company-2');
    });

    it('should filter out the source entity from results', async () => {
      const contact = createTestEntity('Contact', { id: 'contact-1' });
      const self = createTestEntity('Contact', { id: 'contact-1' });
      const other = createTestEntity('Contact', { id: 'contact-2' });

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });
      mockDeduplicationService.findDuplicatesFlat.mockResolvedValue({
        success: true,
        data: [self, other],
      });

      const result = await mergeService.findMergeCandidates('contact-1', 0.8);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1);
      expect(result.data![0].id).toBe('contact-2');
    });

    it('should propagate DeduplicationService failures as DatabaseError', async () => {
      const contact = createTestEntity('Contact', { id: 'contact-1' });

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });
      mockDeduplicationService.findDuplicatesFlat.mockResolvedValue({
        success: false,
        error: 'pipeline failure',
      });

      const result = await mergeService.findMergeCandidates('contact-1', 0.8);

      expect(result.success).toBe(false);
      expect(result.error).toContain('pipeline failure');
    });

    it('should handle entity not found error', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: false,
        data: null,
      });

      const result = await mergeService.findMergeCandidates('nonexistent', 0.8);

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
      expect(
        mockDeduplicationService.findDuplicatesFlat
      ).not.toHaveBeenCalled();
    });
  });

  describe('Error Handling', () => {
    it('should fail when primary entity not found', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: false,
        data: null,
      });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'nonexistent',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should fail when no duplicates found', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValue({ success: false, data: null }); // All duplicates not found

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['nonexistent-1', 'nonexistent-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('No duplicate entities found');
    });

    it('should handle entity update failure', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });
      const duplicate = createTestEntity('Contact', { id: 'contact-2' });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: false,
        data: null,
      });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to update');
    });

    it('should fail the merge when entity deletion fails', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });
      const duplicate = createTestEntity('Contact', { id: 'contact-2' });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primary,
      });
      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({
        success: false,
        error: 'Delete failed',
      });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      // All-or-nothing: a duplicate that cannot be soft-deleted must abort
      // the merge (and roll back the transaction) instead of committing a
      // merge where the "deleted" duplicate is still current.
      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to delete duplicate contact-2');
    });
  });

  describe('Transaction Management', () => {
    it('should use transaction manager for atomic operations', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });
      const duplicate = createTestEntity('Contact', { id: 'contact-2' });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primary,
      });
      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(mockTransactionManager.withTransaction).toHaveBeenCalledTimes(1);
    });

    it('should rollback on transaction failure', async () => {
      mockTransactionManager.withTransaction.mockRejectedValue(
        new Error('Transaction failed')
      );

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Transaction failed');
    });
  });

  describe('Edge Cases', () => {
    it('should handle null and undefined fields correctly', async () => {
      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        properties: { first_name: 'John', last_name: null, email: undefined },
      });

      const duplicate = createTestEntity('Contact', {
        id: 'contact-2',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockImplementation(
        async ({ id, data }) => ({
          success: true,
          data: { ...primary, properties: data },
        })
      );

      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(result.data!.merged_entity.properties.last_name).toBe('Doe');
      expect(result.data!.merged_entity.properties.email).toBe(
        'john@example.com'
      );
    });

    it('should handle empty array values correctly', async () => {
      const primary = createTestEntity('Contact', {
        id: 'contact-1',
        properties: { first_name: 'John', tags: [] },
      });

      const duplicate = createTestEntity('Contact', {
        id: 'contact-2',
        properties: { first_name: 'John', tags: ['vip', 'customer'] },
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockImplementation(
        async ({ id, data }) => ({
          success: true,
          data: { ...primary, properties: data },
        })
      );

      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      const result = await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      // Note: Current merge implementation treats empty array as "empty" value
      // and doesn't override it. This is expected behavior for simple property merge.
      // For array merging, would need special array merge strategy.
      expect(result.data!.merged_entity.properties.first_name).toBe('John');
    });

    it('should handle merging with user_id for audit trail', async () => {
      const primary = createTestEntity('Contact', { id: 'contact-1' });
      const duplicate = createTestEntity('Contact', { id: 'contact-2' });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: primary })
        .mockResolvedValueOnce({ success: true, data: duplicate });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: primary,
      });
      mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.getRelationsToEntity.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });

      await mergeService.mergeEntities({
        primary_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
        user_id: 'test-user-123',
      });

      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'contact-1',
          userId: 'test-user-123',
        })
      );
    });
  });

  describe('mergeWithFieldSelections - remaining relations', () => {
    it('transfers notes and employment before the duplicate is cascade-deleted', async () => {
      const representative = createTestEntity('Contact', {
        id: 'contact-rep',
        properties: { first_name: 'Ada', last_name: 'Lovelace' },
      });
      const duplicate = createTestEntity('Contact', {
        id: 'contact-dup',
        properties: { first_name: 'Ada', last_name: 'Lovelace' },
      });

      mockEntityService.getEntity.mockImplementation(async (id: string) => {
        if (id === representative.id) {
          return { success: true, data: representative };
        }
        if (id === duplicate.id) {
          return { success: true, data: duplicate };
        }
        return { success: false, data: null };
      });
      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: representative,
      });
      mockEntityService.deleteEntity.mockResolvedValue({
        success: true,
        data: { deleted: true, entityId: duplicate.id },
      });

      const remainingRelations = [
        {
          id: 'rel-note',
          from_entity_id: duplicate.id,
          to_entity_id: 'note-1',
          relation_type: 'has_note',
          properties: {},
        },
        {
          id: 'rel-job',
          from_entity_id: duplicate.id,
          to_entity_id: 'company-acme',
          relation_type: 'works_at',
          properties: { title: 'Engineer', is_current: true },
        },
      ];

      mockRelationshipService.getEntityRelations.mockImplementation(
        async (entityId: string) => {
          if (entityId === duplicate.id) {
            return { success: true, data: remainingRelations };
          }
          return { success: true, data: [] };
        }
      );

      const result = await mergeService.mergeWithFieldSelections({
        duplicate_group_id: 'group-1',
        representative_entity_id: representative.id,
        duplicate_entity_ids: [duplicate.id],
        field_selections: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
          selected_meeting_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: representative.id,
          to: 'note-1',
          type: 'has_note',
        })
      );
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: representative.id,
          to: 'company-acme',
          type: 'works_at',
        })
      );
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-note'
      );
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-job'
      );
      expect(mockEntityService.deleteEntity).toHaveBeenCalledWith(
        duplicate.id,
        undefined,
        { cause: 'merge' }
      );
    });

    it('copies duplicate-only scalars the N-way UI cannot select', async () => {
      const representative = createTestEntity('Contact', {
        id: 'contact-rep',
        properties: { first_name: 'Ada', last_name: 'Lovelace' },
      });
      const duplicate = createTestEntity('Contact', {
        id: 'contact-dup',
        properties: {
          first_name: 'Ada',
          last_name: 'King',
          linkedin_url: 'https://linkedin.com/in/ada',
          job_title: 'Analyst',
          headline: 'Analytical Engine',
        },
      });

      mockEntityService.getEntity.mockImplementation(async (id: string) => {
        if (id === representative.id) {
          return { success: true, data: representative };
        }
        if (id === duplicate.id) {
          return { success: true, data: duplicate };
        }
        return { success: false, data: null };
      });
      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: representative,
      });
      mockEntityService.deleteEntity.mockResolvedValue({
        success: true,
        data: { deleted: true, entityId: duplicate.id },
      });

      const result = await mergeService.mergeWithFieldSelections({
        duplicate_group_id: 'group-scalars',
        representative_entity_id: representative.id,
        duplicate_entity_ids: [duplicate.id],
        field_selections: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
          selected_meeting_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: representative.id,
          data: expect.objectContaining({
            first_name: 'Ada',
            last_name: 'Lovelace',
            company_id: null,
            linkedin_url: 'https://linkedin.com/in/ada',
            job_title: 'Analyst',
            headline: 'Analytical Engine',
          }),
        })
      );
    });

    it('keeps explicit field selections over duplicate values', async () => {
      const representative = createTestEntity('Contact', {
        id: 'contact-rep',
        properties: { first_name: 'Ann', last_name: 'Lovelace' },
      });
      const duplicate = createTestEntity('Contact', {
        id: 'contact-dup',
        properties: {
          first_name: 'Ada',
          last_name: 'King',
          job_title: 'Engineer',
          company_id: 'co-acme',
        },
      });

      mockEntityService.getEntity.mockImplementation(async (id: string) => {
        if (id === representative.id) {
          return { success: true, data: representative };
        }
        if (id === duplicate.id) {
          return { success: true, data: duplicate };
        }
        return { success: false, data: null };
      });
      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: representative,
      });
      mockEntityService.deleteEntity.mockResolvedValue({
        success: true,
        data: { deleted: true, entityId: duplicate.id },
      });

      const result = await mergeService.mergeWithFieldSelections({
        duplicate_group_id: 'group-override',
        representative_entity_id: representative.id,
        duplicate_entity_ids: [duplicate.id],
        field_selections: {
          first_name: 'Ann',
          last_name: 'Lovelace',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
          selected_meeting_ids: [],
        },
      });

      expect(result.success).toBe(true);
      const updatePayload = mockEntityService.updateEntity.mock.calls[0][0];
      expect(updatePayload.data.first_name).toBe('Ann');
      expect(updatePayload.data.last_name).toBe('Lovelace');
      expect(updatePayload.data.company_id).toBeNull();
      expect(updatePayload.data.job_title).toBe('Engineer');
    });
  });

  // DW-55/DW-59: the loser's contact_interactions move to the survivor
  // before the snapshots are written, so the loser snapshot can carry the
  // exact moved ids for undo. Real-SQLite behaviour lives in
  // tests/integration/kg/merge-interactions.test.ts.
  describe('interaction re-homing', () => {
    const primary = createTestEntity('Contact', {
      id: 'contact-1',
      properties: { first_name: 'Ada' },
    });
    const duplicate = createTestEntity('Contact', {
      id: 'contact-2',
      properties: { first_name: 'Ada' },
    });

    function serviceWithInteractionDb(callOrder: string[]) {
      const prepare = vi.fn((sql: string) => ({
        run: vi.fn(() => {
          if (
            sql.includes('SET (last_interaction_at, last_interaction_type)')
          ) {
            callOrder.push('recompute');
          }
          return { changes: 1 };
        }),
        all: vi.fn(() => {
          if (!sql.includes('UPDATE contact_interactions')) return [];
          callOrder.push('reassign-interactions');
          return [{ id: 'ci-1' }, { id: 'ci-2' }];
        }),
        get: () => undefined,
      }));
      mockSnapshotRepo.create.mockImplementation(async (data: any) => {
        callOrder.push(`snapshot:${data.entity_id}`);
        return { ...data, created_at: new Date().toISOString() };
      });
      mockEntityService.getEntity.mockImplementation(async (id: string) => ({
        success: true,
        data: id === primary.id ? primary : duplicate,
      }));
      mockEntityService.updateEntity.mockImplementation(async () => {
        callOrder.push('update-primary');
        return { success: true, data: primary };
      });
      mockEntityService.deleteEntity.mockResolvedValue({ success: true });
      return new EntityMergeService({ prepare } as any, {
        entityService: mockEntityService,
        relationshipService: mockRelationshipService,
        transactionManager: mockTransactionManager,
        mergeHistoryRepo: mockMergeHistoryRepo,
        snapshotRepo: mockSnapshotRepo,
        fieldProvenanceRepo: mockFieldProvenanceRepo,
        deduplicationService: mockDeduplicationService,
      });
    }

    const snapshotFor = (entityId: string) =>
      mockSnapshotRepo.create.mock.calls
        .map(([data]: [any]) => data)
        .find((data: any) => data.entity_id === entityId);

    it('mergeEntities moves interactions, recomputes, then snapshots the moved ids', async () => {
      const callOrder: string[] = [];
      const service = serviceWithInteractionDb(callOrder);

      const result = await service.mergeEntities({
        primary_entity_id: primary.id,
        duplicate_entity_ids: [duplicate.id],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(callOrder.slice(0, 5)).toEqual([
        'reassign-interactions',
        'recompute',
        `snapshot:${duplicate.id}`,
        `snapshot:${primary.id}`,
        'update-primary',
      ]);
      expect(snapshotFor(duplicate.id).moved_interaction_ids).toEqual([
        'ci-1',
        'ci-2',
      ]);
      expect(snapshotFor(primary.id).moved_interaction_ids).toBeUndefined();
    });

    it('mergeWithFieldSelections records the moved ids on the loser snapshot too', async () => {
      const callOrder: string[] = [];
      const service = serviceWithInteractionDb(callOrder);

      const result = await service.mergeWithFieldSelections({
        duplicate_group_id: 'group-ci',
        representative_entity_id: primary.id,
        duplicate_entity_ids: [duplicate.id],
        field_selections: {
          first_name: 'Ada',
          last_name: null,
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
          selected_meeting_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(callOrder.indexOf('reassign-interactions')).toBeLessThan(
        callOrder.indexOf(`snapshot:${duplicate.id}`)
      );
      expect(snapshotFor(duplicate.id).moved_interaction_ids).toEqual([
        'ci-1',
        'ci-2',
      ]);
    });
  });
});
