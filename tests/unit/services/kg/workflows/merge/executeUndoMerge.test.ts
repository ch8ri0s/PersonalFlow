// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { executeUndoMerge } from '../../../../../../src/services/kg/workflows/merge/executeUndoMerge';

describe('executeUndoMerge', () => {
  it('drops merge-transferred survivor relations after restoring the loser', async () => {
    const deleteRelation = vi.fn().mockResolvedValue({ success: true });
    const markAsUndone = vi.fn().mockResolvedValue({});

    await executeUndoMerge({
      db: {} as never,
      validationService: {
        validateMergeHistoryForUndo: vi.fn().mockResolvedValue({
          target_entity_id: 'p1',
          source_entity_ids: ['d1'],
        }),
      } as never,
      snapshotService: {
        loadUndoSnapshots: vi.fn().mockResolvedValue([
          {
            entity_id: 'p1',
            snapshot_data: { first_name: 'Alice' },
            snapshot_relationships: {
              has_email: [
                {
                  from_entity_id: 'p1',
                  to_entity_id: 'alice-email',
                  relation_type: 'has_email',
                },
              ],
            },
          },
          {
            entity_id: 'd1',
            snapshot_data: { first_name: 'Alicia' },
            snapshot_relationships: {
              has_email: [
                {
                  from_entity_id: 'd1',
                  to_entity_id: 'alicia-email',
                  relation_type: 'has_email',
                },
              ],
            },
          },
        ]),
        restoreEntitiesFromSnapshots: vi.fn().mockResolvedValue([{ id: 'd1' }]),
        revertTargetPropertiesFromSnapshot: vi
          .fn()
          .mockResolvedValue(undefined),
      } as never,
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'p1',
            properties: { first_name: 'Alice', last_name: 'Alicia' },
          },
        }),
      },
      relationshipService: {
        createRelation: vi.fn(),
        getEntityRelations: vi.fn().mockResolvedValue({
          success: true,
          data: [
            {
              id: 'keep-alice',
              from_entity_id: 'p1',
              to_entity_id: 'alice-email',
              relation_type: 'has_email',
            },
            {
              id: 'drop-alicia',
              from_entity_id: 'p1',
              to_entity_id: 'alicia-email',
              relation_type: 'has_email',
            },
          ],
        }),
        deleteRelation,
      },
      mergeHistoryRepo: { markAsUndone } as never,
      mergeHistoryId: 'mh-1',
      userId: 'user-1',
    });

    expect(deleteRelation).toHaveBeenCalledWith('drop-alicia', 'user-1');
    expect(deleteRelation).not.toHaveBeenCalledWith('keep-alice', 'user-1');
    expect(markAsUndone).toHaveBeenCalled();
  });

  it('moves recorded interactions back after restoring the loser and before reverting the target', async () => {
    const callOrder: string[] = [];
    const prepare = vi.fn((sql: string) => ({
      run: vi.fn((...args: unknown[]) => {
        if (sql.includes('UPDATE OR IGNORE contact_interactions')) {
          callOrder.push(`restore-interactions:${JSON.stringify(args)}`);
        } else if (sql.includes('SET (last_interaction_at')) {
          // The contact id is the last bind (Story 89.5 binds the hidden list first).
          callOrder.push(`recompute:${String(args.at(-1))}`);
        }
        return { changes: 1 };
      }),
      all: vi.fn(() => []),
      get: vi.fn(() => undefined),
    }));

    await executeUndoMerge({
      db: { prepare } as never,
      validationService: {
        validateMergeHistoryForUndo: vi.fn().mockResolvedValue({
          target_entity_id: 'p1',
          source_entity_ids: ['d1'],
        }),
      } as never,
      snapshotService: {
        loadUndoSnapshots: vi.fn().mockResolvedValue([
          { entity_id: 'p1', snapshot_data: {}, snapshot_relationships: {} },
          {
            entity_id: 'd1',
            snapshot_data: {},
            snapshot_relationships: {},
            moved_interaction_ids: ['ci-1'],
          },
        ]),
        restoreEntitiesFromSnapshots: vi.fn(async () => {
          callOrder.push('restore-entities');
          return [{ id: 'd1' }];
        }),
        revertTargetPropertiesFromSnapshot: vi.fn(async () => {
          callOrder.push('revert-target');
        }),
      } as never,
      entityService: {
        getEntity: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'p1' } }),
      },
      relationshipService: {
        createRelation: vi.fn(),
        getEntityRelations: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        deleteRelation: vi.fn(),
      },
      mergeHistoryRepo: { markAsUndone: vi.fn() } as never,
      mergeHistoryId: 'mh-2',
      userId: 'user-1',
    });

    expect(callOrder).toEqual([
      'restore-entities',
      `restore-interactions:${JSON.stringify(['d1', 'p1', '["ci-1"]'])}`,
      'recompute:p1',
      'recompute:d1',
      'revert-target',
    ]);
  });
});
