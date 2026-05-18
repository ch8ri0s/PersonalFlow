/**
 * Merge Field Selection IPC Handlers Unit Tests
 * Tests for N-way contact merging with field selection IPC handlers
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  registerMergeFieldSelectionHandlers,
  type MergeFieldSelectionHandlerDependencies,
} from '../../../src/electron/handlers/migrated/mergeFieldSelectionHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/services';

describe('Merge Field Selection IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let mockDependencies: MergeFieldSelectionHandlerDependencies;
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
      kgEntityService: {
        getEntity: vi.fn(),
      },
      kgRelationshipService: {
        getEntityRelations: vi.fn(),
      },
      duplicatesFacade: {
        merge: {
          mergeWithFieldSelections: vi.fn(),
        },
      },
    } as any;

    mockDependencies = {
      duplicateGroupRepo: {
        findById: vi.fn(),
        getMembers: vi.fn(),
      } as any,
      mergeFieldSelectionService: {
        generateAllOptions: vi.fn().mockReturnValue({
          first_name_options: [],
          last_name_options: [],
          company_options: [],
          email_options: [],
          phone_options: [],
          meeting_options: [],
        }),
        generateAutoSelections: vi.fn().mockReturnValue({}),
        validateSelections: vi
          .fn()
          .mockReturnValue({ is_valid: true, errors: [] }),
        buildPreview: vi.fn().mockReturnValue({}),
      } as any,
    };

    registerMergeFieldSelectionHandlers(
      factory,
      mockServices,
      mockDependencies
    );
  });

  describe('Handler Registration', () => {
    it('should register all 4 merge field selection handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(4);
    });

    it('should register merge:get-candidates handler', () => {
      expect(registeredHandlers.has('merge:get-candidates')).toBe(true);
      expect(registeredHandlers.get('merge:get-candidates').rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register merge:execute-with-selections handler', () => {
      expect(registeredHandlers.has('merge:execute-with-selections')).toBe(
        true
      );
      expect(
        registeredHandlers.get('merge:execute-with-selections').rateLimit
      ).toEqual({ maxRequests: 20, windowMs: 60000 });
    });

    it('should register merge:preview-with-selections handler', () => {
      expect(registeredHandlers.has('merge:preview-with-selections')).toBe(
        true
      );
      expect(
        registeredHandlers.get('merge:preview-with-selections').rateLimit
      ).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should register merge:validate-selections handler', () => {
      expect(registeredHandlers.has('merge:validate-selections')).toBe(true);
      expect(
        registeredHandlers.get('merge:validate-selections').rateLimit
      ).toEqual({ maxRequests: 200, windowMs: 60000 });
    });
  });

  describe('merge:get-candidates Handler', () => {
    it('should return error when duplicate group not found', async () => {
      mockDependencies.duplicateGroupRepo.findById = vi
        .fn()
        .mockResolvedValue(null);

      const handler = registeredHandlers.get('merge:get-candidates');
      const result = await handler.handler({
        duplicate_group_id: 'nonexistent',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should return error when no members in group', async () => {
      mockDependencies.duplicateGroupRepo.findById = vi
        .fn()
        .mockResolvedValue({ id: 'group-1' });
      mockDependencies.duplicateGroupRepo.getMembers = vi
        .fn()
        .mockResolvedValue([]);

      const handler = registeredHandlers.get('merge:get-candidates');
      const result = await handler.handler({
        duplicate_group_id: 'group-1',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('No members found');
    });

    it('should return candidates with field options', async () => {
      const entity = {
        id: 'entity-1',
        type: 'Contact',
        properties: { first_name: 'John', last_name: 'Doe' },
      };

      mockDependencies.duplicateGroupRepo.findById = vi
        .fn()
        .mockResolvedValue({ id: 'group-1' });
      mockDependencies.duplicateGroupRepo.getMembers = vi
        .fn()
        .mockResolvedValue([
          { entity_id: 'entity-1', is_representative: true },
        ]);
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue({ success: true, data: entity });
      mockServices.kgRelationshipService!.getEntityRelations = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('merge:get-candidates');
      const result = await handler.handler({
        duplicate_group_id: 'group-1',
      });

      expect(result.success).toBe(true);
      expect(result.data.candidates).toHaveLength(1);
      expect(result.data.representative_entity_id).toBe('entity-1');
    });

    it('should handle errors gracefully', async () => {
      mockDependencies.duplicateGroupRepo.findById = vi
        .fn()
        .mockRejectedValue(new Error('DB error'));

      const handler = registeredHandlers.get('merge:get-candidates');
      const result = await handler.handler({
        duplicate_group_id: 'group-1',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('DB error');
    });
  });

  describe('merge:execute-with-selections Handler', () => {
    it('should return error when merge service is not available', async () => {
      const noMergeServices = { duplicatesFacade: undefined } as any;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMergeFieldSelectionHandlers(
        localFactory,
        noMergeServices,
        mockDependencies
      );

      const handler = localHandlers.get('merge:execute-with-selections');
      const result = await handler.handler(
        {
          duplicate_group_id: 'g-1',
          representative_entity_id: 'e-1',
          duplicate_entity_ids: ['e-2'],
          field_selections: {},
        },
        undefined,
        { userId: 'user-1' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity merge service not available');
    });

    it('should execute merge with field selections', async () => {
      mockServices.duplicatesFacade!.merge.mergeWithFieldSelections = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            merged_entity_id: 'merged-1',
            merge_history_id: 'hist-1',
            deleted_entity_count: 1,
            deleted_relation_count: 2,
          },
        });

      const handler = registeredHandlers.get('merge:execute-with-selections');
      const result = await handler.handler(
        {
          duplicate_group_id: 'g-1',
          representative_entity_id: 'e-1',
          duplicate_entity_ids: ['e-2'],
          field_selections: { first_name: 'John' },
        },
        undefined,
        { userId: 'user-1' }
      );

      expect(result.success).toBe(true);
      expect(result.data.merged_entity_id).toBe('merged-1');
    });

    it('should handle merge errors', async () => {
      mockServices.duplicatesFacade!.merge.mergeWithFieldSelections = vi
        .fn()
        .mockRejectedValue(new Error('Merge failed'));

      const handler = registeredHandlers.get('merge:execute-with-selections');
      const result = await handler.handler(
        {
          duplicate_group_id: 'g-1',
          representative_entity_id: 'e-1',
          duplicate_entity_ids: ['e-2'],
          field_selections: {},
        },
        undefined,
        { userId: 'user-1' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Merge failed');
    });
  });

  describe('merge:preview-with-selections Handler', () => {
    it('should return validation errors when selections are invalid', async () => {
      mockDependencies.mergeFieldSelectionService.validateSelections = vi
        .fn()
        .mockReturnValue({
          is_valid: false,
          errors: [{ field: 'first_name', message: 'Required' }],
        });

      const handler = registeredHandlers.get('merge:preview-with-selections');
      const result = await handler.handler({
        duplicate_group_id: 'g-1',
        field_selections: {},
      });

      expect(result.success).toBe(true);
      expect(result.validation_errors).toHaveLength(1);
    });

    it('should return preview when selections are valid', async () => {
      mockDependencies.mergeFieldSelectionService.validateSelections = vi
        .fn()
        .mockReturnValue({ is_valid: true, errors: [] });

      mockDependencies.duplicateGroupRepo.findById = vi
        .fn()
        .mockResolvedValue({ id: 'g-1' });
      mockDependencies.duplicateGroupRepo.getMembers = vi
        .fn()
        .mockResolvedValue([{ entity_id: 'e-1' }]);
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'e-1', properties: {} },
      });
      mockServices.kgRelationshipService!.getEntityRelations = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      mockDependencies.mergeFieldSelectionService.buildPreview = vi
        .fn()
        .mockReturnValue({ merged_name: 'John Doe' });

      const handler = registeredHandlers.get('merge:preview-with-selections');
      const result = await handler.handler({
        duplicate_group_id: 'g-1',
        field_selections: { first_name: 'John' },
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ merged_name: 'John Doe' });
    });

    it('should return error when duplicate group not found', async () => {
      mockDependencies.mergeFieldSelectionService.validateSelections = vi
        .fn()
        .mockReturnValue({ is_valid: true, errors: [] });
      mockDependencies.duplicateGroupRepo.findById = vi
        .fn()
        .mockResolvedValue(null);

      const handler = registeredHandlers.get('merge:preview-with-selections');
      const result = await handler.handler({
        duplicate_group_id: 'nonexistent',
        field_selections: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('merge:validate-selections Handler', () => {
    it('should validate selections successfully', async () => {
      mockDependencies.mergeFieldSelectionService.validateSelections = vi
        .fn()
        .mockReturnValue({ is_valid: true, errors: [] });

      const handler = registeredHandlers.get('merge:validate-selections');
      const result = await handler.handler({
        field_selections: { first_name: 'John' },
      });

      expect(result.success).toBe(true);
      expect(result.data.is_valid).toBe(true);
      expect(result.data.errors).toEqual([]);
    });

    it('should return validation errors', async () => {
      mockDependencies.mergeFieldSelectionService.validateSelections = vi
        .fn()
        .mockReturnValue({
          is_valid: false,
          errors: [{ field: 'first_name', message: 'Required' }],
        });

      const handler = registeredHandlers.get('merge:validate-selections');
      const result = await handler.handler({
        field_selections: {},
      });

      expect(result.success).toBe(true);
      expect(result.data.is_valid).toBe(false);
      expect(result.data.errors).toHaveLength(1);
    });

    it('should handle unexpected errors', async () => {
      mockDependencies.mergeFieldSelectionService.validateSelections = vi
        .fn()
        .mockImplementation(() => {
          throw new Error('Unexpected error');
        });

      const handler = registeredHandlers.get('merge:validate-selections');
      const result = await handler.handler({
        field_selections: {},
      });

      expect(result.success).toBe(false);
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have strict limits for execute operations', () => {
      expect(
        registeredHandlers.get('merge:execute-with-selections').rateLimit
          .maxRequests
      ).toBe(20);
    });

    it('should have higher limits for read/validate operations', () => {
      expect(
        registeredHandlers.get('merge:get-candidates').rateLimit.maxRequests
      ).toBe(100);
      expect(
        registeredHandlers.get('merge:preview-with-selections').rateLimit
          .maxRequests
      ).toBe(100);
      expect(
        registeredHandlers.get('merge:validate-selections').rateLimit
          .maxRequests
      ).toBe(200);
    });
  });
});
