/**
 * Merge Workflow IPC Handlers Unit Tests
 * Tests for merge/deduplication workflow IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerMergeWorkflowHandlers } from '../../../src/electron/handlers/migrated/mergeWorkflowHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

// Mock DeduplicationConfigLoader
vi.mock('../../../src/config/deduplication.config', () => ({
  DeduplicationConfigLoader: {
    getConfig: vi.fn().mockReturnValue({
      threshold: 0.8,
      strategy: 'fuzzy',
    }),
  },
}));

describe('Merge Workflow IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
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

    mockServices = {
      duplicatesFacade: {
        merge: {
          mergeEntities: vi.fn(),
          previewMerge: vi.fn(),
          findMergeCandidates: vi.fn(),
        },
      },
      kgSearchService: {
        findDuplicates: vi.fn(),
      },
    } as any;

    registerMergeWorkflowHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 6 merge workflow handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(6);
    });

    it('should register kg:workflow:mergeEntities handler', () => {
      expect(registeredHandlers.has('kg:workflow:mergeEntities')).toBe(true);
      expect(
        registeredHandlers.get('kg:workflow:mergeEntities').rateLimit
      ).toEqual({ maxRequests: 20, windowMs: 60000 });
    });

    it('should register kg:workflow:previewMerge handler', () => {
      expect(registeredHandlers.has('kg:workflow:previewMerge')).toBe(true);
      expect(
        registeredHandlers.get('kg:workflow:previewMerge').rateLimit
      ).toEqual({ maxRequests: 50, windowMs: 60000 });
    });

    it('should register kg:workflow:findMergeCandidates handler', () => {
      expect(registeredHandlers.has('kg:workflow:findMergeCandidates')).toBe(
        true
      );
    });

    it('should register contact:checkDuplicates handler', () => {
      expect(registeredHandlers.has('contact:checkDuplicates')).toBe(true);
    });

    it('should register contact:getDeduplicationConfig handler', () => {
      expect(registeredHandlers.has('contact:getDeduplicationConfig')).toBe(
        true
      );
    });

    it('should register contact:updateDeduplicationPrompt handler', () => {
      expect(registeredHandlers.has('contact:updateDeduplicationPrompt')).toBe(
        true
      );
    });
  });

  describe('kg:workflow:mergeEntities Handler', () => {
    it('should merge entities via service', async () => {
      const mockResult = {
        success: true,
        data: { merged_entity: { id: 'merged-1' } },
      };
      mockServices.duplicatesFacade!.merge.mergeEntities = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:workflow:mergeEntities');
      const result = await handler.handler({
        primary_entity_id: 'e-1',
        duplicate_entity_ids: ['e-2', 'e-3'],
        merge_strategy: 'manual',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.merge.mergeEntities
      ).toHaveBeenCalledWith({
        primary_entity_id: 'e-1',
        duplicate_entity_ids: ['e-2', 'e-3'],
        merge_strategy: 'manual',
      });
    });

    it('should throw when merge service unavailable', async () => {
      const noService = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMergeWorkflowHandlers(localFactory, noService);

      const handler = localHandlers.get('kg:workflow:mergeEntities');
      const result = await handler.handler({
        primary_entity_id: 'e-1',
        duplicate_entity_ids: ['e-2'],
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Entity merge service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:workflow:previewMerge Handler', () => {
    it('should preview merge via service', async () => {
      const mockResult = {
        success: true,
        data: {
          merged_properties: { first_name: 'John' },
          relation_count: 2,
        },
      };
      mockServices.duplicatesFacade!.merge.previewMerge = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:workflow:previewMerge');
      const result = await handler.handler({
        primary_entity_id: 'e-1',
        duplicate_entity_ids: ['e-2'],
      });

      expect(result).toEqual(mockResult);
    });
  });

  describe('kg:workflow:findMergeCandidates Handler', () => {
    it('should find merge candidates with default threshold', async () => {
      const mockResult = {
        success: true,
        data: [{ entity: { id: 'e-2' }, similarity: 0.9 }],
      };
      mockServices.duplicatesFacade!.merge.findMergeCandidates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:workflow:findMergeCandidates');
      const result = await handler.handler({ entity_id: 'e-1' });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.merge.findMergeCandidates
      ).toHaveBeenCalledWith('e-1', 0.8);
    });

    it('should find merge candidates with custom threshold', async () => {
      mockServices.duplicatesFacade!.merge.findMergeCandidates = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('kg:workflow:findMergeCandidates');
      await handler.handler({ entity_id: 'e-1', threshold: 0.5 });

      expect(
        mockServices.duplicatesFacade!.merge.findMergeCandidates
      ).toHaveBeenCalledWith('e-1', 0.5);
    });
  });

  describe('contact:checkDuplicates Handler', () => {
    it('should check duplicates and return formatted results', async () => {
      mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            entity: {
              id: 'e-2',
              name: 'John Doe',
              properties: {
                first_name: 'John',
                last_name: 'Doe',
                job_title: 'Developer',
                email: 'john@example.com',
              },
            },
            similarity: 0.95,
            matchReason: 'name_match',
            highlights: ['first_name', 'last_name'],
          },
        ],
      });

      const handler = registeredHandlers.get('contact:checkDuplicates');
      const result = await handler.handler({
        first_name: 'John',
        last_name: 'Doe',
      });

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(true);
      expect(result.data.confidence).toBe(95);
      expect(result.data.possibleDuplicates).toHaveLength(1);
      expect(result.data.possibleDuplicates[0]).toMatchObject({
        id: 'e-2',
        firstName: 'John',
        lastName: 'Doe',
        confidence: 95,
      });
    });

    it('should return no duplicates when none found', async () => {
      mockServices.kgSearchService!.findDuplicates = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('contact:checkDuplicates');
      const result = await handler.handler({
        first_name: 'Unique',
        last_name: 'Person',
      });

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(false);
      expect(result.data.confidence).toBe(0);
      expect(result.data.possibleDuplicates).toEqual([]);
    });

    it('should throw when search service unavailable', async () => {
      const noService = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMergeWorkflowHandlers(localFactory, noService);

      const handler = localHandlers.get('contact:checkDuplicates');
      const result = await handler.handler({
        first_name: 'John',
        last_name: 'Doe',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Search service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should pass emails and phones to search', async () => {
      mockServices.kgSearchService!.findDuplicates = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('contact:checkDuplicates');
      await handler.handler({
        first_name: 'John',
        last_name: 'Doe',
        emails: ['john@example.com'],
        phones: ['+1234567890'],
        job_title: 'Developer',
        company: 'Acme',
      });

      expect(mockServices.kgSearchService!.findDuplicates).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_type: 'Contact',
          properties: expect.objectContaining({
            first_name: 'John',
            last_name: 'Doe',
            emails: ['john@example.com'],
            phones: ['+1234567890'],
            job_title: 'Developer',
            company: 'Acme',
          }),
        })
      );
    });
  });

  describe('contact:getDeduplicationConfig Handler', () => {
    it('should return deduplication config', async () => {
      const handler = registeredHandlers.get('contact:getDeduplicationConfig');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.config).toEqual({
        threshold: 0.8,
        strategy: 'fuzzy',
      });
      expect(result.data.prompt).toBe('');
    });
  });

  describe('contact:updateDeduplicationPrompt Handler', () => {
    it('should accept and return a custom prompt', async () => {
      const handler = registeredHandlers.get(
        'contact:updateDeduplicationPrompt'
      );
      const result = await handler.handler('Custom deduplication prompt');

      expect(result.success).toBe(true);
      expect(result.data.prompt).toBe('Custom deduplication prompt');
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have strict limits for merge operations', () => {
      expect(
        registeredHandlers.get('kg:workflow:mergeEntities').rateLimit
          .maxRequests
      ).toBe(20);
    });

    it('should have higher limits for read operations', () => {
      expect(
        registeredHandlers.get('kg:workflow:previewMerge').rateLimit.maxRequests
      ).toBe(50);
      expect(
        registeredHandlers.get('contact:checkDuplicates').rateLimit.maxRequests
      ).toBe(50);
      expect(
        registeredHandlers.get('contact:getDeduplicationConfig').rateLimit
          .maxRequests
      ).toBe(100);
    });
  });
});
