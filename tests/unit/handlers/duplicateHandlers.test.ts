/**
 * Duplicate IPC Handlers Unit Tests
 *
 * Comprehensive tests for duplicate detection, review, and merge operations.
 * Tests all 8 IPC channels in duplicateHandlers.ts
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerDuplicateHandlers } from '../../../src/electron/handlers/migrated/duplicateHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import { createDuplicatePair, createFuzzyMatchPair } from '../../helpers/entity-factory';
import type { Entity } from '../../../src/types/kg/entity.types';

// Mock electron minimal API
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp'),
    isReady: vi.fn().mockReturnValue(true),
  },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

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
    it('should register duplicate:find-all handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'duplicate:find-all',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 20,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register duplicate:find-for-entity handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'duplicate:find-for-entity',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register duplicate:get-groups handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'duplicate:get-groups',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 200,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register duplicate:get-group handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'duplicate:get-group',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 200,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register duplicate:create-batch handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'duplicate:create-batch',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 10,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register duplicate:get-batch-queue handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'duplicate:get-batch-queue',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 200,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register duplicate:mark-reviewed handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'duplicate:mark-reviewed',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register duplicate:dismiss handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'duplicate:dismiss',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });
  });

  describe('duplicate:find-all', () => {
    it('should detect all duplicates with default entity_type (Contact)', async () => {
      const mockResult = {
        success: true,
        data: {
          duplicate_groups: [
            {
              id: 'group-1',
              entity_type: 'Contact',
              confidence_score: 0.92,
              detection_method: 'vector',
              status: 'pending',
              priority: 1,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
          total_groups: 1,
          total_entities_affected: 2,
          detection_time_ms: 150,
        },
      };

      mockServices.kgDuplicateReviewService!.detectDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('duplicate:find-all');
      const result = await handlerConfig.handler({
        entity_type: 'Contact',
      });

      expect(result.success).toBe(true);
      expect(result.data.duplicate_groups).toHaveLength(1);
      expect(result.data.total_groups).toBe(1);
      expect(result.data.total_entities_affected).toBe(2);
      expect(mockServices.kgDuplicateReviewService!.detectDuplicates).toHaveBeenCalledWith({
        entity_type: 'Contact',
        threshold: 0.85,
        detection_method: 'vector',
        create_groups: true,
      });
    });

    it('should detect duplicates with custom options', async () => {
      const mockResult = {
        success: true,
        data: {
          duplicate_groups: [],
          total_groups: 0,
          total_entities_affected: 0,
          detection_time_ms: 100,
        },
      };

      mockServices.kgDuplicateReviewService!.detectDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('duplicate:find-all');
      const result = await handlerConfig.handler({
        entity_type: 'Company',
        options: {
          threshold: 0.9,
          detection_method: 'fuzzy',
          create_groups: false,
        },
      });

      expect(result.success).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.detectDuplicates).toHaveBeenCalledWith({
        entity_type: 'Company',
        threshold: 0.9,
        detection_method: 'fuzzy',
        create_groups: false,
      });
    });

    it('should filter out manual detection method and use vector instead', async () => {
      const mockResult = {
        success: true,
        data: {
          duplicate_groups: [],
          total_groups: 0,
          total_entities_affected: 0,
          detection_time_ms: 100,
        },
      };

      mockServices.kgDuplicateReviewService!.detectDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('duplicate:find-all');
      await handlerConfig.handler({
        entity_type: 'Contact',
        options: {
          detection_method: 'manual',
        },
      });

      expect(mockServices.kgDuplicateReviewService!.detectDuplicates).toHaveBeenCalledWith({
        entity_type: 'Contact',
        threshold: 0.85,
        detection_method: 'vector', // Should be converted from 'manual'
        create_groups: true,
      });
    });

    it('should handle service not initialized error', async () => {
      mockServices.kgDuplicateReviewService = undefined;

      const handlerConfig = registeredHandlers.get('duplicate:find-all');
      const result = await handlerConfig.handler({
        entity_type: 'Contact',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Duplicate review service not available');
    });

    it('should handle detection errors gracefully', async () => {
      mockServices.kgDuplicateReviewService!.detectDuplicates = vi
        .fn()
        .mockRejectedValue(new Error('Database connection failed'));

      const handlerConfig = registeredHandlers.get('duplicate:find-all');
      const result = await handlerConfig.handler({
        entity_type: 'Contact',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed');
    });
  });

  describe('duplicate:find-for-entity', () => {
    it('should find duplicates for a specific Contact entity', async () => {
      const [entity1, entity2] = createDuplicatePair();
      const mockEntity = {
        id: 'contact-1',
        type: 'Contact',
        ...entity1,
      } as Entity;

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockEntity,
      });

      mockServices.kgDuplicateReviewService!.detectDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: {
          duplicate_groups: [
            {
              id: 'group-1',
              entity_type: 'Contact',
              confidence_score: 0.88,
              detection_method: 'vector',
              status: 'pending',
              priority: 1,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
          total_groups: 1,
          total_entities_affected: 2,
          detection_time_ms: 120,
        },
      });

      mockServices.kgDuplicateReviewService!.getGroupDetails = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'group-1',
          entity_type: 'Contact',
          confidence_score: 0.88,
          status: 'pending',
          members: [
            { entity_id: 'contact-1', is_representative: true },
            { entity_id: 'contact-2', is_representative: false },
          ],
        },
      });

      const handlerConfig = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handlerConfig.handler({
        entity_id: 'contact-1',
      });

      expect(result.success).toBe(true);
      expect(result.data.duplicate_groups).toHaveLength(1);
      expect(mockServices.kgEntityService!.getEntity).toHaveBeenCalledWith('contact-1');
    });

    it('should find duplicates for a Company entity', async () => {
      const mockCompany = {
        id: 'company-1',
        type: 'Company',
        properties: {
          name: 'Acme Corp',
          domain: 'acme.com',
        },
      } as Entity;

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      mockServices.kgDuplicateReviewService!.detectDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: {
          duplicate_groups: [],
          total_groups: 0,
          total_entities_affected: 0,
          detection_time_ms: 100,
        },
      });

      const handlerConfig = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handlerConfig.handler({
        entity_id: 'company-1',
        options: {
          threshold: 0.9,
        },
      });

      expect(result.success).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.detectDuplicates).toHaveBeenCalledWith({
        entity_type: 'Company',
        threshold: 0.9,
        detection_method: 'vector',
        create_groups: false,
      });
    });

    it('should handle entity not found error', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const handlerConfig = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handlerConfig.handler({
        entity_id: 'nonexistent-id',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Entity not found');
    });

    it('should reject unsupported entity types', async () => {
      const mockEntity = {
        id: 'email-1',
        type: 'Email',
        properties: { address: 'test@example.com' },
      } as unknown as Entity;

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockEntity,
      });

      const handlerConfig = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handlerConfig.handler({
        entity_id: 'email-1',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not supported for duplicate detection');
    });

    it('should filter groups to only include target entity', async () => {
      const mockEntity = {
        id: 'contact-target',
        type: 'Contact',
        properties: { first_name: 'John', last_name: 'Doe' },
      } as Entity;

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockEntity,
      });

      // Detect returns 2 groups, but only 1 contains the target entity
      mockServices.kgDuplicateReviewService!.detectDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: {
          duplicate_groups: [
            { id: 'group-1', entity_type: 'Contact', confidence_score: 0.9, status: 'pending', priority: 1, detection_method: 'vector', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
            { id: 'group-2', entity_type: 'Contact', confidence_score: 0.85, status: 'pending', priority: 2, detection_method: 'vector', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
          ],
          total_groups: 2,
          total_entities_affected: 4,
          detection_time_ms: 150,
        },
      });

      // Group 1 contains target, group 2 doesn't
      mockServices.kgDuplicateReviewService!.getGroupDetails = vi
        .fn()
        .mockImplementation((groupId: string) => {
          if (groupId === 'group-1') {
            return Promise.resolve({
              success: true,
              data: {
                id: 'group-1',
                members: [
                  { entity_id: 'contact-target', is_representative: true },
                  { entity_id: 'contact-other', is_representative: false },
                ],
              },
            });
          } else {
            return Promise.resolve({
              success: true,
              data: {
                id: 'group-2',
                members: [
                  { entity_id: 'contact-a', is_representative: true },
                  { entity_id: 'contact-b', is_representative: false },
                ],
              },
            });
          }
        });

      const handlerConfig = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handlerConfig.handler({
        entity_id: 'contact-target',
      });

      expect(result.success).toBe(true);
      expect(result.data.duplicate_groups).toHaveLength(1);
      expect(result.data.duplicate_groups[0].id).toBe('group-1');
    });
  });

  describe('duplicate:get-groups', () => {
    it('should get all duplicate groups without filters', async () => {
      const mockGroups = [
        {
          id: 'group-1',
          entity_type: 'Contact',
          confidence_score: 0.92,
          detection_method: 'vector',
          status: 'pending',
          priority: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'group-2',
          entity_type: 'Contact',
          confidence_score: 0.88,
          detection_method: 'fuzzy',
          status: 'pending',
          priority: 2,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockServices.kgDuplicateReviewService!.getDuplicateGroups = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockGroups,
        });

      const handlerConfig = registeredHandlers.get('duplicate:get-groups');
      const result = await handlerConfig.handler({
        filters: {},
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(mockServices.kgDuplicateReviewService!.getDuplicateGroups).toHaveBeenCalledWith({});
    });

    it('should filter by status', async () => {
      mockServices.kgDuplicateReviewService!.getDuplicateGroups = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handlerConfig = registeredHandlers.get('duplicate:get-groups');
      await handlerConfig.handler({
        filters: {
          status: 'reviewed',
        },
      });

      expect(mockServices.kgDuplicateReviewService!.getDuplicateGroups).toHaveBeenCalledWith({
        status: 'reviewed',
      });
    });

    it('should filter by entity type and confidence range', async () => {
      mockServices.kgDuplicateReviewService!.getDuplicateGroups = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handlerConfig = registeredHandlers.get('duplicate:get-groups');
      await handlerConfig.handler({
        filters: {
          entity_type: 'Company',
          confidence_min: 0.8,
          confidence_max: 0.95,
        },
      });

      expect(mockServices.kgDuplicateReviewService!.getDuplicateGroups).toHaveBeenCalledWith({
        entity_type: 'Company',
        confidence_min: 0.8,
        confidence_max: 0.95,
      });
    });

    it('should filter by batch_id', async () => {
      mockServices.kgDuplicateReviewService!.getDuplicateGroups = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handlerConfig = registeredHandlers.get('duplicate:get-groups');
      await handlerConfig.handler({
        filters: {
          batch_id: 'batch-123',
        },
      });

      expect(mockServices.kgDuplicateReviewService!.getDuplicateGroups).toHaveBeenCalledWith({
        batch_id: 'batch-123',
      });
    });

    it('should handle service errors', async () => {
      mockServices.kgDuplicateReviewService!.getDuplicateGroups = vi
        .fn()
        .mockRejectedValue(new Error('Query failed'));

      const handlerConfig = registeredHandlers.get('duplicate:get-groups');
      const result = await handlerConfig.handler({
        filters: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Query failed');
    });
  });

  describe('duplicate:get-group', () => {
    it('should get group details with members', async () => {
      const [entity1, entity2] = createDuplicatePair();
      const mockGroupDetails = {
        id: 'group-1',
        entity_type: 'Contact',
        confidence_score: 0.92,
        detection_method: 'vector',
        status: 'pending',
        priority: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        members: [
          {
            id: 'member-1',
            duplicate_group_id: 'group-1',
            entity_id: 'contact-1',
            is_representative: true,
            field_scores: { first_name: 1.0, last_name: 0.9 },
            created_at: new Date().toISOString(),
            entity: entity1,
          },
          {
            id: 'member-2',
            duplicate_group_id: 'group-1',
            entity_id: 'contact-2',
            is_representative: false,
            field_scores: { first_name: 1.0, last_name: 0.85 },
            created_at: new Date().toISOString(),
            entity: entity2,
          },
        ],
      };

      mockServices.kgDuplicateReviewService!.getGroupDetails = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockGroupDetails,
        });

      const handlerConfig = registeredHandlers.get('duplicate:get-group');
      const result = await handlerConfig.handler({
        group_id: 'group-1',
      });

      expect(result.success).toBe(true);
      expect(result.data.members).toHaveLength(2);
      expect(result.data.members[0].is_representative).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.getGroupDetails).toHaveBeenCalledWith(
        'group-1'
      );
    });

    it('should handle group not found', async () => {
      mockServices.kgDuplicateReviewService!.getGroupDetails = vi.fn().mockResolvedValue({
        success: false,
        error: 'Group not found',
      });

      const handlerConfig = registeredHandlers.get('duplicate:get-group');
      const result = await handlerConfig.handler({
        group_id: 'nonexistent-group',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Group not found');
    });
  });

  describe('duplicate:create-batch', () => {
    it('should return not supported error', async () => {
      const handlerConfig = registeredHandlers.get('duplicate:create-batch');
      const result = await handlerConfig.handler({
        group_ids: ['group-1', 'group-2'],
        batch_name: 'Test Batch',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not supported');
    });
  });

  describe('duplicate:get-batch-queue', () => {
    it('should get batch queue sorted by confidence descending', async () => {
      const mockGroups = [
        {
          id: 'group-1',
          entity_type: 'Contact',
          confidence_score: 0.85,
          status: 'pending',
          priority: 1,
          detection_method: 'vector',
          created_at: new Date('2024-01-01').toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'group-2',
          entity_type: 'Contact',
          confidence_score: 0.95,
          status: 'pending',
          priority: 2,
          detection_method: 'vector',
          created_at: new Date('2024-01-02').toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockServices.kgDuplicateReviewService!.getBatchQueue = vi.fn().mockResolvedValue({
        success: true,
        data: mockGroups,
      });

      const handlerConfig = registeredHandlers.get('duplicate:get-batch-queue');
      const result = await handlerConfig.handler({
        batch_id: 'batch-123',
        order_by: 'confidence',
        direction: 'desc',
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      // Should be sorted by confidence desc
      expect(result.data[0].confidence_score).toBeGreaterThan(result.data[1].confidence_score);
      expect(result.data[0].id).toBe('group-2');
      expect(result.data[1].id).toBe('group-1');
    });

    it('should sort by confidence ascending', async () => {
      const mockGroups = [
        {
          id: 'group-1',
          entity_type: 'Contact',
          confidence_score: 0.95,
          status: 'pending',
          priority: 1,
          detection_method: 'vector',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'group-2',
          entity_type: 'Contact',
          confidence_score: 0.85,
          status: 'pending',
          priority: 2,
          detection_method: 'vector',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockServices.kgDuplicateReviewService!.getBatchQueue = vi.fn().mockResolvedValue({
        success: true,
        data: mockGroups,
      });

      const handlerConfig = registeredHandlers.get('duplicate:get-batch-queue');
      const result = await handlerConfig.handler({
        batch_id: 'batch-123',
        order_by: 'confidence',
        direction: 'asc',
      });

      expect(result.success).toBe(true);
      expect(result.data[0].confidence_score).toBeLessThan(result.data[1].confidence_score);
    });

    it('should sort by created_at descending', async () => {
      const mockGroups = [
        {
          id: 'group-1',
          entity_type: 'Contact',
          confidence_score: 0.9,
          status: 'pending',
          priority: 1,
          detection_method: 'vector',
          created_at: new Date('2024-01-01').toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'group-2',
          entity_type: 'Contact',
          confidence_score: 0.85,
          status: 'pending',
          priority: 2,
          detection_method: 'vector',
          created_at: new Date('2024-01-05').toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      mockServices.kgDuplicateReviewService!.getBatchQueue = vi.fn().mockResolvedValue({
        success: true,
        data: mockGroups,
      });

      const handlerConfig = registeredHandlers.get('duplicate:get-batch-queue');
      const result = await handlerConfig.handler({
        batch_id: 'batch-123',
        order_by: 'created_at',
        direction: 'desc',
      });

      expect(result.success).toBe(true);
      // Most recent first
      expect(new Date(result.data[0].created_at).getTime()).toBeGreaterThan(
        new Date(result.data[1].created_at).getTime()
      );
    });

    it('should handle empty batch queue', async () => {
      mockServices.kgDuplicateReviewService!.getBatchQueue = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      const handlerConfig = registeredHandlers.get('duplicate:get-batch-queue');
      const result = await handlerConfig.handler({
        batch_id: 'empty-batch',
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });
  });

  describe('duplicate:mark-reviewed', () => {
    it('should mark group as reviewed with merge decision', async () => {
      mockServices.kgDuplicateReviewService!.markAsReviewed = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('duplicate:mark-reviewed');
      const mockContext = { userId: 'user-123' };

      const result = await handlerConfig.handler(
        {
          group_id: 'group-1',
          decision: 'merge',
          notes: 'Same person, merge confirmed',
        },
        null,
        mockContext
      );

      expect(result.success).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.markAsReviewed).toHaveBeenCalledWith(
        'group-1',
        'merge',
        'user-123',
        'Same person, merge confirmed'
      );
    });

    it('should mark group as reviewed with skip decision', async () => {
      mockServices.kgDuplicateReviewService!.markAsReviewed = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('duplicate:mark-reviewed');
      const mockContext = { userId: 'user-456' };

      const result = await handlerConfig.handler(
        {
          group_id: 'group-2',
          decision: 'skip',
        },
        null,
        mockContext
      );

      expect(result.success).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.markAsReviewed).toHaveBeenCalledWith(
        'group-2',
        'skip',
        'user-456',
        undefined
      );
    });

    it('should mark group as not_duplicate', async () => {
      mockServices.kgDuplicateReviewService!.markAsReviewed = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('duplicate:mark-reviewed');
      const mockContext = { userId: 'user-789' };

      const result = await handlerConfig.handler(
        {
          group_id: 'group-3',
          decision: 'not_duplicate',
          notes: 'Different people with similar names',
        },
        null,
        mockContext
      );

      expect(result.success).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.markAsReviewed).toHaveBeenCalledWith(
        'group-3',
        'not_duplicate',
        'user-789',
        'Different people with similar names'
      );
    });

    it('should use system user when context userId not provided', async () => {
      mockServices.kgDuplicateReviewService!.markAsReviewed = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('duplicate:mark-reviewed');
      const mockContext = {}; // No userId

      const result = await handlerConfig.handler(
        {
          group_id: 'group-4',
          decision: 'merge',
        },
        null,
        mockContext
      );

      expect(result.success).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.markAsReviewed).toHaveBeenCalledWith(
        'group-4',
        'merge',
        'system',
        undefined
      );
    });

    it('should handle review errors', async () => {
      mockServices.kgDuplicateReviewService!.markAsReviewed = vi
        .fn()
        .mockRejectedValue(new Error('Group already reviewed'));

      const handlerConfig = registeredHandlers.get('duplicate:mark-reviewed');
      const mockContext = { userId: 'user-123' };

      const result = await handlerConfig.handler(
        {
          group_id: 'group-1',
          decision: 'merge',
        },
        null,
        mockContext
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Group already reviewed');
    });

    it('should handle service not available', async () => {
      mockServices.kgDuplicateReviewService = undefined;

      const handlerConfig = registeredHandlers.get('duplicate:mark-reviewed');
      const result = await handlerConfig.handler(
        {
          group_id: 'group-1',
          decision: 'merge',
        },
        null,
        { userId: 'user-123' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Duplicate review service not available');
    });
  });

  describe('duplicate:dismiss', () => {
    it('should dismiss duplicate group with reason', async () => {
      mockServices.kgDuplicateReviewService!.dismissGroup = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('duplicate:dismiss');
      const mockContext = { userId: 'user-123' };

      const result = await handlerConfig.handler(
        {
          group_id: 'group-1',
          reason: 'False positive - different people',
        },
        null,
        mockContext
      );

      expect(result.success).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.dismissGroup).toHaveBeenCalledWith(
        'group-1',
        'user-123',
        'False positive - different people'
      );
    });

    it('should dismiss group without reason', async () => {
      mockServices.kgDuplicateReviewService!.dismissGroup = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('duplicate:dismiss');
      const mockContext = { userId: 'user-456' };

      const result = await handlerConfig.handler(
        {
          group_id: 'group-2',
        },
        null,
        mockContext
      );

      expect(result.success).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.dismissGroup).toHaveBeenCalledWith(
        'group-2',
        'user-456',
        undefined
      );
    });

    it('should use system user when context userId not provided', async () => {
      mockServices.kgDuplicateReviewService!.dismissGroup = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('duplicate:dismiss');
      const mockContext = {}; // No userId

      const result = await handlerConfig.handler(
        {
          group_id: 'group-3',
          reason: 'Automated dismissal',
        },
        null,
        mockContext
      );

      expect(result.success).toBe(true);
      expect(mockServices.kgDuplicateReviewService!.dismissGroup).toHaveBeenCalledWith(
        'group-3',
        'system',
        'Automated dismissal'
      );
    });

    it('should handle dismiss errors', async () => {
      mockServices.kgDuplicateReviewService!.dismissGroup = vi
        .fn()
        .mockRejectedValue(new Error('Group not found'));

      const handlerConfig = registeredHandlers.get('duplicate:dismiss');
      const mockContext = { userId: 'user-123' };

      const result = await handlerConfig.handler(
        {
          group_id: 'nonexistent-group',
        },
        null,
        mockContext
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Group not found');
    });

    it('should handle service not available', async () => {
      mockServices.kgDuplicateReviewService = undefined;

      const handlerConfig = registeredHandlers.get('duplicate:dismiss');
      const result = await handlerConfig.handler(
        {
          group_id: 'group-1',
        },
        null,
        { userId: 'user-123' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Duplicate review service not available');
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle null entity data gracefully', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handlerConfig.handler({
        entity_id: 'null-entity',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Entity not found');
    });

    it('should handle detection service returning no data', async () => {
      mockServices.kgDuplicateReviewService!.detectDuplicates = vi.fn().mockResolvedValue({
        success: false,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('duplicate:find-all');
      const result = await handlerConfig.handler({
        entity_type: 'Contact',
      });

      expect(result.success).toBe(false);
    });

    it('should handle concurrent group detail requests', async () => {
      const mockEntity = {
        id: 'contact-1',
        type: 'Contact',
        properties: {},
      } as Entity;

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockEntity,
      });

      mockServices.kgDuplicateReviewService!.detectDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: {
          duplicate_groups: [
            { id: 'group-1', entity_type: 'Contact', confidence_score: 0.9, status: 'pending', priority: 1, detection_method: 'vector', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
            { id: 'group-2', entity_type: 'Contact', confidence_score: 0.85, status: 'pending', priority: 2, detection_method: 'vector', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
          ],
          total_groups: 2,
          total_entities_affected: 4,
          detection_time_ms: 150,
        },
      });

      let callCount = 0;
      mockServices.kgDuplicateReviewService!.getGroupDetails = vi
        .fn()
        .mockImplementation(() => {
          callCount++;
          return Promise.resolve({
            success: true,
            data: {
              members: [{ entity_id: 'contact-1' }],
            },
          });
        });

      const handlerConfig = registeredHandlers.get('duplicate:find-for-entity');
      await handlerConfig.handler({
        entity_id: 'contact-1',
      });

      expect(callCount).toBe(2); // Should call getGroupDetails for both groups
    });
  });

  describe('Fuzzy Matching Integration', () => {
    it('should handle fuzzy match duplicates', async () => {
      const [entity1, entity2] = createFuzzyMatchPair();

      const mockGroups = [
        {
          id: 'fuzzy-group-1',
          entity_type: 'Contact',
          confidence_score: 0.78, // Lower confidence for fuzzy matches
          detection_method: 'fuzzy',
          status: 'pending',
          priority: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          members: [
            {
              id: 'member-1',
              duplicate_group_id: 'fuzzy-group-1',
              entity_id: 'contact-1',
              is_representative: true,
              field_scores: {
                first_name: 0.9, // Jon vs John
                last_name: 0.85, // Smyth vs Smith
                email: 0.7, // johnsmith vs john.smith
              },
              created_at: new Date().toISOString(),
              entity: entity1,
            },
            {
              id: 'member-2',
              duplicate_group_id: 'fuzzy-group-1',
              entity_id: 'contact-2',
              is_representative: false,
              field_scores: {
                first_name: 0.9,
                last_name: 0.85,
                email: 0.7,
              },
              created_at: new Date().toISOString(),
              entity: entity2,
            },
          ],
        },
      ];

      mockServices.kgDuplicateReviewService!.getDuplicateGroups = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockGroups,
        });

      const handlerConfig = registeredHandlers.get('duplicate:get-groups');
      const result = await handlerConfig.handler({
        filters: {
          entity_type: 'Contact',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].detection_method).toBe('fuzzy');
      expect(result.data[0].confidence_score).toBeLessThan(0.85); // Fuzzy matches typically have lower confidence
    });
  });
});
