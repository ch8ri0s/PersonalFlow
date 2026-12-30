// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { toEntityDuplicateMatches } from '../../../../../../src/services/kg/workflows/duplicateReview/entityDuplicateMatches';
import type { EntityCluster } from '../../../../../../src/services/kg/workflows/deduplication/orchestration/ClusteringService';
import type { Entity } from '../../../../../../src/types/kg/entity.types';

const entity = (id: string) => ({ id, type: 'Contact' }) as unknown as Entity;
const cluster = (
  entityIds: string[],
  extra: Partial<EntityCluster> = {}
): EntityCluster =>
  ({
    entities: [],
    entityIds,
    size: entityIds.length,
    ...extra,
  }) as EntityCluster;

describe('toEntityDuplicateMatches (DW-1318)', () => {
  const base = {
    loadEntity: async (id: string) => entity(id),
    fallbackConfidence: 0.65,
    maxResults: 10,
  };

  it('returns the other members of the cluster holding the entity, with its confidence and field scores', async () => {
    const result = await toEntityDuplicateMatches({
      ...base,
      entityId: 'b',
      clusters: [
        cluster(['x', 'y'], { confidence: 0.7 }),
        cluster(['a', 'b', 'c'], {
          confidence: 0.96,
          fieldScores: { a: { email: 1 }, c: { phone: 0.5 } },
        }),
      ],
    });

    expect(result).toEqual({
      has_duplicates: true,
      potential_duplicates: [
        {
          entity: entity('a'),
          confidence_score: 0.96,
          field_scores: { email: 1 },
        },
        {
          entity: entity('c'),
          confidence_score: 0.96,
          field_scores: { phone: 0.5 },
        },
      ],
    });
  });

  it('answers "no duplicates" when no cluster holds the entity', async () => {
    const loadEntity = vi.fn();
    const result = await toEntityDuplicateMatches({
      ...base,
      loadEntity,
      entityId: 'solo',
      clusters: [cluster(['x', 'y'])],
    });
    expect(result).toEqual({ has_duplicates: false, potential_duplicates: [] });
    expect(loadEntity).not.toHaveBeenCalled();
  });

  it('uses the fallback confidence, caps at maxResults and skips unreadable members', async () => {
    const result = await toEntityDuplicateMatches({
      ...base,
      maxResults: 2,
      loadEntity: async (id) => (id === 'b' ? null : entity(id)),
      entityId: 'a',
      clusters: [cluster(['a', 'b', 'c', 'd'])],
    });
    expect(result).toEqual({
      has_duplicates: true,
      potential_duplicates: [
        { entity: entity('c'), confidence_score: 0.65, field_scores: {} },
      ],
    });
  });

  it('has no duplicates when every other member is unreadable', async () => {
    const result = await toEntityDuplicateMatches({
      ...base,
      loadEntity: async () => null,
      entityId: 'a',
      clusters: [cluster(['a', 'b'])],
    });
    expect(result.has_duplicates).toBe(false);
  });
});
