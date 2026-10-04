// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for merge-undo relation revert: transferred survivor edges must
 * drop so two live contacts cannot keep sharing the loser's email.
 */
import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import type { ContactSnapshot } from '../../../../../../src/repositories/ContactSnapshotRepository';
import {
  collectTransferredRelationKeys,
  flattenSnapshotRelations,
  relationIdentityKey,
  revertTargetRelationshipsFromSnapshot,
} from '../../../../../../src/services/kg/workflows/merge/mergeRelationshipRevert';

function snapshot(
  entityId: string,
  relations: Record<string, Array<Record<string, unknown>>> | null
): ContactSnapshot {
  return {
    id: `snap-${entityId}`,
    entity_id: entityId,
    entity_type: 'Contact',
    snapshot_data: {},
    snapshot_relationships: relations,
    created_at: '2026-10-03T00:00:00.000Z',
    snapshot_reason: 'pre_merge',
    merge_history_id: 'mh-1',
    expires_at: null,
  };
}

describe('flattenSnapshotRelations', () => {
  it('returns empty for missing or non-object bags', () => {
    expect(flattenSnapshotRelations(null)).toEqual([]);
    expect(flattenSnapshotRelations(undefined)).toEqual([]);
    expect(flattenSnapshotRelations({ has_email: 'nope' })).toEqual([]);
  });

  it('skips malformed rows and uses the group key when type is missing', () => {
    expect(
      flattenSnapshotRelations({
        has_email: [
          { from_entity_id: 'd1', to_entity_id: 'e1' },
          { from_entity_id: 1, to_entity_id: 'e2', relation_type: 'has_email' },
          {
            from_entity_id: 'd1',
            to_entity_id: 'e3',
            relation_type: 'has_email',
          },
        ],
      })
    ).toEqual([
      {
        from_entity_id: 'd1',
        to_entity_id: 'e1',
        relation_type: 'has_email',
      },
      {
        from_entity_id: 'd1',
        to_entity_id: 'e3',
        relation_type: 'has_email',
      },
    ]);
  });
});

describe('collectTransferredRelationKeys', () => {
  it('marks a loser-only email as transferred onto the survivor', () => {
    const keys = collectTransferredRelationKeys(
      'p1',
      ['d1'],
      [
        snapshot('p1', {
          has_email: [
            {
              from_entity_id: 'p1',
              to_entity_id: 'alice-email',
              relation_type: 'has_email',
            },
          ],
        }),
        snapshot('d1', {
          has_email: [
            {
              from_entity_id: 'd1',
              to_entity_id: 'alicia-email',
              relation_type: 'has_email',
            },
          ],
        }),
      ]
    );

    expect(keys).toEqual(
      new Set([relationIdentityKey('p1', 'alicia-email', 'has_email')])
    );
  });

  it('does not treat a shared email as transferred', () => {
    const keys = collectTransferredRelationKeys(
      'p1',
      ['d1'],
      [
        snapshot('p1', {
          has_email: [
            {
              from_entity_id: 'p1',
              to_entity_id: 'shared',
              relation_type: 'has_email',
            },
          ],
        }),
        snapshot('d1', {
          has_email: [
            {
              from_entity_id: 'd1',
              to_entity_id: 'shared',
              relation_type: 'has_email',
            },
          ],
        }),
      ]
    );

    expect(keys.size).toBe(0);
  });

  it('includes remapped incoming edges the survivor did not have', () => {
    const keys = collectTransferredRelationKeys(
      'p1',
      ['d1'],
      [
        snapshot('p1', {}),
        snapshot('d1', {
          mentioned_in: [
            {
              from_entity_id: 'note-1',
              to_entity_id: 'd1',
              relation_type: 'mentioned_in',
            },
          ],
        }),
      ]
    );

    expect(keys).toEqual(
      new Set([relationIdentityKey('note-1', 'p1', 'mentioned_in')])
    );
  });

  it('stays empty when loser snapshots have no relationships', () => {
    expect(
      collectTransferredRelationKeys(
        'p1',
        ['d1'],
        [snapshot('p1', { has_email: [] }), snapshot('d1', null)]
      ).size
    ).toBe(0);
  });

  it('property: remapped loser edges minus target edges are exactly the transferred set', () => {
    const edgeArb = fc.record({
      from: fc.constantFrom('src', 'other'),
      to: fc.stringMatching(/^[a-z]{1,8}$/),
      type: fc.constantFrom('has_email', 'has_phone', 'works_at'),
    });

    fc.assert(
      fc.property(
        fc.uniqueArray(edgeArb, {
          minLength: 0,
          maxLength: 6,
          selector: (e) => `${e.from}|${e.to}|${e.type}`,
        }),
        fc.uniqueArray(edgeArb, {
          minLength: 0,
          maxLength: 6,
          selector: (e) => `${e.from}|${e.to}|${e.type}`,
        }),
        (targetEdges, loserEdges) => {
          const targetKeys = new Set(
            targetEdges.map((e) =>
              relationIdentityKey(
                e.from === 'src' ? 'p1' : e.from,
                e.to,
                e.type
              )
            )
          );
          const expected = new Set<string>();
          for (const e of loserEdges) {
            const key = relationIdentityKey(
              e.from === 'src' ? 'p1' : e.from,
              e.to,
              e.type
            );
            if (!targetKeys.has(key)) expected.add(key);
          }

          const actual = collectTransferredRelationKeys(
            'p1',
            ['d1'],
            [
              snapshot('p1', {
                mixed: targetEdges.map((e) => ({
                  from_entity_id: e.from === 'src' ? 'p1' : e.from,
                  to_entity_id: e.to,
                  relation_type: e.type,
                })),
              }),
              snapshot('d1', {
                mixed: loserEdges.map((e) => ({
                  from_entity_id: e.from === 'src' ? 'd1' : e.from,
                  to_entity_id: e.to,
                  relation_type: e.type,
                })),
              }),
            ]
          );

          expect(actual).toEqual(expected);
        }
      )
    );
  });
});

describe('revertTargetRelationshipsFromSnapshot', () => {
  it('soft-deletes only the transferred loser email on the survivor', async () => {
    const deleteRelation = vi.fn().mockResolvedValue({ success: true });
    const getEntityRelations = vi.fn().mockResolvedValue({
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
    });

    await revertTargetRelationshipsFromSnapshot({
      relationshipService: { getEntityRelations, deleteRelation },
      targetEntityId: 'p1',
      sourceEntityIds: ['d1'],
      snapshots: [
        snapshot('p1', {
          has_email: [
            {
              from_entity_id: 'p1',
              to_entity_id: 'alice-email',
              relation_type: 'has_email',
            },
          ],
        }),
        snapshot('d1', {
          has_email: [
            {
              from_entity_id: 'd1',
              to_entity_id: 'alicia-email',
              relation_type: 'has_email',
            },
          ],
        }),
      ],
      userId: 'user-1',
    });

    expect(deleteRelation).toHaveBeenCalledTimes(1);
    expect(deleteRelation).toHaveBeenCalledWith('drop-alicia', 'user-1');
  });

  it('no-ops when nothing was transferred so a missing snapshot cannot wipe the graph', async () => {
    const deleteRelation = vi.fn();
    const getEntityRelations = vi.fn();

    await revertTargetRelationshipsFromSnapshot({
      relationshipService: { getEntityRelations, deleteRelation },
      targetEntityId: 'p1',
      sourceEntityIds: ['d1'],
      snapshots: [snapshot('p1', null), snapshot('d1', null)],
      userId: 'user-1',
    });

    expect(getEntityRelations).not.toHaveBeenCalled();
    expect(deleteRelation).not.toHaveBeenCalled();
  });

  it('fails the undo when the live survivor graph cannot be read', async () => {
    await expect(
      revertTargetRelationshipsFromSnapshot({
        relationshipService: {
          getEntityRelations: vi.fn().mockResolvedValue({
            success: false,
            error: 'db locked',
          }),
          deleteRelation: vi.fn(),
        },
        targetEntityId: 'p1',
        sourceEntityIds: ['d1'],
        snapshots: [
          snapshot('p1', {}),
          snapshot('d1', {
            has_email: [
              {
                from_entity_id: 'd1',
                to_entity_id: 'e1',
                relation_type: 'has_email',
              },
            ],
          }),
        ],
        userId: 'user-1',
      })
    ).rejects.toThrow(/Failed to load survivor relations/);
  });

  it('fails the undo when a transferred edge cannot be deleted', async () => {
    await expect(
      revertTargetRelationshipsFromSnapshot({
        relationshipService: {
          getEntityRelations: vi.fn().mockResolvedValue({
            success: true,
            data: [
              {
                id: 'rel-1',
                from_entity_id: 'p1',
                to_entity_id: 'e1',
                relation_type: 'has_email',
              },
            ],
          }),
          deleteRelation: vi.fn().mockResolvedValue({
            success: false,
            error: 'constraint',
          }),
        },
        targetEntityId: 'p1',
        sourceEntityIds: ['d1'],
        snapshots: [
          snapshot('p1', {}),
          snapshot('d1', {
            has_email: [
              {
                from_entity_id: 'd1',
                to_entity_id: 'e1',
                relation_type: 'has_email',
              },
            ],
          }),
        ],
        userId: 'user-1',
      })
    ).rejects.toThrow(/Failed to revert transferred relation rel-1/);
  });
});
