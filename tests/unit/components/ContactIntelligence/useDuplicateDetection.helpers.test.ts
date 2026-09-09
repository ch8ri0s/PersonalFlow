// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  mapDuplicateGroupsToContacts,
  averageDuplicateConfidence,
  computeDuplicateStats,
} from '../../../../src/renderer/src/components/ContactIntelligence/hooks/useDuplicateDetection.helpers';

describe('useDuplicateDetection.helpers', () => {
  it('maps wire groups to DuplicateContact entries', () => {
    const duplicates = mapDuplicateGroupsToContacts([
      {
        confidence_score: 0.9,
        members: [
          {
            entity_id: 'a',
            is_representative: true,
            entity: {
              properties: {
                first_name: 'Ann',
                last_name: 'Alpha',
                email: 'a@x.com',
              },
            },
          },
          {
            entity_id: 'b',
            is_representative: false,
            field_scores: { email: 1 },
            entity: {
              properties: {
                first_name: 'Bob',
                last_name: 'Beta',
                email: 'b@x.com',
                company: 'Acme',
              },
            },
          },
        ],
      },
    ]);

    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]).toMatchObject({
      id: 'b',
      name: 'Bob Beta',
      email: 'b@x.com',
      company: 'Acme',
      confidence: 0.9,
      conflictFields: ['email'],
    });
  });

  it('skips groups with fewer than two members', () => {
    expect(
      mapDuplicateGroupsToContacts([
        { confidence_score: 1, members: [{ entity_id: 'solo' }] },
      ])
    ).toEqual([]);
  });

  it('averages confidence across duplicates', () => {
    expect(
      averageDuplicateConfidence([
        { confidence: 0.5 } as never,
        { confidence: 1 } as never,
      ])
    ).toBe(0.75);
    expect(averageDuplicateConfidence([])).toBe(0);
  });

  it('returns zeroed stats for an empty list', () => {
    expect(computeDuplicateStats([])).toEqual({
      total: 0,
      averageConfidence: 0,
      highConfidence: 0,
      mediumConfidence: 0,
      lowConfidence: 0,
    });
  });

  it('buckets duplicates into high / medium / low confidence bands', () => {
    const stats = computeDuplicateStats([
      { confidence: 0.95 } as never,
      { confidence: 0.8 } as never,
      { confidence: 0.7 } as never,
      { confidence: 0.6 } as never,
      { confidence: 0.2 } as never,
    ]);

    expect(stats.total).toBe(5);
    expect(stats.highConfidence).toBe(2);
    expect(stats.mediumConfidence).toBe(2);
    expect(stats.lowConfidence).toBe(1);
    expect(stats.averageConfidence).toBe(0.65);
  });
});
