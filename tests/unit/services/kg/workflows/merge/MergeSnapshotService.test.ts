/**
 * MergeSnapshotService Tests (TDD)
 *
 * Tests for snapshot creation with relationship capture
 * and restoration during merge undo operations.
 *
 * @vitest-environment node
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import {
  MergeSnapshotService,
  buildRevertPropertyPatch,
  type SnapshotRelation,
} from '../../../../../../src/services/kg/workflows/merge/MergeSnapshotService';
import { EntityValidationService } from '../../../../../../src/services/kg/validation/EntityValidationService';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';
import type { Entity } from '../../../../../../src/types/kg';
import type { ContactSnapshotRepository } from '../../../../../../src/repositories/ContactSnapshotRepository';

// Typed mock shapes matching the interfaces in MergeSnapshotService
type MockEntityService = {
  createEntity: ReturnType<typeof vi.fn>;
  getEntity: ReturnType<typeof vi.fn>;
  updateEntity: ReturnType<typeof vi.fn>;
};

type MockRelationshipService = {
  getEntityRelations: ReturnType<typeof vi.fn>;
  createRelation: ReturnType<typeof vi.fn>;
};

type MockSnapshotRepo = Pick<
  { [K in keyof ContactSnapshotRepository]: ReturnType<typeof vi.fn> },
  'create' | 'findByMergeHistory'
>;

/** Factory for test entity fixtures */
function createTestEntity(
  id: string,
  name: string,
  properties: Record<string, unknown>
): Entity {
  return {
    id,
    type: 'Contact',
    name,
    properties,
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

describe('MergeSnapshotService - TDD', () => {
  let service: MergeSnapshotService;
  let mockEntityService: MockEntityService;
  let mockRelationshipService: MockRelationshipService;
  let mockSnapshotRepo: MockSnapshotRepo;

  beforeEach(() => {
    mockEntityService = {
      createEntity: vi.fn(),
      getEntity: vi.fn(),
      updateEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
    };

    mockRelationshipService = {
      getEntityRelations: vi.fn(),
      createRelation: vi.fn().mockImplementation((options) => {
        if (typeof options === 'string') {
          throw new Error(
            'createRelation expects CreateRelationOptions object, not positional args'
          );
        }
        return Promise.resolve({ success: true });
      }),
    };

    mockSnapshotRepo = {
      create: vi.fn(),
      findByMergeHistory: vi.fn(),
    };

    service = new MergeSnapshotService(
      mockEntityService,
      mockRelationshipService,
      mockSnapshotRepo as unknown as ContactSnapshotRepository
    );
  });

  describe('createMergeSnapshots - relationship capture', () => {
    it('should capture relationships in snapshot for duplicate entities', async () => {
      const primary = createTestEntity('primary-1', 'John Doe', {
        first_name: 'John',
        last_name: 'Doe',
      });

      const duplicate = createTestEntity('dupe-1', 'J. Doe', {
        first_name: 'J.',
        last_name: 'Doe',
      });

      const dupeRelations: SnapshotRelation[] = [
        {
          id: 'rel-1',
          from_entity_id: 'dupe-1',
          to_entity_id: 'email-1',
          relation_type: 'has_email',
          properties: { is_primary: true },
        },
        {
          id: 'rel-2',
          from_entity_id: 'dupe-1',
          to_entity_id: 'company-1',
          relation_type: 'works_at',
          properties: { job_title: 'Engineer' },
        },
      ];

      const primaryRelations: SnapshotRelation[] = [
        {
          id: 'rel-3',
          from_entity_id: 'primary-1',
          to_entity_id: 'email-2',
          relation_type: 'has_email',
          properties: { is_primary: true },
        },
      ];

      // Mock relationship service to return relations for each entity
      mockRelationshipService.getEntityRelations
        .mockResolvedValueOnce({ data: dupeRelations })
        .mockResolvedValueOnce({ data: primaryRelations });

      // Mock snapshot creation
      mockSnapshotRepo.create
        .mockResolvedValueOnce({ id: 'snap-dupe-1' })
        .mockResolvedValueOnce({ id: 'snap-primary-1' });

      await service.createMergeSnapshots(primary, [duplicate], 'merge-1');

      // Verify snapshot for duplicate includes relationships
      const dupeSnapshot = mockSnapshotRepo.create.mock.calls[0][0];
      expect(dupeSnapshot.snapshot_relationships).toBeDefined();
      expect(dupeSnapshot.snapshot_relationships).not.toBeNull();
      expect(Object.keys(dupeSnapshot.snapshot_relationships)).toContain(
        'has_email'
      );
      expect(Object.keys(dupeSnapshot.snapshot_relationships)).toContain(
        'works_at'
      );

      // Verify snapshot for primary includes relationships
      const primarySnapshot = mockSnapshotRepo.create.mock.calls[1][0];
      expect(primarySnapshot.snapshot_relationships).toBeDefined();
      expect(primarySnapshot.snapshot_relationships).not.toBeNull();
      expect(Object.keys(primarySnapshot.snapshot_relationships)).toContain(
        'has_email'
      );
    });

    it('should handle entities with no relationships gracefully', async () => {
      const primary = createTestEntity('primary-2', 'Jane Doe', {
        first_name: 'Jane',
        last_name: 'Doe',
      });

      const duplicate = createTestEntity('dupe-2', 'Jane D.', {
        first_name: 'Jane',
        last_name: 'D.',
      });

      // No relationships
      mockRelationshipService.getEntityRelations
        .mockResolvedValueOnce({ data: [] })
        .mockResolvedValueOnce({ data: [] });

      mockSnapshotRepo.create
        .mockResolvedValueOnce({ id: 'snap-1' })
        .mockResolvedValueOnce({ id: 'snap-2' });

      const snapshotIds = await service.createMergeSnapshots(
        primary,
        [duplicate],
        'merge-2'
      );

      expect(snapshotIds).toHaveLength(2);

      // Empty relationships should still be captured (as empty object)
      const dupeSnapshot = mockSnapshotRepo.create.mock.calls[0][0];
      expect(dupeSnapshot.snapshot_relationships).toBeDefined();
    });

    it('records each duplicate its own moved interaction ids, never the primary', async () => {
      const primary = createTestEntity('primary-mi', 'Ann', {});
      const dupeA = createTestEntity('dupe-a', 'Ann A', {});
      const dupeB = createTestEntity('dupe-b', 'Ann B', {});
      mockRelationshipService.getEntityRelations.mockResolvedValue({
        data: [],
      });
      mockSnapshotRepo.create.mockImplementation(async (data) => data);

      await service.createMergeSnapshots(
        primary,
        [dupeA, dupeB],
        'merge-mi',
        new Map([['dupe-a', ['ci-1', 'ci-2']]])
      );

      const byEntity = new Map(
        mockSnapshotRepo.create.mock.calls.map(([data]) => [
          data.entity_id,
          data.moved_interaction_ids,
        ])
      );
      expect(byEntity.get('dupe-a')).toEqual(['ci-1', 'ci-2']);
      expect(byEntity.get('dupe-b')).toBeUndefined();
      expect(byEntity.get('primary-mi')).toBeUndefined();
    });

    it('records every entity its own pre-merge Sensitive flag (Story 72.1)', async () => {
      const sensitivityOf = vi.fn((id: string) =>
        id === 'dupe-s' ? true : id === 'primary-s' ? false : undefined
      );
      const withFlags = new MergeSnapshotService(
        mockEntityService,
        mockRelationshipService,
        mockSnapshotRepo as unknown as ContactSnapshotRepository,
        sensitivityOf
      );
      mockRelationshipService.getEntityRelations.mockResolvedValue({
        data: [],
      });
      mockSnapshotRepo.create.mockImplementation(async (data) => data);

      await withFlags.createMergeSnapshots(
        createTestEntity('primary-s', 'P', {}),
        [
          createTestEntity('dupe-s', 'D', {}),
          createTestEntity('dupe-x', 'X', {}),
        ],
        'merge-s'
      );

      const byEntity = new Map(
        mockSnapshotRepo.create.mock.calls.map(([data]) => [
          data.entity_id,
          data.sensitive,
        ])
      );
      expect(byEntity.get('primary-s')).toBe(false);
      expect(byEntity.get('dupe-s')).toBe(true);
      // No satellite reading: no flag recorded, so undo leaves it alone.
      expect(byEntity.get('dupe-x')).toBeUndefined();
    });

    it('records no Sensitive flag without a reader', async () => {
      mockRelationshipService.getEntityRelations.mockResolvedValue({
        data: [],
      });
      mockSnapshotRepo.create.mockImplementation(async (data) => data);
      await service.createMergeSnapshots(
        createTestEntity('primary-n', 'P', {}),
        [createTestEntity('dupe-n', 'D', {})],
        'merge-n'
      );
      for (const [data] of mockSnapshotRepo.create.mock.calls) {
        expect(data.sensitive).toBeUndefined();
      }
    });

    it('should handle relationship service errors gracefully', async () => {
      const primary = createTestEntity('primary-3', 'Bob', {
        first_name: 'Bob',
      });

      const duplicate = createTestEntity('dupe-3', 'Bob', {
        first_name: 'Bob',
      });

      // Relationship service fails
      mockRelationshipService.getEntityRelations
        .mockResolvedValueOnce({ data: null, error: 'DB error' })
        .mockResolvedValueOnce({ data: null, error: 'DB error' });

      mockSnapshotRepo.create
        .mockResolvedValueOnce({ id: 'snap-1' })
        .mockResolvedValueOnce({ id: 'snap-2' });

      // Should not throw — graceful fallback
      const snapshotIds = await service.createMergeSnapshots(
        primary,
        [duplicate],
        'merge-3'
      );

      expect(snapshotIds).toHaveLength(2);

      // Snapshot should still be created, just without relationships
      const dupeSnapshot = mockSnapshotRepo.create.mock.calls[0][0];
      expect(dupeSnapshot.snapshot_data).toEqual({ first_name: 'Bob' });
    });

    it('skips a duplicate whose snapshot fails and keeps the rest in order', async () => {
      const primary = createTestEntity('primary-f', 'Cy', {});
      const duplicates = ['dupe-f1', 'dupe-f2', 'dupe-f3'].map((id) =>
        createTestEntity(id, 'Cy', {})
      );
      mockRelationshipService.getEntityRelations.mockResolvedValue({
        data: [],
      });
      mockSnapshotRepo.create.mockImplementation(async (data) => {
        if (data.entity_id === 'dupe-f2') throw new Error('disk full');
        return { id: `snap-${data.entity_id}` };
      });

      const snapshotIds = await service.createMergeSnapshots(
        primary,
        duplicates,
        'merge-f'
      );

      expect(snapshotIds).toEqual([
        'snap-dupe-f1',
        'snap-dupe-f3',
        'snap-primary-f',
      ]);
    });

    it('should group relationships by relation_type in snapshot', async () => {
      const primary = createTestEntity('primary-4', 'Alice', {
        first_name: 'Alice',
      });

      const duplicate = createTestEntity('dupe-4', 'Alice', {
        first_name: 'Alice',
      });

      const relations: SnapshotRelation[] = [
        {
          id: 'r1',
          from_entity_id: 'dupe-4',
          to_entity_id: 'e1',
          relation_type: 'has_email',
          properties: {},
        },
        {
          id: 'r2',
          from_entity_id: 'dupe-4',
          to_entity_id: 'e2',
          relation_type: 'has_email',
          properties: {},
        },
        {
          id: 'r3',
          from_entity_id: 'dupe-4',
          to_entity_id: 'c1',
          relation_type: 'works_at',
          properties: {},
        },
      ];

      mockRelationshipService.getEntityRelations
        .mockResolvedValueOnce({ data: relations })
        .mockResolvedValueOnce({ data: [] });

      mockSnapshotRepo.create
        .mockResolvedValueOnce({ id: 'snap-1' })
        .mockResolvedValueOnce({ id: 'snap-2' });

      await service.createMergeSnapshots(primary, [duplicate], 'merge-4');

      const snapshot = mockSnapshotRepo.create.mock.calls[0][0];
      expect(snapshot.snapshot_relationships.has_email).toHaveLength(2);
      expect(snapshot.snapshot_relationships.works_at).toHaveLength(1);
    });
  });

  describe('buildRevertPropertyPatch', () => {
    it('nulls merge-filled fields the snapshot never had', () => {
      const patch = buildRevertPropertyPatch(
        {
          first_name: 'Ada',
          last_name: 'Lovelace',
          company: 'Acme',
          linkedin_url: 'https://linkedin.com/in/ada',
        },
        { first_name: 'Ada', last_name: 'Lovelace' }
      );

      expect(patch).toEqual({
        first_name: 'Ada',
        last_name: 'Lovelace',
        company: null,
        linkedin_url: null,
      });
    });

    it('keeps an explicit snapshot value, including null clears', () => {
      const patch = buildRevertPropertyPatch(
        { first_name: 'Ada', company: 'Acme' },
        { first_name: 'Ada', company: null }
      );

      expect(patch).toEqual({ first_name: 'Ada', company: null });
    });

    it('nulls nested keys merge filled onto a shared object', () => {
      const patch = buildRevertPropertyPatch(
        {
          dedupe_keys: {
            email_keys: ['ada-hash'],
            linkedin_url_key: 'ada-li-hash',
          },
        },
        { dedupe_keys: { email_keys: ['ada-hash'] } }
      );

      expect(patch).toEqual({
        dedupe_keys: {
          email_keys: ['ada-hash'],
          linkedin_url_key: null,
        },
      });
    });

    it('applying the nested patch through mergeEntityData drops merge-filled keys', () => {
      const validation = new EntityValidationService({} as IDatabaseAccess);
      const current = {
        dedupe_keys: {
          email_keys: ['ada-hash'],
          linkedin_url_key: 'ada-li-hash',
        },
      };
      const snapshot = { dedupe_keys: { email_keys: ['ada-hash'] } };
      const merged = validation.mergeEntityData(
        current,
        buildRevertPropertyPatch(current, snapshot)
      );
      expect(merged.dedupe_keys).toEqual({ email_keys: ['ada-hash'] });
    });

    it('property: applying the patch through mergeEntityData drops extras and restores snapshot scalars', () => {
      const validation = new EntityValidationService({} as IDatabaseAccess);
      const scalar = fc.oneof(
        fc.string(),
        fc.integer(),
        fc.boolean(),
        fc.constant(null)
      );
      const key = fc
        .stringMatching(/^[A-Za-z_][A-Za-z0-9_]{0,15}$/)
        .filter((name) => name !== '__proto__' && name !== 'constructor');

      fc.assert(
        fc.property(
          fc.dictionary(key, scalar),
          fc.dictionary(key, scalar),
          (current, snapshot) => {
            const merged = validation.mergeEntityData(
              current,
              buildRevertPropertyPatch(current, snapshot)
            );
            for (const extra of Object.keys(current)) {
              if (!Object.hasOwn(snapshot, extra)) {
                expect(merged[extra]).toBeUndefined();
              }
            }
            for (const [field, value] of Object.entries(snapshot)) {
              if (value === null) {
                expect(merged[field]).toBeUndefined();
              } else {
                expect(merged[field]).toEqual(value);
              }
            }
          }
        )
      );
    });
  });

  describe('revertTargetPropertiesFromSnapshot', () => {
    const snapshot = {
      id: 'snap-primary',
      entity_id: 'primary-1',
      snapshot_data: { first_name: 'Ada', last_name: 'Lovelace' },
    };

    it('nulls merge-filled company and linkedin_url so undo cannot leave them fused', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('primary-1', 'Ada Lovelace', {
          first_name: 'Ada',
          last_name: 'Lovelace',
          company: 'Acme',
          linkedin_url: 'https://linkedin.com/in/ada',
        }),
      });

      await service.revertTargetPropertiesFromSnapshot(
        'primary-1',
        [snapshot as never],
        'user-1'
      );

      expect(mockEntityService.updateEntity).toHaveBeenCalledWith({
        id: 'primary-1',
        data: {
          properties: {
            first_name: 'Ada',
            last_name: 'Lovelace',
            company: null,
            linkedin_url: null,
          },
        },
        userId: 'user-1',
      });
    });

    it('fails the undo when the live target cannot be read', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: false,
        error: 'not found',
      });

      await expect(
        service.revertTargetPropertiesFromSnapshot(
          'primary-1',
          [snapshot as never],
          'user-1'
        )
      ).rejects.toThrow(/Failed to load merge target/);
      expect(mockEntityService.updateEntity).not.toHaveBeenCalled();
    });
  });
});
