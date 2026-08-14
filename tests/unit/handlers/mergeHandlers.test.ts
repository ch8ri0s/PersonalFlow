/**
 * Merge IPC Handlers Unit Tests
 * Tests for merge operations IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerMergeHandlers } from '../../../src/electron/handlers/migrated/mergeHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/services';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Merge IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

    mockServices = {
      duplicatesFacade: {
        merge: {
          previewMerge: vi.fn(),
          mergeEntities: vi.fn(),
          undoMerge: vi.fn(),
          canUndoMerge: vi.fn(),
          getMergeHistory: vi.fn(),
          getRecentMerges: vi.fn(),
        },
      },
      kgEntityService: {
        getEntity: vi.fn(),
      },
    } as any;

    registerMergeHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'merge:preview',
        'merge:execute',
        'merge:validate',
        'merge:undo',
        'merge:can-undo',
        'merge:get-history',
        'merge:get-recent',
        'merge:create-snapshot',
        'merge:get-snapshots',
        'merge:restore-from-snapshot',
      ]);
    });
  });

  describe('merge:preview Handler', () => {
    it('should return error when merge service unavailable', async () => {
      const noMergeServices = { duplicatesFacade: undefined } as any;
      const { factory: localFactory, registeredHandlers: localHandlers } =
        makeMockFactory();

      registerMergeHandlers(localFactory, noMergeServices);

      const handler = localHandlers.get('merge:preview');
      const result = await handler.handler({
        source_entity_ids: ['e-1', 'e-2'],
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity merge service not available');
    });

    it('should preview merge successfully', async () => {
      mockServices.duplicatesFacade!.merge.previewMerge = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            merged_properties: { first_name: 'John' },
            relation_count: 3,
          },
        });

      const handler = registeredHandlers.get('merge:preview');
      const result = await handler.handler({
        source_entity_ids: ['e-1', 'e-2'],
        field_selections: { first_name: 'John' },
      });

      expect(result.success).toBe(true);
      expect(result.data.merged_properties).toEqual({ first_name: 'John' });
      expect(result.data.relationship_summary.total).toBe(3);
    });

    it('should handle preview errors', async () => {
      mockServices.duplicatesFacade!.merge.previewMerge = vi
        .fn()
        .mockRejectedValue(new Error('Preview failed'));

      const handler = registeredHandlers.get('merge:preview');
      const result = await handler.handler({
        source_entity_ids: ['e-1', 'e-2'],
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Preview failed');
    });
  });

  describe('merge:execute Handler', () => {
    it('should execute merge successfully', async () => {
      mockServices.duplicatesFacade!.merge.mergeEntities = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            merged_entity: { id: 'merged-1' },
            merge_history_id: 'hist-1',
            merged_count: 2,
            transferred_relations: 5,
            warnings: [],
          },
        });

      const handler = registeredHandlers.get('merge:execute');
      const result = await handler.handler(
        {
          source_entity_ids: ['e-1', 'e-2'],
          merge_strategy: 'manual',
          field_selections: {},
        },
        undefined,
        { userId: 'user-1' }
      );

      expect(result.success).toBe(true);
      expect(result.data.target_entity_id).toBe('merged-1');
      expect(result.data.merge_history_id).toBe('hist-1');
    });

    it('should convert auto strategy to properties', async () => {
      mockServices.duplicatesFacade!.merge.mergeEntities = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            merged_entity: { id: 'merged-1' },
            merge_history_id: 'hist-1',
            merged_count: 2,
            transferred_relations: 0,
            warnings: [],
          },
        });

      const handler = registeredHandlers.get('merge:execute');
      await handler.handler(
        {
          source_entity_ids: ['e-1', 'e-2'],
          merge_strategy: 'auto',
        },
        undefined,
        { userId: 'user-1' }
      );

      expect(
        mockServices.duplicatesFacade!.merge.mergeEntities
      ).toHaveBeenCalledWith(
        expect.objectContaining({ merge_strategy: 'properties' })
      );
    });

    it('should return error when merge service unavailable', async () => {
      const noMergeServices = { duplicatesFacade: undefined } as any;
      const { factory: localFactory, registeredHandlers: localHandlers } =
        makeMockFactory();

      registerMergeHandlers(localFactory, noMergeServices);

      const handler = localHandlers.get('merge:execute');
      const result = await handler.handler(
        { source_entity_ids: ['e-1', 'e-2'] },
        undefined,
        { userId: 'user-1' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity merge service not available');
    });
  });

  describe('merge:validate Handler', () => {
    it('should validate entities successfully', async () => {
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'e-1', type: 'Contact' },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'e-2', type: 'Contact' },
        });

      const handler = registeredHandlers.get('merge:validate');
      const result = await handler.handler({
        source_entity_ids: ['e-1', 'e-2'],
      });

      expect(result.success).toBe(true);
      expect(result.data.is_valid).toBe(true);
      expect(result.data.errors).toEqual([]);
    });

    it('should detect missing entities', async () => {
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'e-1', type: 'Contact' },
        })
        .mockResolvedValueOnce({ success: false, data: null });

      const handler = registeredHandlers.get('merge:validate');
      const result = await handler.handler({
        source_entity_ids: ['e-1', 'e-2'],
      });

      expect(result.success).toBe(true);
      expect(result.data.is_valid).toBe(false);
      expect(result.data.errors).toContain('Entity e-2 not found');
    });

    it('should detect entity type mismatches', async () => {
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'e-1', type: 'Contact' },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'e-2', type: 'Company' },
        });

      const handler = registeredHandlers.get('merge:validate');
      const result = await handler.handler({
        source_entity_ids: ['e-1', 'e-2'],
      });

      expect(result.success).toBe(true);
      expect(result.data.is_valid).toBe(false);
      expect(result.data.errors[0]).toContain('type Company, expected Contact');
    });

    it('should require at least 2 entities', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'e-1', type: 'Contact' },
      });

      const handler = registeredHandlers.get('merge:validate');
      const result = await handler.handler({
        source_entity_ids: ['e-1'],
      });

      expect(result.success).toBe(true);
      expect(result.data.is_valid).toBe(false);
      expect(result.data.errors).toContain(
        'At least 2 entities required for merge'
      );
    });
  });

  describe('merge:undo Handler', () => {
    it('should undo merge successfully', async () => {
      const mockResult = {
        success: true,
        data: { restored_entities: ['e-1', 'e-2'] },
      };
      mockServices.duplicatesFacade!.merge.undoMerge = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('merge:undo');
      const result = await handler.handler(
        { merge_history_id: 'hist-1', reason: 'Mistake' },
        undefined,
        { userId: 'user-1' }
      );

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.merge.undoMerge
      ).toHaveBeenCalledWith('hist-1', 'user-1', 'Mistake');
    });
  });

  describe('merge:can-undo Handler', () => {
    it('should check if merge can be undone', async () => {
      const mockResult = {
        success: true,
        data: { can_undo: true },
      };
      mockServices.duplicatesFacade!.merge.canUndoMerge = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('merge:can-undo');
      const result = await handler.handler({
        merge_history_id: 'hist-1',
      });

      expect(result).toEqual(mockResult);
    });
  });

  describe('merge:get-history Handler', () => {
    it('should get merge history for an entity', async () => {
      const mockResult = {
        success: true,
        data: { history: [{ id: 'hist-1' }] },
      };
      mockServices.duplicatesFacade!.merge.getMergeHistory = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('merge:get-history');
      const result = await handler.handler({
        entity_id: 'e-1',
        limit: 10,
        offset: 0,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.merge.getMergeHistory
      ).toHaveBeenCalledWith({
        entityId: 'e-1',
        limit: 10,
        offset: 0,
      });
    });
  });

  describe('merge:get-recent Handler', () => {
    it('should get recent merges', async () => {
      const mockResult = {
        success: true,
        data: [{ id: 'hist-1' }, { id: 'hist-2' }],
      };
      mockServices.duplicatesFacade!.merge.getRecentMerges = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('merge:get-recent');
      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(true);
      expect(result.data.merges).toEqual([{ id: 'hist-1' }, { id: 'hist-2' }]);
    });
  });

  describe('merge:create-snapshot Handler', () => {
    it('should return unsupported error', async () => {
      const handler = registeredHandlers.get('merge:create-snapshot');
      const result = await handler.handler({
        entity_id: 'e-1',
        reason: 'Backup',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not supported');
    });
  });

  describe('merge:get-snapshots Handler', () => {
    it('should return empty snapshots', async () => {
      const handler = registeredHandlers.get('merge:get-snapshots');
      const result = await handler.handler({ entity_id: 'e-1' });

      expect(result.success).toBe(true);
      expect(result.data.snapshots).toEqual([]);
    });
  });

  describe('merge:restore-from-snapshot Handler', () => {
    it('should return unsupported error', async () => {
      const handler = registeredHandlers.get('merge:restore-from-snapshot');
      const result = await handler.handler({
        snapshot_id: 'snap-1',
        create_backup: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not supported');
    });
  });
});
