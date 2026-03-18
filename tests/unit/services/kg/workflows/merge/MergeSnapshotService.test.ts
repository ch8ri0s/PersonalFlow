/**
 * MergeSnapshotService Tests (TDD)
 *
 * Tests for snapshot creation with relationship capture
 * and restoration during merge undo operations.
 *
 * @vitest-environment node
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  MergeSnapshotService,
  type SnapshotRelation,
} from '../../../../../../src/services/kg/workflows/merge/MergeSnapshotService';
import type { Entity } from '../../../../../../src/types/kg';
import type { ContactSnapshotRepository } from '../../../../../../src/repositories/ContactSnapshotRepository';

// Typed mock shapes matching the interfaces in MergeSnapshotService
type MockEntityService = {
  createEntity: ReturnType<typeof vi.fn>;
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
});
