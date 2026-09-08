// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  mapDuplicateGroupsToContacts,
  averageDuplicateConfidence,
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
});
