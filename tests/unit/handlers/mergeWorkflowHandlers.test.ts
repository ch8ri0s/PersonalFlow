/**
 * Merge Workflow IPC Handlers Unit Tests
 * Tests for merge/deduplication workflow IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerMergeWorkflowHandlers } from '../../../src/electron/handlers/migrated/mergeWorkflowHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';
import { bindServiceRequirement } from '../../../src/electron/handlers/serviceRequirement';

describe('Merge Workflow IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

    mockServices = {
      duplicatesFacade: {
        merge: {
          mergeEntities: vi.fn(),
        },
      },
      kgSearchService: {
        findDuplicates: vi.fn(),
      },
    } as any;

    registerMergeWorkflowHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'kg:workflow:mergeEntities',
        'contact:checkDuplicates',
      ]);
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
          localHandlers.set(config.channel, {
            ...config,
            handler: bindServiceRequirement(config),
          });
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
          localHandlers.set(config.channel, {
            ...config,
            handler: bindServiceRequirement(config),
          });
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

    it('passes emails and phones to search in the shape DuplicateSearchService reads', async () => {
      mockServices.kgSearchService!.findDuplicates = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('contact:checkDuplicates');
      // The parsed workflowCheckDuplicatesSchema shape: [{ value }].
      await handler.handler({
        first_name: 'John',
        last_name: 'Doe',
        emails: [{ value: 'john@example.com' }],
        phones: [{ value: '+1234567890' }],
        job_title: 'Developer',
        company: 'Acme',
      });

      expect(mockServices.kgSearchService!.findDuplicates).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            emails: [{ address: 'john@example.com', is_primary: true }],
            phones: [{ number: '+1234567890', is_primary: true }],
            job_title: 'Developer',
            company: 'Acme',
          },
        })
      );
    });
  });
});
