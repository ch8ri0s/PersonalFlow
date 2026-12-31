/**
 * MergeValidationService Unit Tests
 *
 * Tests for entity fetch/validation and merge history undo validation.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MergeValidationService } from '../../../../../../src/services/kg/workflows/merge/MergeValidationService';
import { ValidationError } from '../../../../../../src/utils/errors';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';
import type { MergeHistory } from '../../../../../../src/repositories/MergeHistoryRepository';

// Mock logger to silence log output in tests
vi.mock('../../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function createTestEntity(overrides: Partial<Entity> = {}): Entity {
  return {
    id: 'entity-1',
    type: 'Contact',
    name: 'Test Contact',
    properties: { first_name: 'Test', last_name: 'Contact' },
    confidence: 0.9,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_current: true,
    ...overrides,
  } as Entity;
}

function createTestMergeHistory(
  overrides: Partial<MergeHistory> = {}
): MergeHistory {
  return {
    id: 'merge-1',
    source_entity_ids: ['contact-a', 'contact-b'],
    source_entity_type: 'Contact',
    target_entity_id: 'contact-merged',
    field_selections: {},
    relationship_handling: null,
    merged_by: 'user-1',
    merged_at: '2026-02-10T10:00:00Z',
    merge_strategy: 'manual',
    is_undone: false,
    undone_at: null,
    undone_by: null,
    undo_reason: null,
    duplicate_group_id: null,
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('MergeValidationService', () => {
  let service: MergeValidationService;
  let mockEntityService: any;
  let mockMergeHistoryRepo: any;

  beforeEach(() => {
    mockEntityService = {
      getEntity: vi.fn(),
    };

    mockMergeHistoryRepo = {
      findById: vi.fn(),
      findLaterActiveMergesInvolving: vi.fn().mockResolvedValue([]),
    };

    service = new MergeValidationService(
      mockEntityService,
      mockMergeHistoryRepo
    );
  });

  // ── fetchAndValidateEntities ────────────────────────────────────────────────

  describe('fetchAndValidateEntities', () => {
    describe('primary entity validation', () => {
      it('should throw ValidationError when primary entity is not found', async () => {
        mockEntityService.getEntity.mockResolvedValue({ data: null });

        await expect(
          service.fetchAndValidateEntities('primary-1', ['dup-1'])
        ).rejects.toThrow(ValidationError);
      });

      it('should include the primary entity id in the error message', async () => {
        mockEntityService.getEntity.mockResolvedValue({ data: null });

        await expect(
          service.fetchAndValidateEntities('primary-1', ['dup-1'])
        ).rejects.toThrow('primary-1');
      });

      it('should include operation context in the ValidationError details', async () => {
        mockEntityService.getEntity.mockResolvedValue({ data: null });

        await expect(
          service.fetchAndValidateEntities('primary-1', ['dup-1'])
        ).rejects.toMatchObject(
          expect.objectContaining({
            details: expect.objectContaining({
              primaryEntityId: 'primary-1',
              operation: 'mergeEntities',
            }),
          })
        );
      });

      it('should fetch the primary entity using the supplied id', async () => {
        const primary = createTestEntity({ id: 'primary-1' });
        const duplicate = createTestEntity({ id: 'dup-1' });

        mockEntityService.getEntity
          .mockResolvedValueOnce({ data: primary })
          .mockResolvedValueOnce({ data: duplicate });

        await service.fetchAndValidateEntities('primary-1', ['dup-1']);

        expect(mockEntityService.getEntity).toHaveBeenCalledWith('primary-1');
      });
    });

    describe('duplicate entity validation', () => {
      it('should throw ValidationError when none of the duplicate ids resolve to entities', async () => {
        const primary = createTestEntity({ id: 'primary-1' });

        mockEntityService.getEntity
          .mockResolvedValueOnce({ data: primary }) // primary found
          .mockResolvedValue({ data: null }); // duplicates not found

        await expect(
          service.fetchAndValidateEntities('primary-1', ['dup-1', 'dup-2'])
        ).rejects.toThrow(ValidationError);
      });

      it('should include source ids in the ValidationError details when no duplicates found', async () => {
        const primary = createTestEntity({ id: 'primary-1' });

        mockEntityService.getEntity
          .mockResolvedValueOnce({ data: primary })
          .mockResolvedValue({ data: null });

        await expect(
          service.fetchAndValidateEntities('primary-1', ['dup-1', 'dup-2'])
        ).rejects.toMatchObject(
          expect.objectContaining({
            details: expect.objectContaining({
              primaryEntityId: 'primary-1',
              duplicateEntityIds: ['dup-1', 'dup-2'],
              operation: 'mergeEntities',
            }),
          })
        );
      });

      it('should silently skip duplicate ids that resolve to null and include only found entities', async () => {
        const primary = createTestEntity({ id: 'primary-1' });
        const dup1 = createTestEntity({ id: 'dup-1' });

        mockEntityService.getEntity
          .mockResolvedValueOnce({ data: primary })
          .mockResolvedValueOnce({ data: dup1 }) // dup-1 found
          .mockResolvedValueOnce({ data: null }); // dup-2 not found

        const result = await service.fetchAndValidateEntities('primary-1', [
          'dup-1',
          'dup-2',
        ]);

        expect(result.duplicates).toHaveLength(1);
        expect(result.duplicates[0].id).toBe('dup-1');
      });

      it('should throw ValidationError with an empty duplicate ids array', async () => {
        const primary = createTestEntity({ id: 'primary-1' });
        mockEntityService.getEntity.mockResolvedValueOnce({ data: primary });

        await expect(
          service.fetchAndValidateEntities('primary-1', [])
        ).rejects.toThrow(ValidationError);
      });
    });

    describe('self-merge and cross-type guards', () => {
      it('should throw ValidationError when the primary id is also listed as a duplicate', async () => {
        const primary = createTestEntity({ id: 'p1' });
        mockEntityService.getEntity.mockResolvedValue({ data: primary });

        await expect(
          service.fetchAndValidateEntities('p1', ['p1'])
        ).rejects.toThrow('Cannot merge an entity into itself');
      });

      it('should reject a self-merge even when mixed with valid duplicates', async () => {
        const primary = createTestEntity({ id: 'p1' });
        mockEntityService.getEntity.mockResolvedValue({ data: primary });

        await expect(
          service.fetchAndValidateEntities('p1', ['d1', 'p1'])
        ).rejects.toBeInstanceOf(ValidationError);
      });

      it('should throw ValidationError when a duplicate has a different entity type', async () => {
        const primary = createTestEntity({ id: 'p1', type: 'Contact' });
        const company = createTestEntity({ id: 'c1', type: 'Company' });
        mockEntityService.getEntity.mockImplementation(async (id: string) => ({
          data: id === 'p1' ? primary : company,
        }));

        await expect(
          service.fetchAndValidateEntities('p1', ['c1'])
        ).rejects.toThrow('Cannot merge Company c1 into Contact p1');
      });

      it('should accept duplicates that share the primary entity type', async () => {
        const primary = createTestEntity({ id: 'p1', type: 'Company' });
        const dup = createTestEntity({ id: 'd1', type: 'Company' });
        mockEntityService.getEntity.mockImplementation(async (id: string) => ({
          data: id === 'p1' ? primary : dup,
        }));

        const result = await service.fetchAndValidateEntities('p1', ['d1']);
        expect(result.duplicates).toEqual([dup]);
      });
    });

    describe('successful validation', () => {
      it('should return primary and duplicates when all entities are found', async () => {
        const primary = createTestEntity({ id: 'primary-1' });
        const dup1 = createTestEntity({ id: 'dup-1' });
        const dup2 = createTestEntity({ id: 'dup-2' });

        mockEntityService.getEntity
          .mockResolvedValueOnce({ data: primary })
          .mockResolvedValueOnce({ data: dup1 })
          .mockResolvedValueOnce({ data: dup2 });

        const result = await service.fetchAndValidateEntities('primary-1', [
          'dup-1',
          'dup-2',
        ]);

        expect(result.primary).toEqual(primary);
        expect(result.duplicates).toHaveLength(2);
        expect(result.duplicates[0]).toEqual(dup1);
        expect(result.duplicates[1]).toEqual(dup2);
      });

      it('should work with a single duplicate entity', async () => {
        const primary = createTestEntity({ id: 'primary-1' });
        const dup1 = createTestEntity({ id: 'dup-1' });

        mockEntityService.getEntity
          .mockResolvedValueOnce({ data: primary })
          .mockResolvedValueOnce({ data: dup1 });

        const result = await service.fetchAndValidateEntities('primary-1', [
          'dup-1',
        ]);

        expect(result.primary.id).toBe('primary-1');
        expect(result.duplicates).toHaveLength(1);
      });

      it('should query entityService once per id (primary + each duplicate)', async () => {
        const primary = createTestEntity({ id: 'primary-1' });
        const dup1 = createTestEntity({ id: 'dup-1' });
        const dup2 = createTestEntity({ id: 'dup-2' });
        const dup3 = createTestEntity({ id: 'dup-3' });

        mockEntityService.getEntity
          .mockResolvedValueOnce({ data: primary })
          .mockResolvedValueOnce({ data: dup1 })
          .mockResolvedValueOnce({ data: dup2 })
          .mockResolvedValueOnce({ data: dup3 });

        await service.fetchAndValidateEntities('primary-1', [
          'dup-1',
          'dup-2',
          'dup-3',
        ]);

        expect(mockEntityService.getEntity).toHaveBeenCalledTimes(4);
        expect(mockEntityService.getEntity).toHaveBeenNthCalledWith(
          1,
          'primary-1'
        );
        expect(mockEntityService.getEntity).toHaveBeenNthCalledWith(2, 'dup-1');
        expect(mockEntityService.getEntity).toHaveBeenNthCalledWith(3, 'dup-2');
        expect(mockEntityService.getEntity).toHaveBeenNthCalledWith(4, 'dup-3');
      });

      it('should return exactly the entity data from entityService, preserving all fields', async () => {
        const primary = createTestEntity({
          id: 'primary-1',
          name: 'Alice Smith',
          properties: {
            first_name: 'Alice',
            last_name: 'Smith',
            linkedin_url: 'https://linkedin.com/in/alice',
          },
        });
        const dup1 = createTestEntity({ id: 'dup-1', name: 'Alice S.' });

        mockEntityService.getEntity
          .mockResolvedValueOnce({ data: primary })
          .mockResolvedValueOnce({ data: dup1 });

        const result = await service.fetchAndValidateEntities('primary-1', [
          'dup-1',
        ]);

        expect(result.primary.name).toBe('Alice Smith');
        expect(result.primary.properties.linkedin_url).toBe(
          'https://linkedin.com/in/alice'
        );
      });
    });
  });

  // ── validateMergeHistoryForUndo ────────────────────────────────────────────

  describe('validateMergeHistoryForUndo', () => {
    describe('DW-1315: a later merge involving the contacts blocks the undo', () => {
      it('throws and names the later merges', async () => {
        const history = createTestMergeHistory();
        mockMergeHistoryRepo.findById.mockResolvedValue(history);
        mockMergeHistoryRepo.findLaterActiveMergesInvolving.mockResolvedValue([
          createTestMergeHistory({ id: 'merge-later' }),
        ]);

        const error = await service
          .validateMergeHistoryForUndo(history.id)
          .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).message).toBe(
          'A later merge involves these contacts; undo that merge first'
        );
        expect(
          mockMergeHistoryRepo.findLaterActiveMergesInvolving
        ).toHaveBeenCalledWith(history.id, [
          history.target_entity_id,
          ...history.source_entity_ids,
        ]);
      });

      it('passes when no later merge involves them', async () => {
        const history = createTestMergeHistory();
        mockMergeHistoryRepo.findById.mockResolvedValue(history);
        await expect(
          service.validateMergeHistoryForUndo(history.id)
        ).resolves.toBe(history);
      });
    });

    describe('merge history not found', () => {
      it('should throw ValidationError when merge history does not exist', async () => {
        mockMergeHistoryRepo.findById.mockResolvedValue(null);

        await expect(
          service.validateMergeHistoryForUndo('merge-nonexistent')
        ).rejects.toThrow(ValidationError);
      });

      it('should include the merge history id in the error message', async () => {
        mockMergeHistoryRepo.findById.mockResolvedValue(null);

        await expect(
          service.validateMergeHistoryForUndo('merge-nonexistent')
        ).rejects.toThrow('merge-nonexistent');
      });

      it('should include operation context in ValidationError details when not found', async () => {
        mockMergeHistoryRepo.findById.mockResolvedValue(null);

        await expect(
          service.validateMergeHistoryForUndo('merge-nonexistent')
        ).rejects.toMatchObject(
          expect.objectContaining({
            details: expect.objectContaining({
              mergeHistoryId: 'merge-nonexistent',
              operation: 'undoMerge',
            }),
          })
        );
      });

      it('should call findById with the supplied merge history id', async () => {
        mockMergeHistoryRepo.findById.mockResolvedValue(null);

        try {
          await service.validateMergeHistoryForUndo('merge-123');
        } catch {
          // expected
        }

        expect(mockMergeHistoryRepo.findById).toHaveBeenCalledWith('merge-123');
      });
    });

    describe('merge already undone', () => {
      it('should throw ValidationError when the merge has already been undone', async () => {
        const undoneHistory = createTestMergeHistory({
          is_undone: true,
          undone_at: '2026-02-10T12:00:00Z',
          undone_by: 'user-2',
        });
        mockMergeHistoryRepo.findById.mockResolvedValue(undoneHistory);

        await expect(
          service.validateMergeHistoryForUndo('merge-1')
        ).rejects.toThrow(ValidationError);
      });

      it('should include the merge history id in the already-undone error message', async () => {
        const undoneHistory = createTestMergeHistory({
          id: 'merge-1',
          is_undone: true,
          undone_at: '2026-02-10T12:00:00Z',
          undone_by: 'user-2',
        });
        mockMergeHistoryRepo.findById.mockResolvedValue(undoneHistory);

        await expect(
          service.validateMergeHistoryForUndo('merge-1')
        ).rejects.toThrow('merge-1');
      });

      it('should include undo metadata in ValidationError details when already undone', async () => {
        const undoneHistory = createTestMergeHistory({
          id: 'merge-1',
          is_undone: true,
          undone_at: '2026-02-10T12:00:00Z',
          undone_by: 'user-2',
        });
        mockMergeHistoryRepo.findById.mockResolvedValue(undoneHistory);

        await expect(
          service.validateMergeHistoryForUndo('merge-1')
        ).rejects.toMatchObject(
          expect.objectContaining({
            details: expect.objectContaining({
              mergeHistoryId: 'merge-1',
              undoneAt: '2026-02-10T12:00:00Z',
              undoneBy: 'user-2',
              operation: 'undoMerge',
            }),
          })
        );
      });

      it('should throw even when undone_by and undone_at are null (edge: is_undone flag alone)', async () => {
        // is_undone flag is authoritative; metadata fields may be null
        const undoneHistory = createTestMergeHistory({
          is_undone: true,
          undone_at: null,
          undone_by: null,
        });
        mockMergeHistoryRepo.findById.mockResolvedValue(undoneHistory);

        await expect(
          service.validateMergeHistoryForUndo('merge-1')
        ).rejects.toThrow(ValidationError);
      });
    });

    describe('successful validation', () => {
      it('should return the merge history record when it exists and is not undone', async () => {
        const history = createTestMergeHistory();
        mockMergeHistoryRepo.findById.mockResolvedValue(history);

        const result = await service.validateMergeHistoryForUndo('merge-1');

        expect(result).toEqual(history);
      });

      it('should return the full merge history with all fields intact', async () => {
        const history = createTestMergeHistory({
          id: 'merge-1',
          source_entity_ids: ['contact-a', 'contact-b', 'contact-c'],
          target_entity_id: 'contact-merged',
          merge_strategy: 'ai_assisted',
          duplicate_group_id: 'group-42',
        });
        mockMergeHistoryRepo.findById.mockResolvedValue(history);

        const result = await service.validateMergeHistoryForUndo('merge-1');

        expect(result.source_entity_ids).toEqual([
          'contact-a',
          'contact-b',
          'contact-c',
        ]);
        expect(result.merge_strategy).toBe('ai_assisted');
        expect(result.duplicate_group_id).toBe('group-42');
      });

      it('should call findById exactly once with the supplied id', async () => {
        const history = createTestMergeHistory();
        mockMergeHistoryRepo.findById.mockResolvedValue(history);

        await service.validateMergeHistoryForUndo('merge-1');

        expect(mockMergeHistoryRepo.findById).toHaveBeenCalledTimes(1);
        expect(mockMergeHistoryRepo.findById).toHaveBeenCalledWith('merge-1');
      });

      it('should accept merge history with null duplicate_group_id', async () => {
        const history = createTestMergeHistory({ duplicate_group_id: null });
        mockMergeHistoryRepo.findById.mockResolvedValue(history);

        const result = await service.validateMergeHistoryForUndo('merge-1');

        expect(result.duplicate_group_id).toBeNull();
      });

      it('should accept all valid merge strategies', async () => {
        const strategies = ['manual', 'auto', 'ai_assisted'] as const;

        for (const strategy of strategies) {
          const history = createTestMergeHistory({ merge_strategy: strategy });
          mockMergeHistoryRepo.findById.mockResolvedValue(history);

          const result = await service.validateMergeHistoryForUndo('merge-1');

          expect(result.merge_strategy).toBe(strategy);
        }
      });
    });
  });
});
