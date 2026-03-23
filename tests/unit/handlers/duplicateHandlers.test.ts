/**
 * Duplicate IPC Handlers Unit Tests
 * Tests for duplicate detection and management IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerDuplicateHandlers } from '../../../src/electron/handlers/migrated/duplicateHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/services';

describe('Duplicate IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services
    mockServices = {
      kgDuplicateReviewService: {
        detectDuplicates: vi.fn(),
        getDuplicateGroups: vi.fn(),
        getGroupDetails: vi.fn(),
        getBatchQueue: vi.fn(),
        markAsReviewed: vi.fn(),
        dismissGroup: vi.fn(),
      },
      kgEntityService: {
        getEntity: vi.fn(),
      },
    } as any;

    // Register handlers
    registerDuplicateHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 11 duplicate handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(11);
    });

    it('should register duplicate:find-all handler', () => {
      expect(registeredHandlers.has('duplicate:find-all')).toBe(true);
      const handler = registeredHandlers.get('duplicate:find-all');
      expect(handler.rateLimit).toEqual({
        maxRequests: 20,
        windowMs: 60000,
      });
    });

    it('should register duplicate:find-for-entity handler', () => {
      expect(registeredHandlers.has('duplicate:find-for-entity')).toBe(true);
      const handler = registeredHandlers.get('duplicate:find-for-entity');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register duplicate:get-groups handler', () => {
      expect(registeredHandlers.has('duplicate:get-groups')).toBe(true);
      const handler = registeredHandlers.get('duplicate:get-groups');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register duplicate:get-group handler', () => {
      expect(registeredHandlers.has('duplicate:get-group')).toBe(true);
      const handler = registeredHandlers.get('duplicate:get-group');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register duplicate:create-batch handler', () => {
      expect(registeredHandlers.has('duplicate:create-batch')).toBe(true);
      const handler = registeredHandlers.get('duplicate:create-batch');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });

    it('should register duplicate:get-batch-queue handler', () => {
      expect(registeredHandlers.has('duplicate:get-batch-queue')).toBe(true);
      const handler = registeredHandlers.get('duplicate:get-batch-queue');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register duplicate:mark-reviewed handler', () => {
      expect(registeredHandlers.has('duplicate:mark-reviewed')).toBe(true);
      const handler = registeredHandlers.get('duplicate:mark-reviewed');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register duplicate:dismiss handler', () => {
      expect(registeredHandlers.has('duplicate:dismiss')).toBe(true);
      const handler = registeredHandlers.get('duplicate:dismiss');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });
  });

  describe('duplicate:find-all Handler', () => {
    it('should find all duplicates with default options', async () => {
      const mockResult = {
        success: true,
        data: {
          duplicate_groups: [
            { id: 'group-1', confidence_score: 0.95 },
            { id: 'group-2', confidence_score: 0.88 },
          ],
          total_groups: 2,
          total_entities_affected: 6,
          detection_time_ms: 150,
        },
      };

      mockServices.kgDuplicateReviewService!.detectDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:find-all');
      const result = await handler.handler({});

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgDuplicateReviewService!.detectDuplicates
      ).toHaveBeenCalledWith({
        entity_type: 'Contact',
        threshold: 0.85,
        detection_method: 'vector',
        create_groups: true,
      });
    });

    it('should find all duplicates with custom options', async () => {
      const mockResult = {
        success: true,
        data: {
          duplicate_groups: [],
          total_groups: 0,
          total_entities_affected: 0,
          detection_time_ms: 50,
        },
      };

      mockServices.kgDuplicateReviewService!.detectDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:find-all');
      const result = await handler.handler({
        entity_type: 'Company',
        options: {
          threshold: 0.9,
          detection_method: 'fuzzy',
          create_groups: false,
        },
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgDuplicateReviewService!.detectDuplicates
      ).toHaveBeenCalledWith({
        entity_type: 'Company',
        threshold: 0.9,
        detection_method: 'fuzzy',
        create_groups: false,
      });
    });

    it('should convert manual detection method to vector', async () => {
      const mockResult = {
        success: true,
        data: {
          duplicate_groups: [],
          total_groups: 0,
          total_entities_affected: 0,
          detection_time_ms: 30,
        },
      };

      mockServices.kgDuplicateReviewService!.detectDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:find-all');
      await handler.handler({
        options: {
          detection_method: 'manual',
        },
      });

      expect(
        mockServices.kgDuplicateReviewService!.detectDuplicates
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          detection_method: 'vector',
        })
      );
    });

    it('should return error when service not available', async () => {
      const servicesWithoutDuplicate = {} as Services;
      registerDuplicateHandlers(factory, servicesWithoutDuplicate);

      const handler = registeredHandlers.get('duplicate:find-all');
      const result = await handler.handler({});

      expect(result).toEqual({
        success: false,
        error: 'Duplicate review service not available',
      });
    });

    it('should handle service errors', async () => {
      mockServices.kgDuplicateReviewService!.detectDuplicates = vi
        .fn()
        .mockRejectedValue(new Error('Detection failed'));

      const handler = registeredHandlers.get('duplicate:find-all');
      const result = await handler.handler({});

      expect(result).toEqual({
        success: false,
        error: 'Detection failed',
      });
    });
  });

  describe('duplicate:find-for-entity Handler', () => {
    it('should find duplicates for a specific entity', async () => {
      const mockEntityResult = {
        success: true,
        data: { id: 'entity-123', type: 'Contact' },
      };

      const mockDetectResult = {
        success: true,
        data: {
          duplicate_groups: [{ id: 'group-1', confidence_score: 0.92 }],
          total_groups: 1,
          total_entities_affected: 3,
          detection_time_ms: 100,
        },
      };

      const mockDetailsResult = {
        success: true,
        data: {
          members: [{ entity_id: 'entity-123' }, { entity_id: 'entity-456' }],
        },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockEntityResult);
      mockServices.kgDuplicateReviewService!.detectDuplicates = vi
        .fn()
        .mockResolvedValue(mockDetectResult);
      mockServices.kgDuplicateReviewService!.getGroupDetails = vi
        .fn()
        .mockResolvedValue(mockDetailsResult);

      const handler = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handler.handler({ entity_id: 'entity-123' });

      expect(result.success).toBe(true);
      expect(result.data.duplicate_groups).toHaveLength(1);
    });

    it('should return error for non-existent entity', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const handler = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handler.handler({ entity_id: 'non-existent' });

      expect(result).toEqual({
        success: false,
        error: 'Entity not found: non-existent',
      });
    });

    it('should return error for unsupported entity type', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'entity-123', type: 'Note' },
      });

      const handler = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handler.handler({ entity_id: 'entity-123' });

      expect(result).toEqual({
        success: false,
        error: 'Entity type Note not supported for duplicate detection',
      });
    });
  });

  describe('duplicate:get-groups Handler', () => {
    it('should get duplicate groups with filters', async () => {
      const mockResult = {
        success: true,
        data: {
          groups: [
            { id: 'group-1', status: 'pending' },
            { id: 'group-2', status: 'pending' },
          ],
          total_count: 2,
          has_more: false,
        },
      };

      mockServices.kgDuplicateReviewService!.getDuplicateGroups = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-groups');
      const result = await handler.handler({
        filters: { status: 'pending' },
        pagination: { limit: 10, offset: 0 },
        include_members: true,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgDuplicateReviewService!.getDuplicateGroups
      ).toHaveBeenCalledWith(
        { status: 'pending' },
        { includeMembers: true, limit: 10, offset: 0 }
      );
    });

    it('should use default pagination values', async () => {
      const mockResult = {
        success: true,
        data: { groups: [], total_count: 0, has_more: false },
      };

      mockServices.kgDuplicateReviewService!.getDuplicateGroups = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-groups');
      await handler.handler({});

      expect(
        mockServices.kgDuplicateReviewService!.getDuplicateGroups
      ).toHaveBeenCalledWith(undefined, {
        includeMembers: true,
        limit: 50,
        offset: 0,
      });
    });
  });

  describe('duplicate:get-group Handler', () => {
    it('should get single group details', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'group-123',
          status: 'pending',
          members: [
            { entity_id: 'e1', confidence: 0.95 },
            { entity_id: 'e2', confidence: 0.92 },
          ],
        },
      };

      mockServices.kgDuplicateReviewService!.getGroupDetails = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-group');
      const result = await handler.handler({ group_id: 'group-123' });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgDuplicateReviewService!.getGroupDetails
      ).toHaveBeenCalledWith('group-123');
    });
  });

  describe('duplicate:create-batch Handler', () => {
    it('should return not supported error', async () => {
      const handler = registeredHandlers.get('duplicate:create-batch');
      const result = await handler.handler({
        group_ids: ['group-1', 'group-2'],
        batch_name: 'Test Batch',
      });

      expect(result).toEqual({
        success: false,
        error:
          'Creating batches from existing groups not supported - use duplicate detection to create batch sessions automatically',
      });
    });
  });

  describe('duplicate:get-batch-queue Handler', () => {
    it('should get batch queue sorted by confidence', async () => {
      const mockResult = {
        success: true,
        data: [
          { id: 'g1', confidence_score: 0.85, created_at: '2024-01-01' },
          { id: 'g2', confidence_score: 0.95, created_at: '2024-01-02' },
          { id: 'g3', confidence_score: 0.9, created_at: '2024-01-03' },
        ],
      };

      mockServices.kgDuplicateReviewService!.getBatchQueue = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-batch-queue');
      const result = await handler.handler({
        batch_id: 'batch-123',
        order_by: 'confidence',
        direction: 'desc',
      });

      expect(result.success).toBe(true);
      expect(result.data[0].confidence_score).toBe(0.95);
      expect(result.data[1].confidence_score).toBe(0.9);
      expect(result.data[2].confidence_score).toBe(0.85);
    });

    it('should get batch queue sorted by created_at ascending', async () => {
      const mockResult = {
        success: true,
        data: [
          { id: 'g1', confidence_score: 0.85, created_at: '2024-01-03' },
          { id: 'g2', confidence_score: 0.95, created_at: '2024-01-01' },
          { id: 'g3', confidence_score: 0.9, created_at: '2024-01-02' },
        ],
      };

      mockServices.kgDuplicateReviewService!.getBatchQueue = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-batch-queue');
      const result = await handler.handler({
        batch_id: 'batch-123',
        order_by: 'created_at',
        direction: 'asc',
      });

      expect(result.success).toBe(true);
      expect(result.data[0].created_at).toBe('2024-01-01');
    });
  });

  describe('duplicate:mark-reviewed Handler', () => {
    it('should mark group as reviewed with merge decision', async () => {
      const mockResult = {
        success: true,
        data: { id: 'group-123', status: 'reviewed', decision: 'merge' },
      };

      mockServices.kgDuplicateReviewService!.markAsReviewed = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:mark-reviewed');
      const result = await handler.handler(
        {
          group_id: 'group-123',
          decision: 'merge',
          notes: 'Confirmed duplicates',
        },
        null,
        { userId: 'user-123' }
      );

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgDuplicateReviewService!.markAsReviewed
      ).toHaveBeenCalledWith(
        'group-123',
        'merge',
        'user-123',
        'Confirmed duplicates'
      );
    });

    it('should use system as default user', async () => {
      const mockResult = { success: true, data: {} };

      mockServices.kgDuplicateReviewService!.markAsReviewed = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:mark-reviewed');
      await handler.handler(
        { group_id: 'group-123', decision: 'not_duplicate' },
        null,
        {}
      );

      expect(
        mockServices.kgDuplicateReviewService!.markAsReviewed
      ).toHaveBeenCalledWith('group-123', 'not_duplicate', 'system', undefined);
    });
  });

  describe('duplicate:dismiss Handler', () => {
    it('should dismiss duplicate group', async () => {
      const mockResult = {
        success: true,
        data: { id: 'group-123', status: 'dismissed' },
      };

      mockServices.kgDuplicateReviewService!.dismissGroup = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:dismiss');
      const result = await handler.handler(
        {
          group_id: 'group-123',
          reason: 'False positive',
        },
        null,
        { userId: 'user-123' }
      );

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgDuplicateReviewService!.dismissGroup
      ).toHaveBeenCalledWith('group-123', 'user-123', 'False positive');
    });

    it('should handle dismissal errors', async () => {
      mockServices.kgDuplicateReviewService!.dismissGroup = vi
        .fn()
        .mockRejectedValue(new Error('Dismissal failed'));

      const handler = registeredHandlers.get('duplicate:dismiss');
      const result = await handler.handler({ group_id: 'group-123' }, null, {
        userId: 'user-123',
      });

      expect(result).toEqual({
        success: false,
        error: 'Dismissal failed',
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have lower rate limits for expensive operations', () => {
      const findAllHandler = registeredHandlers.get('duplicate:find-all');
      expect(findAllHandler.rateLimit.maxRequests).toBe(20);

      const createBatchHandler = registeredHandlers.get(
        'duplicate:create-batch'
      );
      expect(createBatchHandler.rateLimit.maxRequests).toBe(10);
    });

    it('should have higher rate limits for read operations', () => {
      const getGroupsHandler = registeredHandlers.get('duplicate:get-groups');
      const getGroupHandler = registeredHandlers.get('duplicate:get-group');
      const getBatchQueueHandler = registeredHandlers.get(
        'duplicate:get-batch-queue'
      );

      expect(getGroupsHandler.rateLimit.maxRequests).toBe(200);
      expect(getGroupHandler.rateLimit.maxRequests).toBe(200);
      expect(getBatchQueueHandler.rateLimit.maxRequests).toBe(200);
    });

    it('should have moderate rate limits for review operations', () => {
      const markReviewedHandler = registeredHandlers.get(
        'duplicate:mark-reviewed'
      );
      const dismissHandler = registeredHandlers.get('duplicate:dismiss');

      expect(markReviewedHandler.rateLimit.maxRequests).toBe(100);
      expect(dismissHandler.rateLimit.maxRequests).toBe(100);
    });
  });
});
